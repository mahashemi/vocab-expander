#!/usr/bin/env node
"use strict";
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const target = new URL(process.env.SITE_URL || "https://mahashemi.github.io/vocab-expander/");
target.hash = "#/term/3/fa/chapter/1";

(async () => {
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
  try {
    for (const viewport of [{ width: 1365, height: 900, label: "desktop" }, { width: 390, height: 844, label: "mobile" }]) {
      const page = await browser.newPage({ viewport: { width: viewport.width, height: viewport.height } });
      const errors = [];
      page.on("pageerror", error => errors.push(String(error)));
      await page.goto(target.toString(), { waitUntil: "domcontentloaded", timeout: 120000 });
      await page.waitForFunction(() => window.TERM03_DEDUP_APPLIED === true, null, { timeout: 60000 });
      await page.locator('#termTabs [data-t="cards"]').click();
      await page.evaluate(() => document.activeElement?.blur());
      const toolbar = page.locator(".flashcard-actionbar");
      await toolbar.waitFor({ state: "visible", timeout: 15000 });
      const geometry = await toolbar.locator("button").evaluateAll(buttons => buttons.map(button => {
        const rect = button.getBoundingClientRect();
        const icon = button.querySelector("svg");
        const iconRect = icon && icon.getBoundingClientRect();
        const style = getComputedStyle(button);
        return {
          id: button.id || button.getAttribute("aria-label"),
          width: rect.width,
          height: rect.height,
          radius: style.borderRadius,
          iconCenterX: iconRect ? iconRect.left + iconRect.width / 2 : null,
          iconCenterY: iconRect ? iconRect.top + iconRect.height / 2 : null,
          buttonCenterX: rect.left + rect.width / 2,
          buttonCenterY: rect.top + rect.height / 2
        };
      }));
      assert.equal(geometry.length, 5, "all five flashcard actions must be present");
      const firstWord = await page.locator("#c .fa").textContent();
      await page.keyboard.press("ArrowRight");
      assert.match(await page.locator(".flashcard-heading b").textContent(), /Flashcard 2 of/, "ArrowRight advances to the next card");
      await page.keyboard.press("ArrowLeft");
      assert.match(await page.locator(".flashcard-heading b").textContent(), /Flashcard 1 of/, "ArrowLeft returns to the previous card");
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.press("Space");
      await page.locator("#c.is-revealed").waitFor({ state: "visible" });
      await page.evaluate(() => document.activeElement?.blur());
      await page.keyboard.press("Space");
      await page.locator("#c:not(.is-revealed)").waitFor({ state: "visible" });
      await page.keyboard.press("m");
      assert.equal(await page.locator("#dn").getAttribute("aria-pressed"), "true", "M marks the current card memorized");
      await page.keyboard.press("m");
      assert.equal(await page.locator("#dn").getAttribute("aria-pressed"), "false", "M toggles memorized status back off");
      await page.keyboard.press("s");
      assert.match(await page.locator(".flashcard-heading b").textContent(), /Flashcard 1 of/, "S shuffles and restarts the deck");
      const hideDone = page.locator("#hd");
      await hideDone.focus();
      const beforeInputShortcut = await page.locator("#c .fa").textContent();
      await page.keyboard.press("ArrowRight");
      assert.equal(await page.locator("#c .fa").textContent(), beforeInputShortcut, "shortcuts do not steal arrow keys from focused form controls");
      await page.locator(".flashcard-actionbar").locator("#nx").focus();
      await page.keyboard.press("Space");
      assert.equal(await page.locator("#c").evaluate(el => el.classList.contains("is-revealed")), false, "Space on a focused toolbar button retains native button behavior");
      const strayBackslashN = await page.evaluate(() => {
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        const matches = [];
        while (walker.nextNode()) {
          const value = walker.currentNode.nodeValue || "";
          if (value.includes("\\n")) matches.push({ text: value.trim().slice(0, 120), parent: walker.currentNode.parentElement?.tagName + (walker.currentNode.parentElement?.className ? "." + walker.currentNode.parentElement.className : "") });
        }
        return matches;
      });
      assert.deepEqual(strayBackslashN, [], "page must not render literal backslash-n text in any descendant, including after the footer");
      assert.ok(firstWord, "flashcard has a visible word prompt");
      for (const item of geometry) {
        assert.ok(Math.abs(item.width - item.height) <= 0.5, viewport.label + " control must be a true square hit area: " + JSON.stringify(item));
        assert.match(item.radius, /50%/, viewport.label + " control must be circular: " + JSON.stringify(item));
        assert.ok(Math.abs(item.iconCenterX - item.buttonCenterX) <= 1, viewport.label + " SVG must be horizontally centred: " + JSON.stringify(item));
        assert.ok(Math.abs(item.iconCenterY - item.buttonCenterY) <= 1, viewport.label + " SVG must be vertically centred: " + JSON.stringify(item));
      }
      assert.deepEqual(errors, [], viewport.label + " must not produce browser errors");
      console.log("PASS: " + viewport.label + " flashcard toolbar has five true circles with centred SVG icons.");
      await page.close();
    }
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
