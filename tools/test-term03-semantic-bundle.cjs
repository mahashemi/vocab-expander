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
const coreSource = files[0];
vm.runInNewContext(fs.readFileSync(path.join(website, coreSource), "utf8"), context, { filename: coreSource, timeout: 15000 });
const coreSemantics = JSON.parse(JSON.stringify(context.window.PERSIAN_SEMANTICS || {}));
for (const file of files.slice(1)) {
  vm.runInNewContext(fs.readFileSync(path.join(website, file), "utf8"), context, { filename: file, timeout: 15000 });
}
const semanticsPatch = Object.fromEntries(Object.entries(context.window.PERSIAN_SEMANTICS || {})
  .filter(([key, value]) => JSON.stringify(coreSemantics[key]) !== JSON.stringify(value)));
const expected = JSON.parse(JSON.stringify({
  semantics: semanticsPatch,
  globals: Object.fromEntries(Object.entries(context.window).filter(([key]) => key !== "PERSIAN_SEMANTICS"))
}));
const asset = path.join(website, "term03-semantic-data.json.gz");
assert.ok(fs.existsSync(asset), "The compressed Term 03 semantic asset must be generated before tests.");
const actual = JSON.parse(zlib.gunzipSync(fs.readFileSync(asset)).toString("utf8"));
const decoded = {};
for (const [key, pairs] of actual.records) {
  const record = {};
  for (const [index, value] of pairs) {
    assert.equal(typeof actual.fields[index], "string", "Every semantic field index must resolve");
    record[actual.fields[index]] = value;
  }
  decoded[key] = record;
}
assert.deepEqual({ semantics: decoded, globals: actual.globals }, expected, "The compact gzip semantic payload must exactly preserve source order, semantic updates and batch indexes.");
assert.ok(actual.records.length >= 500, "The complete trilingual semantic update set must be present.");
for (const key of ["TERM2_ADDITIONAL_SEMANTICS_BATCH1","TERM2_ADDITIONAL_SEMANTICS_BATCH2","TERM3_ADDITIONAL_SEMANTICS_BATCH1","TERM3_ADDITIONAL_SEMANTICS_BATCH46"]) {
  assert.ok(Array.isArray(actual.globals[key]) && actual.globals[key].length, "Missing compatibility index " + key);
}
console.log("PASS: compact gzip Term 03 semantic data exactly preserves " + actual.records.length + " semantic updates and all compatibility indexes.");
