#!/usr/bin/env node
"use strict";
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
const globals = Object.fromEntries(Object.entries(context.window).filter(([key]) => key !== "PERSIAN_SEMANTICS"));
const semanticsPatch = Object.fromEntries(Object.entries(context.window.PERSIAN_SEMANTICS || {})
  .filter(([key, value]) => JSON.stringify(coreSemantics[key]) !== JSON.stringify(value)));
const fields = Array.from(new Set(Object.values(semanticsPatch).flatMap(record => Object.keys(record))));
const fieldIndex = new Map(fields.map((field, index) => [field, index]));
const records = Object.entries(semanticsPatch).map(([key, record]) => [
  key,
  Object.entries(record).map(([field, value]) => [fieldIndex.get(field), value])
]);
const payload = {
  // Compact indexed tuples avoid repeating semantic field names thousands of
  // times. Only later-source updates are included so core/dedup meanings stay intact.
  fields,
  records,
  globals: JSON.parse(JSON.stringify(globals))
};
if (payload.records.length < 500 || Object.keys(payload.globals).length < 40) {
  throw new Error("Term 03 semantic sources did not produce the complete cross-term dictionary and batch indexes.");
}
const json = Buffer.from(JSON.stringify(payload) + "\n", "utf8");
const gzip = zlib.gzipSync(json, { level: 9, mtime: 0 });
const output = path.join(website, "term03-semantic-data.json.gz");
fs.writeFileSync(output, gzip);
console.log("Generated Term 03 semantic data: " + payload.records.length + " semantic updates; JSON " + json.length + " bytes; gzip " + gzip.length + " bytes; " + Object.keys(payload.globals).length + " compatibility indexes.");
