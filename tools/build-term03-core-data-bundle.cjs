#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const zlib = require("node:zlib");

const root = path.resolve(__dirname, "..");
const website = path.join(root, "website");
const context = { window: {}, console };
for (const file of ["term03-data.js", "term03-lexicon-additions.js"]) {
  const source = fs.readFileSync(path.join(website, file), "utf8");
  vm.runInNewContext(source, context, { filename: file, timeout: 10000 });
}
const payload = {
  rows: JSON.parse(JSON.stringify(context.window.TERM3_DATA || [])),
  unitMeta: JSON.parse(JSON.stringify(context.window.TERM3_UNIT_META || {})),
  additionsCount: Number(context.window.TERM3_ADDITIONS_COUNT) || 0
};
if (!payload.rows.length || Object.keys(payload.unitMeta).length !== 20) {
  throw new Error("Term 03 core source did not produce the expected rows and 20 chapter metadata records.");
}
const json = Buffer.from(JSON.stringify(payload) + "\n", "utf8");
const gzip = zlib.gzipSync(json, { level: 9, mtime: 0 });
const output = path.join(website, "term03-core-data.json.gz");
fs.writeFileSync(output, gzip);
console.log("Generated Term 03 core data: " + payload.rows.length + " rows; JSON " + json.length + " bytes; gzip " + gzip.length + " bytes.");
