/* Vocab release 2026-11-22-order-independent-shared-additions.
   Term data and features are loaded on demand. Shared Newestan additions run
   only after all three term arrays exist, preserving cross-term dedup order. */
(function () {
  "use strict";

  window.VOCAB_PORTAL_SUMMARY = Object.freeze({
    version: "2026-11-22-cross-term-dedup02",
    1: 762,
    2: 1107,
    3: 2161
  });

  const assetVersion = "20261209-memorized-library-diagnostics-v17";
  window.VOCAB_DATA_VERSION = assetVersion;
  const sharedSemanticScript = "semantic-meanings.js";
  const term01CoreScripts = [
    "term01-data.js",
    "term01-chapters-11-15.js",
    "term01-chapters-16-20.js",
    "term01-supplementary.js",
    "term01-amr-verbs.js"
  ];
  const term02CoreScripts = [
    "term02-data.js",
    "term02-lexicon-additions.js",
    "term02-proverbs.js"
  ];
  const sharedTermAdditions = [
    "newestan-lexicon-additions.js",
    "newestan-essay-vocabulary.js"
  ];
  const term01SemanticScripts = [
    "term01-semantic-additions.js",
    "term01-core-semantics.js"
  ];
  const term02SemanticScripts = [
    "term02-core-semantics.js",
    ...Array.from({ length: 9 }, (_, i) =>
      "term02-additional-semantics-" + String(i + 1).padStart(2, "0") + ".js"
    )
  ];
  // These cross-term meaning batches are required by the Term 03 semantic audit,
  // but not by its first vocabulary render. Load them in the post-render enrichment.
  const term03SharedSemanticDependencies = [
    "term01-semantic-additions.js",
    "term02-additional-semantics-01.js",
    "term02-additional-semantics-02.js"
  ];

  // Supplementary Term 03 meanings are not needed to draw the first lesson view.
  // Keep them as a separate, lazy enrichment layer so the route can render first.
  const term03AdditionalSemanticScripts = ["term03-additional-semantics-bundle.js"];

  const term03CoreScripts = [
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
    // Keep dedup after all reviewed Term 03 data and before Newestan-wide
    // vocabulary additions, matching the original page execution order.
    "term03-dedup.js"
  ];

  const sharedEssayScripts = [
    "newestan-writing-library.js",
    "newestan-language-lessons.js",
    "newestan-rubric.js",
    "newestan-writing-worksheets.js",
    "newestan-writing-ui.js"
  ];
  const featureScripts = {
    "1:essays": sharedEssayScripts,
    "2:khulasa": ["term02-khulasa.js"],
    "2:speeches": ["term02-speeches.js"],
    "2:essays": sharedEssayScripts,
    "3:khulasa": ["term03-khulasa.js"],
    "3:speeches": ["term03-speeches.js"],
    "3:essays": [
      "term03-newestan-final-insha.js",
      "term03-newestan-insha.js",
      "term03-newestan-teaching.js",
      "term03-newestan-teaching-ui.js",
      "term03-newestan-chapter-guide.js",
      ...sharedEssayScripts,
      "term03-newestan-standalone.js"
    ]
  };

  const scriptLoads = new Map();
  const termLoads = new Map();
  const termSemanticLoads = new Map();
  const featureLoads = new Map();
  const loadedTerms = new Set();
  let sharedSemanticsPromise = null;
  let coreTermsPromise = null;
  let learningSchoolPromise = null;
  let learningSemanticsPromise = null;
  let learningDataPromise = null;
  let learningIndexPromise = null;
  let term03SemanticsPromise = null;
  let term03CoreDataPromise = null;
  let term03FinalDataPromise = null;
  let term03UnitManifestPromise = null;
  const term03UnitLoads = new Map();
  const loadedTerm03Units = new Set();
  let sharedTermAdditionsPromise = null;
  let allTermCorePromise = null;

  // Dynamic scripts with async=false execute in insertion order. Insert an entire
  // dependency-ordered batch immediately so the browser can fetch files in parallel
  // without changing the original script execution order.
  function loadScriptsInOrder(files, replay, replayKey) {
    return Promise.all(files.map(file => loadScript(file, replay, replayKey)));
  }

  function loadScript(file, replay, replayKey) {
    const versionedFile = file + "?v=" + assetVersion;
    const src = replay ? versionedFile + "&term-replay=" + String(replayKey || "1") : versionedFile;
    if (scriptLoads.has(src)) return scriptLoads.get(src);

    const promise = new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = new URL(src, document.baseURI).href;
      script.async = false;
      script.onload = () => resolve();
      script.onerror = () => {
        script.remove();
        scriptLoads.delete(src);
        reject(new Error("Unable to load learning module: " + file));
      };
      document.head.appendChild(script);
    });
    scriptLoads.set(src, promise);
    return promise;
  }

  async function loadTerm03CoreData() {
    if (!term03CoreDataPromise) {
      term03CoreDataPromise = (async () => {
        // Modern browsers fetch a compact gzip JSON snapshot. Older browsers,
        // or deployments missing the generated asset, retain the canonical JS path.
        if (typeof DecompressionStream === "function" && typeof fetch === "function") {
          try {
            const url = new URL("term03-core-data.json.gz?v=" + assetVersion, document.baseURI);
            const response = await fetch(url.href);
            if (!response.ok || !response.body) throw new Error("Compressed Term 03 data is unavailable");
            const payload = await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).json();
            if (!payload || !Array.isArray(payload.rows) || !payload.rows.length || !payload.unitMeta) {
              throw new Error("Compressed Term 03 data has an invalid shape");
            }
            window.TERM3_DATA = payload.rows;
            window.TERM3_UNIT_META = payload.unitMeta;
            window.TERM3_ADDITIONS_COUNT = Number(payload.additionsCount) || 0;
            return;
          } catch (error) {
            console.warn("Compressed Term 03 data could not be used; falling back to source scripts.", error);
          }
        }
        await loadScriptsInOrder(["term03-data.js", "term03-lexicon-additions.js"], false);
      })().catch(error => {
        term03CoreDataPromise = null;
        throw error;
      });
    }
    return term03CoreDataPromise;
  }

  function migrateTerm03Progress(rows, migrationInfo) {
    let progressMigrated = false;
    try {
      const marker = "term03_dedup_migration_v2";
      if (localStorage.getItem(marker) !== "1") {
        const done = new Set(JSON.parse(localStorage.getItem("persian_done_v1") || "[]"));
        const live = new Set(migrationInfo && Array.isArray(migrationInfo.canonicalIds) ? migrationInfo.canonicalIds : rows.map(item => item.id));
        const idTargets = new Map();
        if (migrationInfo && migrationInfo.legacyIdTargets) {
          for (const [legacy, targets] of Object.entries(migrationInfo.legacyIdTargets)) idTargets.set(legacy, new Set(Array.isArray(targets) ? targets : []));
        } else {
          for (const item of rows) {
            const legacyIds = item._term03LegacyIds || ["3|" + item.unit + "|" + item.source + "|" + item.fa];
            for (const legacy of legacyIds) {
              if (!idTargets.has(legacy)) idTargets.set(legacy, new Set());
              idTargets.get(legacy).add(item.id);
            }
          }
        }
        for (const [legacy, targets] of idTargets) {
          if (!done.has(legacy)) continue;
          for (const target of targets) if (!done.has(target)) { done.add(target); progressMigrated = true; }
          // Removing a stale legacy ID is a persisted migration change too, even if its canonical target was already marked done.
          if (!live.has(legacy) && done.delete(legacy)) progressMigrated = true;
        }
        if (progressMigrated) localStorage.setItem("persian_done_v1", JSON.stringify([...done]));
        localStorage.setItem(marker, "1");
      }
    } catch (error) {
      console.warn("Term 03 memorisation migration could not be saved", error);
    }
    if (window.TERM03_DEDUP_AUDIT) window.TERM03_DEDUP_AUDIT.progressMigrated = progressMigrated;
    return progressMigrated;
  }

  async function loadTerm03UnitManifest() {
    if (!term03UnitManifestPromise) {
      term03UnitManifestPromise = (async () => {
        const url = new URL("term03-units/term03-semantic-unit-manifest.json?v=" + assetVersion, document.baseURI);
        const response = await fetch(url.href);
        if (!response.ok) throw new Error("Term 03 unit manifest is unavailable");
        const manifest = await response.json();
        if (!manifest || manifest.version !== 1 || !Array.isArray(manifest.units) || !manifest.units.length ||
            !manifest.globals || !manifest.globals.TERM03_DEDUP_AUDIT || !manifest.progressMigration ||
            !Array.isArray(manifest.progressMigration.canonicalIds) || !manifest.progressMigration.legacyIdTargets ||
            !manifest.sourceCounts || !Array.isArray(manifest.plannedSemanticRecords)) {
          throw new Error("Term 03 unit manifest has an invalid shape");
        }
        window.TERM03_UNIT_MANIFEST = manifest;
        window.TERM3_UNIT_INDEX = manifest.units.map(item => Number(item.unit)).sort((a, b) => a - b);
        window.TERM3_SOURCE_COUNTS = manifest.sourceCounts;
        Object.assign(window, manifest.globals);
        if (!Array.isArray(window.TERM3_DATA)) window.TERM3_DATA = [];
        if (!window.PERSIAN_SEMANTICS) window.PERSIAN_SEMANTICS = {};
        window.TERM03_UNIT_CHUNK_MODE = true;
        window.TERM03_SEMANTICS_PENDING = true;
        window.TERM03_SEMANTICS_READY = false;
        window.TERM03_UNIT_SEMANTICS_READY = false;
        window.__refreshTerm03DedupSemanticAudit = () => {
          const semantics = window.PERSIAN_SEMANTICS || {};
          const missing = manifest.plannedSemanticRecords.filter(fa => {
            const item = semantics[fa];
            return !item || !item.faMeaning || !item.enMeaning || !item.arMeaning;
          });
          if (window.TERM03_DEDUP_AUDIT) window.TERM03_DEDUP_AUDIT.missingSemantics = missing;
          return missing;
        };
        return manifest;
      })().catch(error => {
        term03UnitManifestPromise = null;
        throw error;
      });
    }
    return term03UnitManifestPromise;
  }

  async function ensureTerm03UnitLoaded(unit) {
    const number = Number(unit);
    if (!Number.isInteger(number) || number < 1) return ensureTermLoaded(3);
    if (loadedTerms.has(3)) {
      window.TERM03_CURRENT_UNIT = number;
      window.TERM03_UNIT_SEMANTICS_READY = window.TERM03_SEMANTICS_READY === true;
      return;
    }
    if (loadedTerm03Units.has(number)) {
      window.TERM03_CURRENT_UNIT = number;
      window.TERM03_UNIT_SEMANTICS_READY = true;
      return;
    }
    if (term03UnitLoads.has(number)) return term03UnitLoads.get(number);
    const promise = (async () => {
      if (typeof DecompressionStream !== "function" || typeof fetch !== "function") {
        await loadTerm03FinalData();
        window.TERM03_UNIT_CHUNK_MODE = false;
        window.TERM03_CORE_READY = true;
        loadedTerms.add(3);
        if (typeof window.__refreshVocabBooks === "function") window.__refreshVocabBooks();
        if (loadedTerms.size === 3) await ensureSharedTermAdditions();
        return;
      }
      try {
        const manifest = await loadTerm03UnitManifest();
        const unitInfo = manifest.units.find(item => Number(item.unit) === number);
        if (!unitInfo) throw new Error("Term 03 unit " + number + " is not present in the unit manifest");
        const url = new URL("term03-units/" + unitInfo.file + "?v=" + assetVersion, document.baseURI);
        const response = await fetch(url.href);
        if (!response.ok || !response.body) throw new Error("Term 03 unit " + number + " is unavailable");
        const payload = await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).json();
        if (!payload || payload.version !== 1 || Number(payload.unit) !== number ||
            !Array.isArray(payload.rows) || payload.rows.length !== Number(unitInfo.count) ||
            !payload.semantics || Object.keys(payload.semantics).length !== Number(unitInfo.meaningCount) ||
            payload.rows.some(row => Number(row.unit) !== number)) {
          throw new Error("Term 03 unit " + number + " has an invalid payload");
        }
        const existingIds = new Set((window.TERM3_DATA || []).map(row => row.id));
        if (payload.rows.some(row => existingIds.has(row.id))) throw new Error("Term 03 unit " + number + " duplicates an already loaded card ID");
        const planned = new Set(manifest.plannedSemanticRecords);
        const missingForUnit = payload.rows.filter(row => planned.has(row.fa)).filter(row => {
          const meaning = payload.semantics[row.fa];
          return !meaning || !meaning.faMeaning || !meaning.enMeaning || !meaning.arMeaning;
        }).map(row => row.fa);
        if (missingForUnit.length) throw new Error("Term 03 unit " + number + " is missing meanings: " + missingForUnit.join(", "));

        window.TERM3_DATA = (window.TERM3_DATA || []).concat(payload.rows);
        window.PERSIAN_SEMANTICS = Object.assign(window.PERSIAN_SEMANTICS || {}, payload.semantics);
        loadedTerm03Units.add(number);
        window.TERM03_LOADED_UNITS = [...loadedTerm03Units].sort((a, b) => a - b);
        window.TERM03_CURRENT_UNIT = number;
        window.TERM03_CORE_READY = true;
        migrateTerm03Progress(window.TERM3_DATA, manifest.progressMigration);
        if (typeof window.__refreshVocabBooks !== "function") throw new Error("The vocabulary app bootstrap is not ready to accept Term 03 data.");
        window.__refreshVocabBooks();
        const missing = window.__refreshTerm03DedupSemanticAudit();
        const allUnitsLoaded = manifest.units.every(item => loadedTerm03Units.has(Number(item.unit)));
        window.TERM03_SEMANTICS_PENDING = missing.length > 0;
        window.TERM03_SEMANTICS_READY = allUnitsLoaded && missing.length === 0;
        window.TERM03_UNIT_SEMANTICS_READY = true;
        if (allUnitsLoaded) {
          if (missing.length) throw new Error("Term 03 unit semantics are incomplete: " + missing.join(", "));
          loadedTerms.add(3);
          if (loadedTerms.size === 3) await ensureSharedTermAdditions();
        }
        if (window.updateGlobalStats) window.updateGlobalStats();
        if (window.performance && window.performance.mark) window.performance.mark("vocab-term03-unit-" + String(number).padStart(2, "0") + "-ready");
      } catch (error) {
        console.warn("Term 03 unit-scoped delivery failed; falling back to the full canonical dataset.", error);
        await loadTerm03FinalData();
        window.TERM03_UNIT_CHUNK_MODE = false;
        window.TERM03_UNIT_SEMANTICS_READY = false;
        window.TERM03_CORE_READY = true;
        loadedTerms.add(3);
        if (typeof window.__refreshVocabBooks === "function") window.__refreshVocabBooks();
        if (loadedTerms.size === 3) await ensureSharedTermAdditions();
      }
    })().catch(error => {
      term03UnitLoads.delete(number);
      throw error;
    });
    term03UnitLoads.set(number, promise);
    return promise;
  }
  async function loadTerm03FinalData() {
    if (!term03FinalDataPromise) {
      term03FinalDataPromise = (async () => {
        if (typeof DecompressionStream === "function" && typeof fetch === "function") {
          try {
            const url = new URL("term03-final-data.json.gz?v=" + assetVersion, document.baseURI);
            const response = await fetch(url.href);
            if (!response.ok || !response.body) throw new Error("Precomputed Term 03 data is unavailable");
            const payload = await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).json();
            if (!payload || payload.version !== 1 || !Array.isArray(payload.rows) || !payload.rows.length ||
                !payload.coreSemantics || !payload.globals || !payload.globals.TERM03_DEDUP_AUDIT ||
                !Array.isArray(payload.plannedSemanticChecks)) {
              throw new Error("Precomputed Term 03 data has an invalid shape");
            }
            window.TERM3_DATA = payload.rows;
            window.PERSIAN_SEMANTICS = Object.assign(window.PERSIAN_SEMANTICS || {}, payload.coreSemantics);
            Object.assign(window, payload.globals);
            migrateTerm03Progress(payload.rows, window.TERM03_UNIT_MANIFEST && window.TERM03_UNIT_MANIFEST.progressMigration);
            window.TERM03_UNIT_CHUNK_MODE = false;
            window.TERM03_UNIT_SEMANTICS_READY = false;
            const plannedHeadwords = new Set(payload.plannedSemanticChecks);
            const norm = value => String(value || "").normalize("NFKC")
              .replace(/[يى]/g, "ی").replace(/ك/g, "ک")
              .replace(/[\u064B-\u065F\u0670\u0640\u200c\sـ]/g, "")
              .trim();
            window.__refreshTerm03DedupSemanticAudit = () => {
              const semantics = window.PERSIAN_SEMANTICS || {};
              const missing = window.TERM3_DATA
                .filter(item => plannedHeadwords.has(norm(item._term03OriginalFa)) &&
                  (!semantics[item.fa] || !semantics[item.fa].faMeaning || !semantics[item.fa].enMeaning || !semantics[item.fa].arMeaning))
                .map(item => item.fa);
              if (window.TERM03_DEDUP_AUDIT) window.TERM03_DEDUP_AUDIT.missingSemantics = missing;
              return missing;
            };
            return;
          } catch (error) {
            console.warn("Precomputed Term 03 data could not be used; falling back to source scripts.", error);
          }
        }
        await loadTerm03CoreData();
        await loadScriptsInOrder(term03CoreScripts, false);
      })().catch(error => {
        term03FinalDataPromise = null;
        throw error;
      });
    }
    return term03FinalDataPromise;
  }

  async function ensureCoreTerms() {
    // The app bootstrap is loaded up front; term data itself is fetched only for
    // the active term. This keeps a Term 03 deep link from downloading Terms 01/02.
    if (!coreTermsPromise) {
      coreTermsPromise = Promise.resolve().then(() => {
        if (typeof window.__refreshVocabBooks !== "function") {
          throw new Error("The vocabulary app bootstrap is not ready to accept term data.");
        }
      }).catch(error => {
        coreTermsPromise = null;
        throw error;
      });
    }
    return coreTermsPromise;
  }

  async function loadSharedTermAdditions() {
    // These source-backed additions may target any term. Wait until all three
    // canonical term arrays exist so duplicate resolution is independent of
    // which term the learner happened to open first.
    await loadScriptsInOrder(sharedTermAdditions, true, "terms-1-2-3");
    if (typeof window.__refreshVocabBooks === "function") window.__refreshVocabBooks();
  }

  async function ensureSharedTermAdditions() {
    if (![1, 2, 3].every(term => loadedTerms.has(term))) return;
    if (!sharedTermAdditionsPromise) {
      sharedTermAdditionsPromise = loadSharedTermAdditions().catch(error => {
        sharedTermAdditionsPromise = null;
        throw error;
      });
    }
    return sharedTermAdditionsPromise;
  }

  async function ensureSharedSemantics() {
    if (!sharedSemanticsPromise) {
      sharedSemanticsPromise = loadScript(sharedSemanticScript, false).catch(error => {
        sharedSemanticsPromise = null;
        throw error;
      });
    }
    return sharedSemanticsPromise;
  }

  async function ensureTermLoaded(term) {
    const number = Number(term);
    if (![1, 2, 3].includes(number) || loadedTerms.has(number)) return;
    if (termLoads.has(number)) return termLoads.get(number);

    const promise = (async () => {
      await ensureCoreTerms();
      if (number === 1) {
        await loadScriptsInOrder(term01CoreScripts, false);
        window.__refreshVocabBooks();
      } else if (number === 2) {
        await loadScriptsInOrder(term02CoreScripts, false);
        window.__refreshVocabBooks();
      } else if (number === 3) {
        // The dedup plan audits semantic coverage, but its data transformation does
        // not require all 46 supplementary meaning batches. Mark the audit pending
        // until the background enrichment layer has completed.
        window.TERM03_SEMANTICS_PENDING = true;
        await loadTerm03FinalData();
        window.TERM03_UNIT_CHUNK_MODE = false;
        window.TERM03_UNIT_SEMANTICS_READY = false;
        window.TERM03_CORE_READY = true;

        if (typeof window.__refreshVocabBooks !== "function") {
          throw new Error("The vocabulary app bootstrap is not ready to accept Term 03 data.");
        }
        window.__refreshVocabBooks();
      }

      loadedTerms.add(number);
      if (loadedTerms.size === 3) await ensureSharedTermAdditions();
      if (window.updateGlobalStats) window.updateGlobalStats();
    })().catch(error => {
      loadedTerms.delete(number);
      termLoads.delete(number);
      throw error;
    });

    termLoads.set(number, promise);
    return promise;
  }

  async function ensureTermSemantics(term) {
    const number = Number(term);
    if (![1, 2].includes(number)) return;
    const readyFlag = number === 1 ? "TERM01_SEMANTICS_READY" : "TERM02_SEMANTICS_READY";
    if (window[readyFlag]) return;
    if (termSemanticLoads.has(number)) return termSemanticLoads.get(number);

    const promise = (async () => {
      await ensureTermLoaded(number);
      await ensureSharedSemantics();
      await loadScriptsInOrder(number === 1 ? term01SemanticScripts : term02SemanticScripts, false);
      window[readyFlag] = true;
      if (typeof window.__refreshVocabBooks === "function") window.__refreshVocabBooks();
      if (window.performance && window.performance.mark) {
        window.performance.mark("vocab-term" + String(number).padStart(2, "0") + "-semantics-ready");
      }
      if (typeof window.refreshActiveTermViewIfSafe === "function") window.refreshActiveTermViewIfSafe();
    })().catch(error => {
      window[readyFlag] = false;
      termSemanticLoads.delete(number);
      throw error;
    });
    termSemanticLoads.set(number, promise);
    return promise;
  }

  async function ensureTerm03Semantics() {
    if (window.TERM03_SEMANTICS_READY) return;
    if (window.TERM03_UNIT_CHUNK_MODE && !loadedTerms.has(3)) return;
    if (window.TERM03_UNIT_CHUNK_MODE && loadedTerms.has(3)) {
      const missing = typeof window.__refreshTerm03DedupSemanticAudit === "function" ? window.__refreshTerm03DedupSemanticAudit() : [];
      if (missing.length) throw new Error("Term 03 unit semantics are incomplete: " + missing.join(", "));
      window.TERM03_SEMANTICS_PENDING = false;
      window.TERM03_SEMANTICS_READY = true;
      return;
    }
    if (!term03SemanticsPromise) {
      term03SemanticsPromise = (async () => {
        await ensureTermLoaded(3);
        await ensureSharedSemantics();
        await loadScriptsInOrder(term03SharedSemanticDependencies, false);
        await loadScriptsInOrder(term03AdditionalSemanticScripts, false);
        window.TERM03_SEMANTICS_PENDING = false;
        const missing = typeof window.__refreshTerm03DedupSemanticAudit === "function"
          ? window.__refreshTerm03DedupSemanticAudit()
          : (window.TERM03_DEDUP_AUDIT && window.TERM03_DEDUP_AUDIT.missingSemantics) || [];
        if (missing.length) {
          throw new Error("Term 03 semantic enrichment is incomplete: " + missing.join(", "));
        }
        window.TERM03_SEMANTICS_READY = true;
        if (window.performance && window.performance.mark) window.performance.mark("vocab-term03-semantics-ready");
      })().catch(error => {
        term03SemanticsPromise = null;
        window.TERM03_SEMANTICS_PENDING = true;
        throw error;
      });
    }
    return term03SemanticsPromise;
  }

  async function ensureAllTermCoreDataLoaded() {
    if (window.ALL_TERM_CORE_DATA_READY) return;
    if (!allTermCorePromise) {
      allTermCorePromise = Promise.all([1, 2, 3].map(term => ensureTermLoaded(term))).then(() => {
        window.ALL_TERM_CORE_DATA_READY = true;
        if (window.performance && window.performance.mark) window.performance.mark("vocab-all-term-core-ready");
        if (typeof window.refreshActiveTermViewIfSafe === "function") window.refreshActiveTermViewIfSafe();
      }).catch(error => {
        allTermCorePromise = null;
        throw error;
      });
    }
    return allTermCorePromise;
  }

  async function ensureAllTermsLoaded() {
    // Search and cross-term study require complete data and semantics. Normal
    // route rendering can begin with the active term and enrich in the background.
    await ensureAllTermCoreDataLoaded();
    await Promise.all([ensureTermSemantics(1), ensureTermSemantics(2), ensureTerm03Semantics()]);
  }

  async function ensureFeatureLoaded(term, feature) {
    const number = Number(term);
    const key = number + ":" + feature;
    const files = featureScripts[key];
    if (!files) return;
    if (feature === "essays") await ensureAllTermsLoaded();
    else {
      await ensureTermLoaded(number);
      if (number === 3) await ensureTerm03Semantics();
      else await ensureTermSemantics(number);
    }
    if (featureLoads.has(key)) return featureLoads.get(key);

    const promise = (async () => {
      await loadScriptsInOrder(files, false);
    })().catch(error => {
      featureLoads.delete(key);
      throw error;
    });
    featureLoads.set(key, promise);
    return promise;
  }

  async function ensureLearningSchoolIndex() {
    if (window.LEARNING_SCHOOL_INDEX) return window.LEARNING_SCHOOL_INDEX;
    if (!learningIndexPromise) {
      learningIndexPromise = (async () => {
        // A tiny no-store pointer keeps the content-hashed JSON assets fresh
        // whenever GitHub Actions regenerates them from the current OCR sources.
        const url = new URL("learning/data/learning-school-index.json?t=" + Date.now(), document.baseURI);
        const response = await fetch(url.href, { cache: "no-store" });
        if (!response.ok) throw new Error("Unable to load the Learning School data index (" + response.status + ")");
        const index = await response.json();
        if (index.schemaVersion !== 1 || typeof index.coreUrl !== "string" || typeof index.meaningsUrl !== "string") {
          throw new Error("The Learning School data index has an unsupported schema");
        }
        window.LEARNING_SCHOOL_INDEX = index;
        return index;
      })().catch(error => {
        learningIndexPromise = null;
        throw error;
      });
    }
    return learningIndexPromise;
  }

  async function fetchLearningSchoolJson(gzipUrl, plainUrl) {
    if (gzipUrl && typeof DecompressionStream === "function") {
      try {
        const compressed = await fetch(new URL(gzipUrl, document.baseURI).href, { cache: "force-cache" });
        if (compressed.ok) {
          if ((compressed.headers.get("content-encoding") || "").toLowerCase().includes("gzip")) {
            return compressed.json();
          }
          const bytes = await compressed.arrayBuffer();
          const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
          return await new Response(stream).json();
        }
      } catch (error) {
        // Older browsers or a misconfigured static MIME type can use the plain JSON fallback.
      }
    }
    const response = await fetch(new URL(plainUrl, document.baseURI).href, { cache: "force-cache" });
    if (!response.ok) throw new Error("Unable to load Learning School data (" + response.status + ")");
    return response.json();
  }

  async function ensureLearningSchoolData() {
    if (window.LEARNING_SCHOOL_DATA) return window.LEARNING_SCHOOL_DATA;
    if (!learningDataPromise) {
      learningDataPromise = (async () => {
        const index = await ensureLearningSchoolIndex();
        const data = await fetchLearningSchoolJson(index.coreGzipUrl, index.coreUrl);
        if (data.schemaVersion !== 1 || !Array.isArray(data.rows) || !data.aliasIndex || !data.aliasIndex.valid) {
          throw new Error("The precomputed Learning School data has an unsupported or incomplete schema");
        }
        window.LEARNING_SCHOOL_DATA = data;
        if (window.performance && window.performance.mark) {
          window.performance.mark("vocab-learning-school-data-ready");
        }
        return data;
      })().catch(error => {
        learningDataPromise = null;
        throw error;
      });
    }
    return learningDataPromise;
  }

  async function ensureLearningSemantics() {
    if (window.LEARNING_SCHOOL_SEMANTICS_READY) return;
    if (!learningSemanticsPromise) {
      learningSemanticsPromise = (async () => {
        const data = await ensureLearningSchoolData();
        const index = await ensureLearningSchoolIndex();
        const payload = await fetchLearningSchoolJson(index.meaningsGzipUrl, index.meaningsUrl);
        if (payload.schemaVersion !== 1 || !payload.byItemId) throw new Error("The trilingual Learning School data has an unsupported schema");
        const aliases = data.aliasIndex.aliases || {};
        const meanings = payload.byItemId;
        for (const row of data.rows) {
          const canonicalId = aliases[String(row.id)] ||
            aliases["vocab:source:" + encodeURIComponent(String(row.id)) + ":" + encodeURIComponent(String(row.fa || ""))];
          const itemMeanings = meanings[canonicalId];
          if (itemMeanings) row.sem = itemMeanings;
        }
        window.LEARNING_SCHOOL_SEMANTICS_READY = true;
        if (window.performance && window.performance.mark) {
          window.performance.mark("vocab-learning-school-semantics-ready");
        }
      })().catch(error => {
        learningSemanticsPromise = null;
        throw error;
      });
    }
    return learningSemanticsPromise;
  }

  async function ensureLearningSchool() {
    if (!learningSchoolPromise) {
      learningSchoolPromise = (async () => {
        if (window.performance && window.performance.mark) {
          window.performance.mark("vocab-learning-school-start");
        }
        // The static core index is generated by GitHub Actions. The browser
        // downloads one compact JSON asset instead of evaluating all term scripts.
        await ensureLearningSchoolData();
        await loadScriptsInOrder(["learning/dictation.js", "learning/memorized-words.js", "learning/identity.js", "learning/manifest.js", "learning/mode-registry.js", "learning/imla.js", "learning/imla-school.js", "learning/skip-gram.js", "learning/letter-sequence.js", "learning/reverse-meaning.js", "learning/review-scheduler.js", "learning/confidence-estimator.js", "learning/exercise-recommender.js", "learning/meaning-recall.js", "learning/progress-summary.js", "learning/learning-school.js"], false);
        if (window.performance && window.performance.mark) {
          window.performance.mark("vocab-learning-school-core-ready");
        }
      })().catch(error => {
        learningSchoolPromise = null;
        throw error;
      });
    }
    return learningSchoolPromise;
  }

  window.ensureLearningSchool = ensureLearningSchool;
  window.ensureLearningSchoolData = ensureLearningSchoolData;
  window.ensureLearningSemantics = ensureLearningSemantics;
  window.ensureAllTermCoreDataLoaded = ensureAllTermCoreDataLoaded;
  window.ensureTerm03Semantics = ensureTerm03Semantics;
  window.ensureTerm03UnitLoaded = ensureTerm03UnitLoaded;
  window.ensureTermSemantics = ensureTermSemantics;
  window.ensureTermLoaded = ensureTermLoaded;
  window.ensureAllTermsLoaded = ensureAllTermsLoaded;
  window.ensureFeatureLoaded = ensureFeatureLoaded;
  window.getLoadedTermNumbers = () => [1, 2, 3].filter(term => loadedTerms.has(term));
})();
