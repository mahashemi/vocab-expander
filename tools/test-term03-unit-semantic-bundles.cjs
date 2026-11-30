#!/usr/bin/env node
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { writeSemanticUnitBundles } = require("./build-term03-unit-semantic-bundles.cjs");

const outputDir = process.argv[2] ? path.resolve(process.argv[2]) : fs.mkdtempSync(path.join(os.tmpdir(), "term03-semantic-unit-test-"));
const removeOutputAfterTest = !process.argv[2];
try {
  const result = writeSemanticUnitBundles(outputDir);
  const manifest = JSON.parse(fs.readFileSync(path.join(outputDir, "term03-semantic-unit-manifest.json"), "utf8"));
  assert.equal(manifest.totalRows, result.payload.rows.length);
  assert.ok(manifest.units.length >= 10);
  assert.equal(manifest.units.reduce((sum, unit) => sum + unit.count, 0), result.payload.rows.length);
  const reconstructed = [];
  const semantics = {};
  for (const unit of manifest.units) {
    const bytes = fs.readFileSync(path.join(outputDir, unit.file));
    assert.equal(bytes.length, unit.gzipBytes);
    const chunk = JSON.parse(zlib.gunzipSync(bytes).toString("utf8"));
    assert.equal(chunk.unit, unit.unit);
    assert.equal(chunk.rows.length, unit.count);
    assert.equal(Object.keys(chunk.semantics).length, unit.meaningCount);
    chunk.rows.forEach((row, index) => reconstructed.push({ index: chunk.sourceIndices[index], row }));
    for (const [key, value] of Object.entries(chunk.semantics)) {
      if (semantics[key]) assert.deepEqual(semantics[key], value, "semantic duplicates across units must be identical: " + key);
      semantics[key] = value;
    }
  }
  reconstructed.sort((a, b) => a.index - b.index);
  assert.deepEqual(reconstructed.map(x => x.row), result.payload.rows, "unit bundles must reconstruct the exact canonical rows");
  const expectedForRows = Object.fromEntries([...new Set(result.payload.rows.map(row => row.fa))]
    .filter(fa => result.semantics[fa]).map(fa => [fa, result.semantics[fa]]));
  assert.deepEqual(semantics, expectedForRows, "unit bundles must reconstruct every available row-level trilingual meaning exactly");
  for (const fa of manifest.plannedSemanticRecords) {
    const meaning = semantics[fa];
    assert.ok(meaning && meaning.faMeaning && meaning.enMeaning && meaning.arMeaning, "planned trilingual meaning must be present: " + fa);
  }
  assert.deepEqual(manifest.globals, result.payload.globals, "dedup audit and chapter metadata must remain exact");
  const expectedSourceCounts = Object.fromEntries(["FA3", "KH3", "N3", "SH3"].map(prefix => [
    prefix,
    result.payload.rows.filter(row => (row.sources || [row.source]).some(source => String(source || "").startsWith(prefix + "-"))).length
  ]));
  assert.deepEqual(manifest.sourceCounts, expectedSourceCounts, "portal source counts must remain complete even when only one unit is loaded");
  assert.deepEqual(manifest.progressMigration.canonicalIds, result.payload.rows.map(row => row.id));
  assert.deepEqual(manifest.progressMigration.legacyIdTargets["3|4|KH3-04|اختراع"], ["3|17|FA3-17|اختراع"], "legacy progress must map to the canonical cross-unit card even when its unit is not loaded");

  assert.ok(manifest.units.every(unit => unit.gzipBytes < result.fullGzipBytes / 2));
  console.log("PASS: " + manifest.units.length + " Term 03 unit bundles reconstruct all " + manifest.totalRows + " cards and every available row-level trilingual meaning; " + manifest.plannedSemanticRecords.length + " planned semantic records are complete.");
} finally {
  if (removeOutputAfterTest) fs.rmSync(outputDir, { recursive: true, force: true });
}
