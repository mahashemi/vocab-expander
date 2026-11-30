#!/usr/bin/env node
"use strict";
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const zlib = require("node:zlib");
const { writeUnitBundles } = require("./build-term03-unit-bundles.cjs");

const outputDir = fs.mkdtempSync(path.join(os.tmpdir(), "term03-unit-test-"));
try {
  const result = writeUnitBundles(outputDir);
  const manifest = JSON.parse(fs.readFileSync(path.join(outputDir, "term03-unit-manifest.json"), "utf8"));
  assert.equal(manifest.totalRows, result.payload.rows.length);
  assert.ok(manifest.units.length >= 10, "Term 03 should expose independently loadable lesson units.");
  assert.equal(manifest.units.reduce((sum, unit) => sum + unit.count, 0), result.payload.rows.length);
  assert.equal(new Set(manifest.units.map(unit => unit.unit)).size, manifest.units.length);

  const reconstructed = [];
  const semantics = { ...manifest.unassignedCoreSemantics };
  for (const unit of manifest.units) {
    const bytes = fs.readFileSync(path.join(outputDir, unit.file));
    assert.equal(bytes.length, unit.gzipBytes, "manifest gzip size must match " + unit.file);
    const chunk = JSON.parse(zlib.gunzipSync(bytes).toString("utf8"));
    assert.equal(chunk.version, 1);
    assert.equal(chunk.unit, unit.unit);
    assert.equal(chunk.rows.length, unit.count);
    assert.equal(chunk.sourceIndices.length, chunk.rows.length);
    chunk.rows.forEach((row, index) => reconstructed.push({ index: chunk.sourceIndices[index], row }));
    for (const [key, value] of Object.entries(chunk.coreSemantics)) {
      if (semantics[key]) assert.deepEqual(semantics[key], value, "duplicated per-unit meaning must be identical: " + key);
      semantics[key] = value;
    }
  }
  reconstructed.sort((a, b) => a.index - b.index);
  assert.deepEqual(reconstructed.map(x => x.row), result.payload.rows, "all units must reconstruct the exact canonical final row order and content");
  assert.deepEqual(semantics, result.payload.coreSemantics, "per-unit plus unassigned semantics must reconstruct the exact core semantic dictionary");
  assert.deepEqual(manifest.globals, result.payload.globals, "dedup audits and chapter/addition metadata must remain exact");
  assert.deepEqual(manifest.plannedSemanticChecks, result.payload.plannedSemanticChecks);
  const first = manifest.units.find(unit => unit.unit === 1) || manifest.units[0];
  assert.ok(first.gzipBytes < result.fullGzipBytes / 2, "a single lesson unit should be materially smaller than the full Term 03 snapshot");
  console.log("PASS: " + manifest.units.length + " independently compressed Term 03 units reconstruct all " + manifest.totalRows + " cards, metadata and " + Object.keys(semantics).length + " core meanings exactly.");
} finally {
  fs.rmSync(outputDir, { recursive: true, force: true });
}
