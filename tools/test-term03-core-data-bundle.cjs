#!/usr/bin/env node
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const zlib = require("node:zlib");

const root = path.resolve(__dirname, "..");
const website = path.join(root, "website");
const context = { window: {}, console };
for (const file of ["term03-data.js", "term03-lexicon-additions.js"]) {
  vm.runInNewContext(fs.readFileSync(path.join(website, file), "utf8"), context, { filename: file, timeout: 10000 });
}
const expected = JSON.parse(JSON.stringify({
  rows: context.window.TERM3_DATA || [],
  unitMeta: context.window.TERM3_UNIT_META || {},
  additionsCount: Number(context.window.TERM3_ADDITIONS_COUNT) || 0
}));
const asset = path.join(website, "term03-core-data.json.gz");
assert.ok(fs.existsSync(asset), "The compressed Term 03 core data asset must be generated before tests.");
const actual = JSON.parse(zlib.gunzipSync(fs.readFileSync(asset)).toString("utf8"));
assert.deepEqual(actual, expected, "Compressed data must exactly preserve source row order, content, chapter metadata and additions count.");
assert.ok(actual.rows.length > 1800, "The complete Term 03 core vocabulary must be present.");
assert.equal(Object.keys(actual.unitMeta).length, 20, "All 20 Term 03 chapter metadata records must be present.");
console.log("PASS: gzip Term 03 data exactly preserves " + actual.rows.length + " source-backed rows and all chapter metadata.");
