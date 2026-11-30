#!/usr/bin/env node
"use strict";
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { buildPayload } = require("./build-term03-final-data.cjs");

const semanticSources = [
  "semantic-meanings.js",
  "term01-semantic-additions.js",
  "term02-additional-semantics-01.js",
  "term02-additional-semantics-02.js",
  "term03-additional-semantics-bundle.js"
];
const normalize = value => String(value || "").normalize("NFKC")
  .replace(/[يى]/g, "ی").replace(/ك/g, "ک")
  .replace(/[\u064B-\u065F\u0670\u0640\u200c\sـ]/g, "").trim();

function writeSemanticUnitBundles(outputDir = fs.mkdtempSync(path.join(os.tmpdir(), "term03-semantic-units-"))) {
  const payload = buildPayload();
  const website = path.resolve(__dirname, "..", "website");
  for (const file of semanticSources) require(path.join(website, file));
  const semantics = window.PERSIAN_SEMANTICS || {};
  window.TERM03_SEMANTICS_PENDING = false;
  const missing = typeof window.__refreshTerm03DedupSemanticAudit === "function"
    ? window.__refreshTerm03DedupSemanticAudit()
    : [];
  if (missing.length) throw new Error("Complete source semantic pipeline still misses planned Term 03 records: " + missing.join(", "));

  const planned = new Set(payload.plannedSemanticChecks);
  const plannedSemanticRecords = [...new Set(payload.rows
    .filter(row => planned.has(normalize(row._term03OriginalFa)))
    .map(row => row.fa))];
  for (const fa of plannedSemanticRecords) {
    const record = semantics[fa];
    if (!record || !record.faMeaning || !record.enMeaning || !record.arMeaning) {
      throw new Error("Planned semantic record is incomplete: " + fa);
    }
  }

  const grouped = new Map();
  payload.rows.forEach((row, index) => {
    const unit = Number(row.unit);
    if (!Number.isInteger(unit) || unit < 1) throw new Error("Invalid Term 03 unit for " + row.fa);
    if (!grouped.has(unit)) grouped.set(unit, []);
    grouped.get(unit).push({ index, row });
  });
  fs.mkdirSync(outputDir, { recursive: true });
  const units = [];
  let totalUnitGzipBytes = 0;
  let largestUnitGzipBytes = 0;
  for (const [unit, entries] of [...grouped].sort((a, b) => a[0] - b[0])) {
    const unitSemantics = {};
    for (const { row } of entries) {
      if (semantics[row.fa]) unitSemantics[row.fa] = semantics[row.fa];
    }
    const chunk = {
      version: 1,
      unit,
      sourceIndices: entries.map(entry => entry.index),
      rows: entries.map(entry => entry.row),
      semantics: unitSemantics
    };
    const json = Buffer.from(JSON.stringify(chunk) + "\n", "utf8");
    const gzip = zlib.gzipSync(json, { level: 9, mtime: 0 });
    const file = "term03-unit-" + String(unit).padStart(2, "0") + ".json.gz";
    fs.writeFileSync(path.join(outputDir, file), gzip);
    totalUnitGzipBytes += gzip.length;
    largestUnitGzipBytes = Math.max(largestUnitGzipBytes, gzip.length);
    units.push({ unit, count: entries.length, meaningCount: Object.keys(unitSemantics).length, jsonBytes: json.length, gzipBytes: gzip.length, file });
  }
  const sourceCounts = Object.fromEntries(["FA3", "KH3", "N3", "SH3"].map(prefix => [
    prefix,
    payload.rows.filter(row => (row.sources || [row.source]).some(source => String(source || "").startsWith(prefix + "-"))).length
  ]));
  const canonicalIds = payload.rows.map(row => row.id);
  const legacyIdTargets = {};
  for (const row of payload.rows) {
    const legacyIds = Array.isArray(row._term03LegacyIds) && row._term03LegacyIds.length
      ? row._term03LegacyIds
      : ["3|" + row.unit + "|" + row.source + "|" + row.fa];
    for (const legacyId of legacyIds) {
      if (!legacyIdTargets[legacyId]) legacyIdTargets[legacyId] = [];
      if (!legacyIdTargets[legacyId].includes(row.id)) legacyIdTargets[legacyId].push(row.id);
    }
  }
  const manifest = {
    version: 1,
    totalRows: payload.rows.length,
    units,
    sourceCounts,
    progressMigration: { canonicalIds, legacyIdTargets },
    globals: payload.globals,
    plannedSemanticRecords
  };
  const manifestJson = Buffer.from(JSON.stringify(manifest) + "\n", "utf8");
  fs.writeFileSync(path.join(outputDir, "term03-semantic-unit-manifest.json"), manifestJson);
  const fullGzipBytes = zlib.gzipSync(Buffer.from(JSON.stringify({
    version: 1, rows: payload.rows, semantics, globals: payload.globals
  }) + "\n", "utf8"), { level: 9, mtime: 0 }).length;
  console.log("Term 03 unit + trilingual semantics experiment: " + units.length + " units; " + payload.rows.length + " cards; full rows+semantics " + fullGzipBytes + " B gzip; largest single unit " + largestUnitGzipBytes + " B gzip; unit gzip sum " + totalUnitGzipBytes + " B; manifest " + manifestJson.length + " B; " + Object.keys(semantics).length + " full semantic records.");
  console.log("Per-unit payloads: " + units.map(x => x.unit + ":" + x.count + " cards/" + x.meaningCount + " meanings/" + x.gzipBytes + " B").join(", "));
  return { payload, semantics, manifest, outputDir, fullGzipBytes, totalUnitGzipBytes, largestUnitGzipBytes };
}

if (require.main === module) writeSemanticUnitBundles(process.argv[2] ? path.resolve(process.argv[2]) : undefined);
module.exports = { writeSemanticUnitBundles };
