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
for (const file of files) {
  vm.runInNewContext(fs.readFileSync(path.join(website, file), "utf8"), context, { filename: file, timeout: 15000 });
}
const globals = Object.fromEntries(Object.entries(context.window).filter(([key]) => key !== "PERSIAN_SEMANTICS"));
const payload = {
  semantics: JSON.parse(JSON.stringify(context.window.PERSIAN_SEMANTICS || {})),
  globals: JSON.parse(JSON.stringify(globals))
};
if (Object.keys(payload.semantics).length < 1000 || Object.keys(payload.globals).length < 40) {
  throw new Error("Term 03 semantic sources did not produce the complete cross-term dictionary and batch indexes.");
}
const json = Buffer.from(JSON.stringify(payload) + "\n", "utf8");
const gzip = zlib.gzipSync(json, { level: 9, mtime: 0 });
const output = path.join(website, "term03-semantic-data.json.gz");
fs.writeFileSync(output, gzip);
console.log("Generated Term 03 semantic data: " + Object.keys(payload.semantics).length + " meanings; JSON " + json.length + " bytes; gzip " + gzip.length + " bytes; " + Object.keys(payload.globals).length + " compatibility indexes.");
