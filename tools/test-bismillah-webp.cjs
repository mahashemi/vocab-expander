#!/usr/bin/env node
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const website = path.resolve(__dirname, "..", "website");
const png = fs.statSync(path.join(website, "bismillah_text_green.png")).size;
const webp = fs.statSync(path.join(website, "bismillah_text_green.webp")).size;
assert.ok(webp > 0 && webp < png, "The lossless WebP must be smaller than the canonical PNG.");
const html = fs.readFileSync(path.join(website, "index.html"), "utf8");
assert.match(html, /<source type="image\/webp" srcset="bismillah_text_green\.webp">/, "Modern browsers should prefer the optimized WebP source.");
assert.match(html, /<img src="bismillah_text_green\.png"[^>]*width="\d+" height="\d+"[^>]*alt="بسم الله الرحمن الرحیم"/, "The original PNG fallback must retain intrinsic dimensions.");
assert.match(html, /fetchpriority="high"/, "The above-the-fold Bismillah image should retain high fetch priority.");
console.log("PASS: optimized Bismillah WebP is smaller, dimensioned, and retains the original PNG fallback.");
