#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const { spawnSync } = require("node:child_process");

const website = path.resolve(__dirname, "..", "website");
const input = path.join(website, "bismillah_text_green.png");
const output = path.join(website, "bismillah_text_green.webp");
const htmlPath = path.join(website, "index.html");
if (!fs.existsSync(input)) throw new Error("Canonical Bismillah PNG is missing.");
const png = fs.readFileSync(input);
if (png.length < 24 || png.toString("ascii", 1, 4) !== "PNG") throw new Error("Bismillah asset is not a valid PNG.");
const width = png.readUInt32BE(16);
const height = png.readUInt32BE(20);
const result = spawnSync("cwebp", ["-quiet", "-lossless", "-m", "6", "-metadata", "none", input, "-o", output], { encoding: "utf8" });
if (result.error || result.status !== 0) throw new Error("Lossless WebP conversion failed: " + (result.stderr || result.error || result.status));
const webpBytes = fs.statSync(output).size;
if (webpBytes >= png.length) {
  fs.rmSync(output, { force: true });
  throw new Error("Lossless WebP (" + webpBytes + " bytes) is not smaller than the canonical PNG (" + png.length + " bytes); refusing a non-beneficial asset change.");
}
const decoded = path.join(website, ".bismillah-webp-roundtrip.png");
const check = spawnSync("dwebp", ["-quiet", output, "-o", decoded], { encoding: "utf8" });
if (check.error || check.status !== 0) throw new Error("Generated WebP could not be decoded: " + (check.stderr || check.error || check.status));
const decodedPng = fs.readFileSync(decoded);
fs.rmSync(decoded, { force: true });
if (decodedPng.readUInt32BE(16) !== width || decodedPng.readUInt32BE(20) !== height) throw new Error("WebP round-trip changed Bismillah image dimensions.");
let html = fs.readFileSync(htmlPath, "utf8");
const start = html.indexOf('<img src="bismillah_text_green.png"');
if (start < 0) throw new Error("Bismillah PNG fallback img element is missing.");
const end = html.indexOf(">", start);
if (end < 0) throw new Error("Bismillah img element is malformed.");
let tag = html.slice(start, end + 1);
if (!tag.includes("width=")) tag = tag.replace('class="bismillah-image"', 'width="' + width + '" height="' + height + '" class="bismillah-image"');
html = html.slice(0, start) + tag + html.slice(end + 1);
fs.writeFileSync(htmlPath, html);
console.log("Generated lossless Bismillah WebP: " + png.length + " → " + webpBytes + " bytes (" + Math.round((1 - webpBytes / png.length) * 100) + "% smaller), " + width + "×" + height + "; intrinsic dimensions added to prevent layout shift.");
