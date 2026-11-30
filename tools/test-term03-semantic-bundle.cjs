#!/usr/bin/env node
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const zlib = require("node:zlib");

const root = path.resolve(__dirname, "..");
const website = path.join(root, "website");
const files = [
  "term03-core-semantics.js",
  "semantic-meanings.js",
  "term01-semantic-additions.js",
  "term02-additional-semantics-01.js",
  "term02-additional-semantics-02.js",
  "term03-additional-semantics-bundle.js"
];
const context = { window: {}, console };
for (const file of files) {
  vm.runInNewContext(fs.readFileSync(path.join(website, file), "utf8"), context, { filename: file, timeout: 15000 });
}
const expected = JSON.parse(JSON.stringify({
  semantics: context.window.PERSIAN_SEMANTICS || {},
  globals: Object.fromEntries(Object.entries(context.window).filter(([key]) => key !== "PERSIAN_SEMANTICS"))
}));
const asset = path.join(website, "term03-semantic-data.json.gz");
assert.ok(fs.existsSync(asset), "The compressed Term 03 semantic asset must be generated before tests.");
const actual = JSON.parse(zlib.gunzipSync(fs.readFileSync(asset)).toString("utf8"));
assert.deepEqual(actual, expected, "The gzip semantic payload must exactly preserve source order, meaning records and batch indexes.");
assert.ok(Object.keys(actual.semantics).length >= 1000, "The complete trilingual semantic dictionary must be present.");
for (const key of ["TERM2_ADDITIONAL_SEMANTICS_BATCH1","TERM2_ADDITIONAL_SEMANTICS_BATCH2","TERM3_ADDITIONAL_SEMANTICS_BATCH1","TERM3_ADDITIONAL_SEMANTICS_BATCH46"]) {
  assert.ok(Array.isArray(actual.globals[key]) && actual.globals[key].length, "Missing compatibility index " + key);
}
console.log("PASS: gzip Term 03 semantic data exactly preserves " + Object.keys(actual.semantics).length + " meaning records and all compatibility indexes.");
