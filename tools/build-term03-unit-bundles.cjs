#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { buildPayload } = require("./build-term03-final-data.cjs");

function writeUnitBundles(outputDir = fs.mkdtempSync(path.join(os.tmpdir(), "term03-units-"))) {
  const payload = buildPayload();
  const grouped = new Map();
  payload.rows.forEach((row, index) => {
    const unit = Number(row.unit);
    if (!Number.isInteger(unit) || unit < 1) throw new Error("Every final Term 03 row must have a positive unit: " + JSON.stringify(row));
    if (!grouped.has(unit)) grouped.set(unit, []);
    grouped.get(unit).push({ index, row });
  });
  fs.mkdirSync(outputDir, { recursive: true });
  const assignedSemantics = new Set();
  const units = [];
  let totalUnitGzipBytes = 0;
  let largestUnitGzipBytes = 0;
  for (const [unit, entries] of [...grouped].sort((a, b) => a[0] - b[0])) {
    const coreSemantics = {};
    for (const { row } of entries) {
      for (const key of [row.fa, row._term03OriginalFa].filter(Boolean)) {
        if (Object.prototype.hasOwnProperty.call(payload.coreSemantics, key)) {
          coreSemantics[key] = payload.coreSemantics[key];
          assignedSemantics.add(key);
        }
      }
    }
    const chunk = {
      version: 1,
      unit,
      sourceIndices: entries.map(entry => entry.index),
      rows: entries.map(entry => entry.row),
      coreSemantics
    };
    const json = Buffer.from(JSON.stringify(chunk) + "\n", "utf8");
    const gzip = zlib.gzipSync(json, { level: 9, mtime: 0 });
    const file = "term03-unit-" + String(unit).padStart(2, "0") + ".json.gz";
    fs.writeFileSync(path.join(outputDir, file), gzip);
    totalUnitGzipBytes += gzip.length;
    largestUnitGzipBytes = Math.max(largestUnitGzipBytes, gzip.length);
    units.push({ unit, count: entries.length, jsonBytes: json.length, gzipBytes: gzip.length, file });
  }
  const unassignedCoreSemantics = {};
  for (const [key, value] of Object.entries(payload.coreSemantics)) {
    if (!assignedSemantics.has(key)) unassignedCoreSemantics[key] = value;
  }
  const manifest = {
    version: 1,
    totalRows: payload.rows.length,
    units,
    globals: payload.globals,
    plannedSemanticChecks: payload.plannedSemanticChecks,
    unassignedCoreSemantics
  };
  const manifestJson = Buffer.from(JSON.stringify(manifest) + "\n", "utf8");
  fs.writeFileSync(path.join(outputDir, "term03-unit-manifest.json"), manifestJson);
  const fullGzipBytes = zlib.gzipSync(Buffer.from(JSON.stringify(payload) + "\n", "utf8"), { level: 9, mtime: 0 }).length;
  console.log("Term 03 unit-bundle experiment: " + units.length + " units; " + payload.rows.length + " cards; full snapshot " + fullGzipBytes + " B gzip; largest single unit " + largestUnitGzipBytes + " B gzip; unit gzip sum " + totalUnitGzipBytes + " B; manifest " + manifestJson.length + " B.");
  console.log("Per-unit payloads: " + units.map(x => x.unit + ":" + x.count + " cards/" + x.gzipBytes + " B").join(", "));
  return { payload, manifest, outputDir, fullGzipBytes, totalUnitGzipBytes, largestUnitGzipBytes };
}

if (require.main === module) writeUnitBundles();
module.exports = { writeUnitBundles };
