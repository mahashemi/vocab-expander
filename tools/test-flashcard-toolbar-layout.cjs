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
