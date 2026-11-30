#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const path = require("node:path");
const zlib = require("node:zlib");

const root = path.resolve(__dirname, "..");
const website = path.join(root, "website");
const sourceFiles = [
  "term03-data.js",
  "term03-lexicon-additions.js",
  "term03-matn-verbs.js",
  "term03-source-audit.js",
  "term03-core-semantics.js",
  "term03-page1-additions.js",
  "term03-fa3-reviewed-additions.js",
  "term03-fa3-reading-additions.js",
  "term03-fa3-reading-additions-02.js",
  "term03-fa3-reading-additions-03.js",
  "term03-fa3-reading-additions-04.js",
  "term03-fa3-reading-additions-05.js",
  "term03-fa3-reading-additions-06.js",
  "term03-kh3-n3-additions-01.js",
  "term03-chapter-mapping.js",
  "term03-dedup.js"
];

function buildPayload() {
  const storage = new Map();
  global.window = {};
  global.localStorage = {
    getItem(key) { return storage.has(key) ? storage.get(key) : null; },
    setItem(key, value) { storage.set(key, String(value)); },
    removeItem(key) { storage.delete(key); }
  };
  window.localStorage = global.localStorage;
  window.console = console;
  window.performance = global.performance;
  window.TERM03_SEMANTICS_PENDING = true;
  for (const file of sourceFiles) require(path.join(website, file));
  const rows = JSON.parse(JSON.stringify(window.TERM3_DATA || []));
  const coreSemantics = JSON.parse(JSON.stringify(window.PERSIAN_SEMANTICS || {}));
  const globals = {};
  for (const [key, value] of Object.entries(window)) {
    if (["TERM3_DATA", "PERSIAN_SEMANTICS", "localStorage", "console", "performance"].includes(key) || typeof value === "function") continue;
    const serialized = JSON.stringify(value);
    if (serialized !== undefined) globals[key] = JSON.parse(serialized);
  }
  const plannedSemanticChecks = Array.isArray(window.TERM03_DEDUP_AUDIT?.plannedSemanticHeadwords)
    ? window.TERM03_DEDUP_AUDIT.plannedSemanticHeadwords.slice()
    : [];
  return { version: 1, rows, coreSemantics, globals, plannedSemanticChecks };
}

function writeBundle() {
  const payload = buildPayload();
  const audit = payload.globals.TERM03_DEDUP_AUDIT;
  if (!audit || payload.rows.length !== audit.expectedAfter || audit.after !== audit.expectedAfter) {
    throw new Error("Build-time Term 03 pipeline did not match its live dedup audit result.");
  }
  const json = Buffer.from(JSON.stringify(payload) + "\n", "utf8");
  const gzip = zlib.gzipSync(json, { level: 9, mtime: 0 });
  const output = path.join(website, "term03-final-data.json.gz");
  fs.writeFileSync(output, gzip);
  console.log("Generated precomputed Term 03 core: " + payload.rows.length + " final cards; JSON " + json.length + " bytes; gzip " + gzip.length + " bytes; " + Object.keys(payload.coreSemantics).length + " core meanings.");
  return payload;
}

if (require.main === module) writeBundle();
module.exports = { buildPayload, writeBundle };
