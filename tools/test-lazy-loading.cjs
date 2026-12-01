#!/usr/bin/env node
'use strict';

// Browser smoke tests for the lazy-loaded Term 03 payload and lesson features.
const { chromium } = require('playwright');

const targetUrl = new URL(process.env.SITE_URL || 'https://mahashemi.github.io/vocab-expander/');
targetUrl.searchParams.set('ci-run', process.env.GITHUB_RUN_ID || String(Date.now()));
const target = targetUrl.toString();

function routeUrl(hash, params = {}) {
  const url = new URL(target);
  for (const [key, value] of Object.entries(params)) url.searchParams.set(key, value);
  url.hash = hash;
  return url.toString();
}

async function waitFor(page, expression, label, timeout = 120000) {
  await page.waitForFunction(expression, null, { timeout });
  console.log('PASS: ' + label);
}

(async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const context = await browser.newContext({ viewport: { width: 1365, height: 900 } });
  const page = await context.newPage();
  const pageErrors = [];
  const dedupAuditErrors = [];
  page.on('pageerror', error => pageErrors.push(String(error)));
  page.on('console', message => {
    if (message.type() === 'error' && message.text().includes('Term 03 deduplication audit requires attention')) {
      dedupAuditErrors.push(message.text());
    }
    if (message.type() === 'error' && /Term 0[12].*semantic|semantic enrichment failed/i.test(message.text())) {
      console.log('BROWSER ERROR: ' + message.text());
    }
  });

  try {
    await page.goto(target, { waitUntil: 'load', timeout: 120000 });
    await page.waitForSelector('#globalSearchInput', { state: 'visible', timeout: 60000 });
    const initial = await page.evaluate(() => ({
      studyHomeRenderer: typeof window.home,
      term1DataType: typeof window.TERM1_DATA,
      term2DataType: typeof window.TERM2_DATA,
      term3DataType: typeof window.TERM3_DATA,
      dedupApplied: !!window.TERM03_DEDUP_APPLIED,
      loaderReady: typeof window.ensureTermLoaded === 'function',
      loadedTerms: window.getLoadedTermNumbers ? window.getLoadedTermNumbers() : null,
      portalSummary: window.VOCAB_PORTAL_SUMMARY || null,
    }));
    if (initial.studyHomeRenderer !== 'function') throw new Error('The study-list renderer must be explicitly available to the term router: ' + JSON.stringify(initial));
    if (initial.term1DataType !== 'undefined' || initial.term2DataType !== 'undefined' || initial.term3DataType !== 'undefined' || initial.dedupApplied) {
      throw new Error('Term 03 data was loaded on the initial portal visit; lazy loading did not hold.');
    }
    if (!initial.loaderReady || !initial.portalSummary || initial.portalSummary[3] !== 2161 || !Array.isArray(initial.loadedTerms) || initial.loadedTerms.length !== 0) {
      throw new Error('Initial portal summary or Term 03 loader is unavailable: ' + JSON.stringify(initial));
    }
    console.log('PASS: initial portal is visible without loading Term 03 data');

    // A fresh page must be able to open Term 03 without first visiting Term 01/02.
    const directPage = await context.newPage();
    directPage.on('pageerror', error => pageErrors.push(String(error)));
    await directPage.goto(routeUrl('#/term/3/fa/chapter/1', { 'route-test': 'fresh-term03' }), { waitUntil: 'domcontentloaded', timeout: 120000 });
    const freshRouteState = await directPage.evaluate(() => ({
      boot: document.documentElement.classList.contains('route-boot'),
      requestedRoute: location.hash === '#/term/3/fa/chapter/1',
      contentReady: !!document.querySelector('.term-welcome')
    }));
    if (!freshRouteState.boot && !(freshRouteState.requestedRoute && freshRouteState.contentReady)) {
      throw new Error('Fresh Term 03 deep link exposed the portal before its requested route was ready: ' + JSON.stringify(freshRouteState));
    }
    await waitFor(directPage, 'window.TERM03_DEDUP_APPLIED === true && Array.isArray(window.TERM3_DATA) && window.TERM3_DATA.length > 0 && window.TERM3_DATA.every(row => Number(row.unit) === 1) && Array.isArray(window.TERM3_UNIT_INDEX) && window.TERM3_UNIT_INDEX.length === 20', 'fresh Term 03 deep link loads only its requested unit and retains the complete chapter index');
    await waitFor(directPage, 'window.TERM03_DEDUP_AUDIT && window.TERM03_DEDUP_AUDIT.after === 2093 && window.TERM03_DEDUP_AUDIT.expectedAfter === 2093', 'unit-scoped Term 03 manifest restores the complete global dedup audit');
    const compressedCoreDelivery = await directPage.evaluate(() => {
      const names = performance.getEntriesByType("resource").map(entry => new URL(entry.name).pathname);
      const coreScripts = [
        "term03-data.js","term03-lexicon-additions.js","term03-matn-verbs.js","term03-source-audit.js",
        "term03-core-semantics.js","term03-page1-additions.js","term03-fa3-reviewed-additions.js",
        "term03-fa3-reading-additions.js","term03-fa3-reading-additions-02.js","term03-fa3-reading-additions-03.js",
        "term03-fa3-reading-additions-04.js","term03-fa3-reading-additions-05.js","term03-fa3-reading-additions-06.js",
        "term03-kh3-n3-additions-01.js","term03-chapter-mapping.js","term03-dedup.js"
      ];
      return {
        manifest: names.some(name => name.endsWith("/term03-semantic-unit-manifest.json")),
        unit: names.some(name => name.endsWith("/term03-unit-01.json.gz")),
        fullSnapshot: names.some(name => name.endsWith("/term03-final-data.json.gz")),
        oldCompressed: names.some(name => name.endsWith("/term03-core-data.json.gz")),
        legacyRequests: names.filter(name => coreScripts.some(file => name.endsWith("/" + file)))
      };
    });
    if (!compressedCoreDelivery.manifest || !compressedCoreDelivery.unit || compressedCoreDelivery.fullSnapshot ||
        compressedCoreDelivery.oldCompressed || compressedCoreDelivery.legacyRequests.length) {
      throw new Error("Modern chapter routes should use the unit manifest + requested unit only: " + JSON.stringify(compressedCoreDelivery));
    }
    const freshTermIsolation = await directPage.evaluate(() => ({ term1: typeof window.TERM1_DATA, term2: typeof window.TERM2_DATA }));
    if (freshTermIsolation.term1 !== 'undefined' || freshTermIsolation.term2 !== 'undefined') throw new Error('A direct Term 03 route downloaded unrelated Term 01/02 data: ' + JSON.stringify(freshTermIsolation));
    await waitFor(directPage, '!document.documentElement.classList.contains("route-boot") && document.querySelector(".term-welcome")', 'fresh Term 03 lesson renders before cross-term enrichment');
    const directPageSemanticState = await directPage.evaluate(() => ({
      ready: window.TERM03_UNIT_SEMANTICS_READY === true,
      globalReady: window.TERM03_SEMANTICS_READY === true,
      pending: window.TERM03_SEMANTICS_PENDING === true,
      loadedUnits: window.TERM03_LOADED_UNITS || [],
      missingLoadedRows: window.TERM3_DATA.filter(row => window.TERM03_UNIT_MANIFEST.plannedSemanticRecords.includes(row.fa) &&
        (!window.PERSIAN_SEMANTICS[row.fa] || !window.PERSIAN_SEMANTICS[row.fa].faMeaning ||
         !window.PERSIAN_SEMANTICS[row.fa].enMeaning || !window.PERSIAN_SEMANTICS[row.fa].arMeaning)).map(row => row.fa),
      semanticScripts: performance.getEntriesByType("resource").map(entry => new URL(entry.name).pathname)
        .filter(name => ["semantic-meanings.js","term01-semantic-additions.js","term02-additional-semantics-01.js","term02-additional-semantics-02.js"].some(file => name.endsWith("/" + file)))
    }));
    if (!directPageSemanticState.ready || directPageSemanticState.globalReady || !directPageSemanticState.pending ||
        directPageSemanticState.loadedUnits.join(",") !== "1" || directPageSemanticState.missingLoadedRows.length ||
        directPageSemanticState.semanticScripts.length) {
      throw new Error("The direct Term 03 route should carry only its unit's complete semantics without loading global dictionaries: " + JSON.stringify(directPageSemanticState));
    }
    console.log("PASS: Term 03 chapter data and all its trilingual meanings load together without unrelated semantic bundles");
    const isolatedAfterEnrichment = await directPage.evaluate(() => ({
      term1: typeof window.TERM1_DATA,
      term2: typeof window.TERM2_DATA,
      allTermsReady: window.ALL_TERM_CORE_DATA_READY === true
    }));
    if (isolatedAfterEnrichment.term1 !== 'undefined' || isolatedAfterEnrichment.term2 !== 'undefined' || isolatedAfterEnrichment.allTermsReady) {
      throw new Error('A Term 03 chapter route eagerly loaded unrelated term payloads: ' + JSON.stringify(isolatedAfterEnrichment));
    }
    let freshDedupAudit = await directPage.evaluate(() => window.TERM03_DEDUP_AUDIT);
    const missingLoadedSemantics = await directPage.evaluate(() => window.TERM3_DATA.filter(row =>
      window.TERM03_UNIT_MANIFEST.plannedSemanticRecords.includes(row.fa) &&
      (!window.PERSIAN_SEMANTICS[row.fa] || !window.PERSIAN_SEMANTICS[row.fa].faMeaning ||
       !window.PERSIAN_SEMANTICS[row.fa].enMeaning || !window.PERSIAN_SEMANTICS[row.fa].arMeaning)).map(row => row.fa));
    if (!freshDedupAudit || missingLoadedSemantics.length || freshDedupAudit.missing.length ||
        freshDedupAudit.duplicateIds.length || freshDedupAudit.duplicateHeadwordPos.length || freshDedupAudit.sourceLoss.length) {
      throw new Error('Fresh Term 03 unit is missing reviewed data or meanings: ' + JSON.stringify({audit:freshDedupAudit,missingLoadedSemantics}));
    }
    const chapterSelectorVisible = await directPage.locator("#ch").isVisible();
    if (!chapterSelectorVisible) throw new Error("A unit-scoped Term 03 home route must expose the chapter selector so learners can reach the other units.");
    await directPage.evaluate(() => {
      const select = document.getElementById("ch");
      select.value = "2";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await waitFor(directPage, 'window.TERM03_LOADED_UNITS && window.TERM03_LOADED_UNITS.includes(2) && window.TERM3_DATA.some(row => Number(row.unit) === 2)', 'changing chapter loads the next Term 03 unit on demand');
    const chapterOptions = await directPage.locator("#ch option").count();
    if (chapterOptions !== 21) throw new Error("Term 03 chapter selector should list all 20 units plus All chapters: " + chapterOptions);
    await directPage.evaluate(() => {
      const select = document.getElementById("ch");
      select.value = "1";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await waitFor(directPage, 'window.TERM03_CURRENT_UNIT === 1', 'switching back reuses the already loaded Term 03 unit');
    await directPage.reload({ waitUntil: 'domcontentloaded', timeout: 120000 });
    await waitFor(directPage, 'window.TERM03_DEDUP_APPLIED === true && !document.documentElement.classList.contains("route-boot") && document.querySelector(".term-welcome")', 'fresh Term 03 route survives a hard refresh');
    await waitFor(directPage, 'window.TERM03_UNIT_SEMANTICS_READY === true', 'fresh Term 03 refresh restores the selected unit semantic layer');
    freshDedupAudit = await directPage.evaluate(() => window.TERM03_DEDUP_AUDIT);
    if (freshDedupAudit.missingSemantics.length > 169) throw new Error('Term 03 unit audit contains more missing semantic records than the complete planned set: ' + JSON.stringify(freshDedupAudit.missingSemantics));
    await directPage.close();

    // Simulate a browser without DecompressionStream and verify the original
    // ordered JavaScript sources remain a complete compatibility fallback.
    const fallbackPage = await context.newPage();
    fallbackPage.on('pageerror', error => pageErrors.push(String(error)));
    await fallbackPage.addInitScript(() => {
      Object.defineProperty(window, 'DecompressionStream', { configurable: true, value: undefined });
    });
    await fallbackPage.goto(routeUrl('#/term/3/fa/chapter/1', { 'route-test': 'legacy-fallback' }), { waitUntil: 'domcontentloaded', timeout: 120000 });
    await waitFor(fallbackPage, 'window.TERM03_DEDUP_APPLIED === true && Array.isArray(window.TERM3_DATA) && window.TERM3_DATA.length > 1800', 'older-browser Term 03 source fallback loads the complete vocabulary');
    const fallbackDelivery = await fallbackPage.evaluate(() => {
      const names = performance.getEntriesByType('resource').map(entry => new URL(entry.name).pathname);
      const coreScripts = [
        'term03-matn-verbs.js','term03-source-audit.js','term03-core-semantics.js','term03-page1-additions.js',
        'term03-fa3-reviewed-additions.js','term03-fa3-reading-additions.js','term03-fa3-reading-additions-02.js',
        'term03-fa3-reading-additions-03.js','term03-fa3-reading-additions-04.js','term03-fa3-reading-additions-05.js',
        'term03-fa3-reading-additions-06.js','term03-kh3-n3-additions-01.js','term03-chapter-mapping.js','term03-dedup.js'
      ];
      return {
        data: names.some(name => name.endsWith('/term03-data.js')),
        additions: names.some(name => name.endsWith('/term03-lexicon-additions.js')),
        coreScripts: coreScripts.filter(file => !names.some(name => name.endsWith('/' + file))),
        compressedFinal: names.some(name => name.endsWith('/term03-final-data.json.gz')),
        compressedCore: names.some(name => name.endsWith('/term03-core-data.json.gz'))
      };
    });
    if (!fallbackDelivery.data || !fallbackDelivery.additions || fallbackDelivery.coreScripts.length ||
        fallbackDelivery.compressedFinal || fallbackDelivery.compressedCore) {
      throw new Error('Browsers without DecompressionStream must load the complete ordered legacy Term 03 core pipeline: ' + JSON.stringify(fallbackDelivery));
    }
    await fallbackPage.close();
    console.log('PASS: fresh Term 03 deep link and hard refresh retain complete trilingual dedup semantics');
    console.log('PASS: older browsers fall back to the original Term 03 data and lexicon scripts');

    await page.goto(target + '#/term/1/fa', { waitUntil: 'load', timeout: 120000 });
    await waitFor(page, 'window.getLoadedTermNumbers().includes(1) && Array.isArray(window.TERM1_DATA) && window.TERM1_DATA.length > 0', 'Term 01 active core data loads');
    const term01LoaderDiagnostic = await page.evaluate(() => ({
      ensureTermSemantics: typeof window.ensureTermSemantics,
      readyFlag: window.TERM01_SEMANTICS_READY,
      routeMarks: performance.getEntriesByName('vocab-term01-route-ready').map(mark => mark.startTime),
      semanticsMarks: performance.getEntriesByName('vocab-term01-semantics-ready').map(mark => mark.startTime),
      activeTitle: document.getElementById('activeTermTitle')?.textContent || null,
      activeTab: document.querySelector('#termTabs .on')?.dataset.t || null,
      requestIdleCallback: typeof window.requestIdleCallback,
      termLoader: [...document.scripts].find(script => script.src.includes('term-loader.js'))?.src || null,
      termPortal: [...document.scripts].find(script => script.src.includes('term-portal.js'))?.src || null
    }));
    console.log('Term 01 semantic loader diagnostic: ' + JSON.stringify(term01LoaderDiagnostic));
    await waitFor(page, 'window.TERM01_SEMANTICS_READY === true', 'Term 01 semantic enrichment completes after the first render', 30000);
    const term01Timing = await page.evaluate(() => ({
      route: performance.getEntriesByName('vocab-term01-route-ready')[0]?.startTime ?? null,
      semantics: performance.getEntriesByName('vocab-term01-semantics-ready')[0]?.startTime ?? null
    }));
    if (term01Timing.route == null || term01Timing.semantics == null || term01Timing.route >= term01Timing.semantics) {
      throw new Error('Term 01 meanings must enrich after the first route render: ' + JSON.stringify(term01Timing));
    }
    console.log('PASS: Term 01 renders core content before deferred semantic enrichment');
    const firstTermIsolation = await page.evaluate(() => ({
      term2: typeof window.TERM2_DATA,
      term3: typeof window.TERM3_DATA,
      allTermsReady: window.ALL_TERM_CORE_DATA_READY === true
    }));
    if (firstTermIsolation.term2 !== 'undefined' || firstTermIsolation.term3 !== 'undefined' || firstTermIsolation.allTermsReady) {
      throw new Error('Opening Term 01 should not preload Term 02/03: ' + JSON.stringify(firstTermIsolation));
    }
    console.log('PASS: Term 01 route loads only its active term');

    await page.goto(target + '#/term/2/fa', { waitUntil: 'load', timeout: 120000 });
    await waitFor(page, 'window.getLoadedTermNumbers().includes(2) && Array.isArray(window.TERM2_DATA) && window.TERM2_DATA.length > 0', 'Term 02 active core data loads');
    const term02LoaderDiagnostic = await page.evaluate(() => ({
      ensureTermSemantics: typeof window.ensureTermSemantics,
      readyFlag: window.TERM02_SEMANTICS_READY,
      routeMarks: performance.getEntriesByName('vocab-term02-route-ready').map(mark => mark.startTime),
      semanticsMarks: performance.getEntriesByName('vocab-term02-semantics-ready').map(mark => mark.startTime),
      activeTitle: document.getElementById('activeTermTitle')?.textContent || null,
      activeTab: document.querySelector('#termTabs .on')?.dataset.t || null
    }));
    console.log('Term 02 semantic loader diagnostic: ' + JSON.stringify(term02LoaderDiagnostic));
    await waitFor(page, 'window.TERM02_SEMANTICS_READY === true', 'Term 02 semantic enrichment completes after the first render', 30000);
    const term02Timing = await page.evaluate(() => ({
      route: performance.getEntriesByName('vocab-term02-route-ready')[0]?.startTime ?? null,
      semantics: performance.getEntriesByName('vocab-term02-semantics-ready')[0]?.startTime ?? null
    }));
    if (term02Timing.route == null || term02Timing.semantics == null || term02Timing.route >= term02Timing.semantics) {
      throw new Error('Term 02 meanings must enrich after the first route render: ' + JSON.stringify(term02Timing));
    }
    console.log('PASS: Term 02 renders core content before deferred semantic enrichment');
    // The portal manifest includes shared Newestan additions and Term 03.
    // Request the explicit all-library workflow before comparing full totals.
    await page.evaluate(() => window.ensureAllTermsLoaded());
    await waitFor(page, 'window.ALL_TERM_CORE_DATA_READY === true && window.TERM01_SEMANTICS_READY === true && window.TERM02_SEMANTICS_READY === true && window.TERM03_SEMANTICS_READY === true', 'explicit all-term workflow loads the complete cross-term library');
    const allTermCounts = await page.evaluate(() => window.__getRuntimeVocabCounts());
    if (allTermCounts[1] !== initial.portalSummary[1] || allTermCounts[2] !== initial.portalSummary[2]) {
      throw new Error('Deferred Term 01/02 data does not reconcile to the portal manifest: ' + JSON.stringify(allTermCounts));
    }
    console.log('PASS: Term 01/02 data reconciles after both terms are opened');

    await page.goto(routeUrl('#/term/3/fa/chapter/1', { 'route-test': 'deep-link' }), { waitUntil: 'domcontentloaded', timeout: 120000 });
    const directRouteState = await page.evaluate(() => ({
      boot: document.documentElement.classList.contains('route-boot'),
      requestedRoute: location.hash === '#/term/3/fa/chapter/1',
      contentReady: !!document.querySelector('.term-welcome')
    }));
    if (!directRouteState.boot && !(directRouteState.requestedRoute && directRouteState.contentReady)) {
      throw new Error('A direct deep link exposed the static portal before the requested route was ready: ' + JSON.stringify(directRouteState));
    }
    await waitFor(page, 'window.TERM03_DEDUP_APPLIED === true && Array.isArray(window.TERM3_DATA) && window.TERM3_DATA.length > 0 && window.TERM3_DATA.every(row => Number(row.unit) === 1) && window.TERM03_UNIT_SEMANTICS_READY === true', 'direct Term 03 deep link loads only the requested unit with its meanings');
    await waitFor(page, '!document.documentElement.classList.contains("route-boot") && location.hash === "#/term/3/fa/chapter/1" && document.querySelector(".term-welcome")', 'deep link reveals its requested page without a portal flash');
    await page.reload({ waitUntil: 'domcontentloaded', timeout: 120000 });
    const refreshRouteState = await page.evaluate(() => ({
      boot: document.documentElement.classList.contains('route-boot'),
      requestedRoute: location.hash === '#/term/3/fa/chapter/1',
      contentReady: !!document.querySelector('.term-welcome')
    }));
    if (!refreshRouteState.boot && !(refreshRouteState.requestedRoute && refreshRouteState.contentReady)) {
      throw new Error('Refreshing a deep link exposed the portal before the requested route was ready: ' + JSON.stringify(refreshRouteState));
    }
    await waitFor(page, 'window.TERM03_DEDUP_APPLIED === true && !document.documentElement.classList.contains("route-boot") && location.hash === "#/term/3/fa/chapter/1" && document.querySelector(".term-welcome")', 'hard refresh restores the exact Term 03 chapter route');
    await waitFor(page, 'window.TERM03_UNIT_SEMANTICS_READY === true && window.TERM03_SEMANTICS_READY !== true', 'Term 03 chapter meanings load with the selected unit only');
    const deepRouteSemanticState = await page.evaluate(() => ({
      loadedUnits: window.TERM03_LOADED_UNITS || [],
      plannedCount: window.TERM03_UNIT_MANIFEST.plannedSemanticRecords.length,
      missingCount: window.TERM03_DEDUP_AUDIT.missingSemantics.length,
      missingLoadedRows: window.TERM3_DATA.filter(row => window.TERM03_UNIT_MANIFEST.plannedSemanticRecords.includes(row.fa) &&
        (!window.PERSIAN_SEMANTICS[row.fa] || !window.PERSIAN_SEMANTICS[row.fa].faMeaning ||
         !window.PERSIAN_SEMANTICS[row.fa].enMeaning || !window.PERSIAN_SEMANTICS[row.fa].arMeaning)).map(row => row.fa),
      pending: window.TERM03_SEMANTICS_PENDING,
      globalReady: window.TERM03_SEMANTICS_READY
    }));
    if (deepRouteSemanticState.loadedUnits.join(',') !== '1' || !deepRouteSemanticState.pending || deepRouteSemanticState.globalReady ||
        deepRouteSemanticState.missingCount <= 0 || deepRouteSemanticState.missingCount >= deepRouteSemanticState.plannedCount ||
        deepRouteSemanticState.missingLoadedRows.length) {
      throw new Error('Term 03 direct chapter must include all of its own meanings while leaving other units unloaded: ' + JSON.stringify(deepRouteSemanticState));
    }
    const semanticBatchRequests = await page.evaluate(() => performance.getEntriesByType('resource').filter(entry => /term03-additional-semantics-(?:bundle|\\d+)\\.js(?:\\?|$)/.test(entry.name)).map(entry => entry.name));
    if (semanticBatchRequests.length !== 0) {
      throw new Error('A chapter route must not fetch the global Term 03 semantic bundle; got ' + semanticBatchRequests.length + ' requests');
    }
    console.log('PASS: direct Term 03 chapter includes its trilingual meanings without downloading other units');
    const dedupAudit = await page.evaluate(() => window.TERM03_DEDUP_AUDIT);
    if (!dedupAudit || dedupAudit.expectedAfter !== dedupAudit.after || dedupAudit.after !== dedupAudit.actualBefore - dedupAudit.approvedMerges - dedupAudit.decisionMerges || dedupAudit.missing.length || dedupAudit.duplicateIds.length || dedupAudit.duplicateHeadwordPos.length || dedupAudit.sourceLoss.length) {
      throw new Error('Term 03 unit deduplication audit is inconsistent: ' + JSON.stringify(dedupAudit));
    }
    if (dedupAuditErrors.length) throw new Error('Term 03 deduplication emitted an audit error: ' + dedupAuditErrors.join(' | '));
    console.log('PASS: Term 03 dedup audit reconciles against the live pre-merge dataset (' + dedupAudit.actualBefore + ' → ' + dedupAudit.after + ')');
    if (dedupAudit.progressMigrated) throw new Error('A clean browser profile unexpectedly reported saved-progress migration.');
    await page.waitForSelector('.term-welcome', { timeout: 60000 });
    // A fresh Term 03 route intentionally keeps Terms 01/02 unloaded.
    // Load the complete library explicitly before comparing the full manifest.
    await page.evaluate(() => window.ensureAllTermsLoaded());
    await waitFor(page, 'window.ALL_TERM_CORE_DATA_READY === true && window.TERM03_SEMANTICS_READY === true', 'explicit all-term workflow restores the complete library after a fresh Term 03 route');
    const runtimeCounts = await page.evaluate(() => window.__getRuntimeVocabCounts());
    console.log('Runtime portal vocabulary counts (custom entries excluded): ' + JSON.stringify(runtimeCounts));
    for (const term of [1, 2, 3]) {
      if (runtimeCounts[term] !== initial.portalSummary[term]) {
        throw new Error('Portal count mismatch for Term ' + term + ': summary=' + initial.portalSummary[term] + ', runtime=' + runtimeCounts[term]);
      }
    }
    console.log('PASS: portal summary counts match the loaded runtime books');

    const features = [
      ['1', 'newestan', 'lesson', '1', 'renderNewestanTerm1'],
      ['2', 'khulasa', 'lesson', '1', 'TERM2_KHULASA'],
      ['2', 'sukhanrani', 'lesson', '1', 'TERM2_SPEECHES'],
      ['2', 'newestan', 'lesson', '1', 'NEWESTAN_WRITING_LIBRARY'],
      ['3', 'khulasa', 'lesson', '1', 'TERM3_KHULASA'],
      ['3', 'sukhanrani', 'lesson', '1', 'TERM3_SPEECHES'],
      ['3', 'newestan', 'lesson', '1', 'renderNewestanTerm3'],
    ];
    for (const [term, route, kind, lesson, globalName] of features) {
      await page.goto(target + '#/term/' + term + '/' + route + '/' + kind + '/' + lesson, { waitUntil: 'load', timeout: 120000 });
      await waitFor(page, 'typeof window[' + JSON.stringify(globalName) + '] !== "undefined"', 'Term ' + term + ' ' + route + ' feature loads on demand');
    }

    await page.goto(target + '#/term/1/newestan/lesson/1', { waitUntil: 'load', timeout: 120000 });
    if (!await page.locator('#termTabs [data-t="essays"]').isVisible()) throw new Error('Term 01 Newestan tab is not visible.');
    await waitFor(page, 'document.querySelectorAll(".newestan-rubric-score").length === 4', 'Term 01 Newestan source rubric is visible');
    await page.locator('.newestan-rubric-score').first().selectOption('4');
    let rubricState = await page.evaluate(() => JSON.parse(localStorage.getItem('newestan-writing-rubric-scores-v1') || '{}'));
    if (rubricState['t1-1']?.content !== 4) throw new Error('Term 01 rubric self-score was not saved: ' + JSON.stringify(rubricState));
    await page.reload({ waitUntil: 'load' });
    await waitFor(page, 'document.querySelector(".newestan-rubric-score")?.value === "4"', 'Term 01 rubric score persists after refresh');
    await waitFor(page, 'document.querySelector(".newestan-worksheet") && document.querySelector("#newestan-ws-1-1-family")', 'Term 01 guided worksheet renders');
    await page.locator("#newestan-ws-1-1-family").fill("مادر و پدر");
    await page.reload({ waitUntil: 'load' });
    await waitFor(page, 'document.querySelector("#newestan-ws-1-1-family")?.value === "مادر و پدر"', 'Term 01 worksheet notes persist after refresh');

    await page.goto(target + '#/term/2/newestan/lesson/2', { waitUntil: 'load', timeout: 120000 });
    await waitFor(page, 'typeof window.renderNewestanTerm1 === "function" && document.querySelector(".newestan-workshop")', 'Term 02 Newestan workshop opens');
    await waitFor(page, 'document.querySelector(".newestan-worksheet") && document.querySelector("#newestan-ws-2-2-person")', 'Term 02 guided worksheet renders');
    await page.locator("#newestan-ws-2-2-person").fill("یک ورزشکار ایرانی");
    await page.reload({ waitUntil: 'load' });
    await waitFor(page, 'document.querySelector("#newestan-ws-2-2-person")?.value === "یک ورزشکار ایرانی"', 'Term 02 worksheet notes persist after refresh');
    const worksheetState = await page.evaluate(() => JSON.parse(localStorage.getItem("newestan-writing-worksheets-v1") || "{}"));
    if (worksheetState["t1-1"]?.family !== "مادر و پدر" || worksheetState["t2-2"]?.person !== "یک ورزشکار ایرانی") throw new Error("Term 01 and Term 02 worksheet notes are not isolated by term/chapter.");
    if (await page.locator('.newestan-rubric').count()) throw new Error('A 20-point rubric was invented for Term 02 despite no such rubric in the reviewed OCR pages.');

    await page.goto(target + '#/term/3/newestan/lesson/2', { waitUntil: 'load', timeout: 120000 });
    await waitFor(page, 'window.__vocabRouteLesson === 2 && document.querySelector("#newestanLesson")?.value === "2"', 'Term 03 URL lesson overrides the previous term lesson selector');
    await waitFor(page, 'document.querySelectorAll(".newestan-rubric-score").length === 4', 'Term 03 source rubric is visible');
    await page.locator('.newestan-rubric-score').first().selectOption('5');
    const term3RubricTarget = await page.locator('.newestan-rubric').evaluate(root => ({
      key: 't' + root.dataset.rubricTerm + '-' + root.dataset.rubricLesson,
      criterion: root.querySelector('.newestan-rubric-score')?.dataset.rubricKey
    }));
    rubricState = await page.evaluate(() => JSON.parse(localStorage.getItem('newestan-writing-rubric-scores-v1') || '{}'));
    if (rubricState[term3RubricTarget.key]?.[term3RubricTarget.criterion] !== 5) {
      throw new Error('Term 03 rubric self-score was not saved for the rendered lesson/criterion: ' + JSON.stringify({target: term3RubricTarget, state: rubricState}));
    }
    console.log('PASS: Term 01/03 rubric self-assessment persists; Term 02 correctly has no invented rubric');

    // Selecting a different Newestan lesson must survive its own re-render and
    // update the deep link. Exercise every term because Terms 01/02 share a renderer.
    for (const term of [1, 2, 3]) {
      await page.goto(target + '#/term/' + term + '/newestan/lesson/1', { waitUntil: 'load', timeout: 120000 });
      await waitFor(page, 'document.querySelector("#newestanLesson")?.options.length > 1', 'Term ' + term + ' Newestan lesson choices are available');
      const lessonValue = await page.locator('#newestanLesson').evaluate(select => select.options[select.options.length - 1].value);
      if (lessonValue === '1') throw new Error('Term ' + term + ' Newestan test did not find a lesson beyond the first.');
      await page.locator('#newestanLesson').selectOption(lessonValue);
      await waitFor(page,
        'document.querySelector("#newestanLesson")?.value === ' + JSON.stringify(lessonValue) +
        ' && window.__vocabRouteLesson === Number(' + JSON.stringify(lessonValue) + ')' +
        ' && location.hash.endsWith("/lesson/" + ' + JSON.stringify(lessonValue) + ')',
        'Term ' + term + ' Newestan selector retains the chosen lesson and updates its URL');
    }
    console.log('PASS: Newestan lesson selection is stable across all three terms and deep links');

    // The requested Sukhanrani reading order is structure first, Qur’anic section second.
    for (const term of [2, 3]) {
      await page.goto(target + '#/term/' + term + '/sukhanrani/lesson/1', { waitUntil: 'load', timeout: 120000 });
      await waitFor(page, 'document.querySelector(".speech-timing-panel") && document.querySelector(".speech-verse-panel")', 'Term ' + term + ' Sukhanrani sections render');
      const order = await page.evaluate(() => {
        const structure = document.querySelector('.speech-timing-panel');
        const quran = document.querySelector('.speech-verse-panel');
        return !!(structure.compareDocumentPosition(quran) & Node.DOCUMENT_POSITION_FOLLOWING);
      });
      if (!order) throw new Error('Term ' + term + ' Sukhanrani Qur’anic section does not follow the speech structure section.');
    }
    // Verify the newly deployed Term 03 Newestan chapter guide and its formative feedback.
    await page.goto(target + '#/term/3/newestan/lesson/1', { waitUntil: 'load', timeout: 120000 });
    await waitFor(page, 'document.querySelector(".newestan-chapter-guide")?.dataset.guideLesson === "1"', 'Term 03 chapter learning guide opens');
    const firstGuide = await page.evaluate(() => window.TERM03_NEWESTAN_CHAPTER_GUIDE?.[1]);
    if (!firstGuide || firstGuide.outcomes.length < 3 || !firstGuide.activity) {
      throw new Error('Term 03 chapter guide is missing its learning outcomes or follow-up activity.');
    }
    const wrongChoice = firstGuide.answer === 0 ? 1 : 0;
    await page.locator('.newestan-guide-options input[value="' + wrongChoice + '"]').check();
    await page.locator('.newestan-guide-check').click();
    await waitFor(page, 'document.querySelector(".newestan-guide-feedback")?.classList.contains("is-review")', 'Chapter guide gives corrective feedback');
    for (let lesson = 1; lesson <= 10; lesson++) {
      if (lesson > 1) {
        await page.locator('#newestanLesson').selectOption(String(lesson));
      }
      await waitFor(page,
        'document.querySelector(".newestan-chapter-guide")?.dataset.guideLesson === "' + lesson + '"',
        'Term 03 chapter guide ' + lesson + ' renders');
      const answer = await page.evaluate(no => window.TERM03_NEWESTAN_CHAPTER_GUIDE?.[no]?.answer, lesson);
      if (!Number.isInteger(answer)) throw new Error('Missing formative answer for Term 03 chapter ' + lesson);
      await page.locator('.newestan-guide-options input[value="' + answer + '"]').check();
      await page.locator('.newestan-guide-check').click();
      await waitFor(page,
        'document.querySelector(".newestan-guide-feedback")?.classList.contains("is-correct")',
        'Term 03 chapter ' + lesson + ' formative answer is checked');
      if ([2, 7].includes(lesson)) {
        if (!(await page.locator('.newestan-guide-caution').count())) {
          throw new Error('OCR uncertainty note missing from Term 03 chapter ' + lesson);
        }
      }
    }
    // Every chapter must have a real worksheet, and learner notes must survive refresh.
    const worksheetCounts = await page.evaluate(() => Object.fromEntries(
      Object.entries(window.TERM03_NEWESTAN_WORKSHEETS || {}).map(([lesson, worksheet]) => [lesson, worksheet.fields.length])
    ));
    for (let lesson = 1; lesson <= 10; lesson++) {
      if ((worksheetCounts[lesson] || 0) < 3 || !(await page.locator('.newestan-guide-worksheet').count())) {
        throw new Error('Term 03 chapter ' + lesson + ' is missing its guided worksheet fields.');
      }
      if (lesson < 10) await page.locator('#newestanLesson').selectOption(String(lesson + 1));
      if (lesson < 10) await waitFor(page,
        'document.querySelector(".newestan-chapter-guide")?.dataset.guideLesson === "' + (lesson + 1) + '"',
        'Term 03 worksheet ' + (lesson + 1) + ' opens');
    }
    await page.locator('textarea[data-guide-field="topic"]').fill('A focused research topic for Persian learning');
    await waitFor(page,
      'document.querySelector(".newestan-guide-worksheet-status")?.textContent.includes("ذخیره")',
      'Research worksheet notes are saved locally');
    await page.reload({ waitUntil: 'load' });
    await waitFor(page, 'document.querySelector(".newestan-chapter-guide")?.dataset.guideLesson === "10"', 'Research worksheet restores after refresh');
    const savedResearchTopic = await page.locator('textarea[data-guide-field="topic"]').inputValue();
    if (savedResearchTopic !== 'A focused research topic for Persian learning') {
      throw new Error('Term 03 research worksheet notes did not persist after refresh.');
    }
    console.log('PASS: All ten chapter worksheets render and research notes persist after refresh');

    console.log('PASS: Term 03 Newestan learning outcomes, examples, activities and answer feedback work for all ten chapters');

    console.log('PASS: Terms 02 and 03 show speech structure before the Qur’anic section');

    const installSearchFixtures = async () => page.evaluate(async () => {
      await window.ensureAllTermsLoaded();
      const shared = {
        unit: 98,
        source: 'TEST-SEARCH-ONLY',
        fa: 'عبارت آزمایشی ویژه',
        tr: 'azmāyesh-vizhe',
        en: 'cross-term-search-fixture',
        pos: 'test fixture',
        ex: ['نمونهٔ فارسی', 'persian-example-fixture', 'english-example-fixture'],
        acceptedForms: ['accepted-form-fixture'],
        aliases: ['alias-fixture'],
        variants: ['variant-fixture'],
        synonyms: ['synonym-fixture'],
        extraExamples: [{fa:'نمونهٔ اضافی', transliteration:'extra-transliteration-fixture', en:'extra-example-fixture'}],
        extraNotes: ['extra-note-fixture'],
        note: 'note-field-fixture',
        ms: 'masdar-form-fixture',
        amr: 'imperative-form-fixture',
        m: ['masdar-persian-fixture', 'masdar-transliteration-fixture', 'masdar-example-fixture'],
        a: ['imperative-persian-fixture', 'imperative-transliteration-fixture', 'imperative-example-fixture'],
        sem: {faMeaning:'persian-semantic-fixture', enMeaning:'english-semantic-fixture', arMeaning:'arabic-semantic-fixture'}
      };
      window.TERM1_DATA.push({...shared});
      window.TERM2_DATA.push({...shared, unit: 98, fa: 'واژهٔ آزمایش دوم', tr: 'azmāyesh dovom'});
      window.TERM3_DATA.push({...shared, unit: 98, fa: 'واژهٔ آزمایش سوم', tr: 'azmāyesh sevom'});
      // The adapter intentionally derives meanings from the central semantic
      // registry rather than trusting row-local sem fields.
      window.PERSIAN_SEMANTICS = {
        ...(window.PERSIAN_SEMANTICS || {}),
        'عبارت آزمایشی ویژه': {
          faMeaning: 'persian-semantic-fixture',
          enMeaning: 'english-semantic-fixture',
          arMeaning: 'arabic-semantic-fixture'
        }
      };
      // Term 02's runtime book is a BOOK2 + TERM2_DATA concatenation, so
      // refresh the canonical books after injecting isolated browser fixtures.
      window.__refreshVocabBooks();
    });
    await page.goto(target, { waitUntil: 'load', timeout: 120000 });
    await installSearchFixtures();
    await page.evaluate(() => localStorage.removeItem('vocab_expander_global_search_index_v1'));
    await page.waitForSelector('#globalSearchInput', { state: 'visible', timeout: 60000 });
    await page.locator('#globalSearchInput').fill('کتاب');
    await waitFor(page, 'document.querySelectorAll(".global-search-result").length > 0', 'global search loads Term 03 and returns results');
    const searchIndexFirst = await page.evaluate(() => window.__getGlobalSearchDiagnostics?.());
    if (!searchIndexFirst || searchIndexFirst.built !== 1 || searchIndexFirst.restored !== 0 || searchIndexFirst.size < 3000 || !searchIndexFirst.persisted || !searchIndexFirst.storageBytes) throw new Error('Global search did not build and persist a complete versioned index: ' + JSON.stringify(searchIndexFirst));
    await page.locator('#globalSearchInput').fill('return');
    await waitFor(page, 'window.__getGlobalSearchDiagnostics?.().built === 1', 'global search reuses its in-memory index for later queries');
    const searchIndexSecond = await page.evaluate(() => window.__getGlobalSearchDiagnostics());
    if (searchIndexSecond.built !== 1 || searchIndexSecond.restored !== 0 || searchIndexSecond.size !== searchIndexFirst.size) throw new Error('Global search rebuilt its index on a subsequent query: ' + JSON.stringify({first:searchIndexFirst,second:searchIndexSecond}));
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('#globalSearchInput', { state: 'visible', timeout: 60000 });
    await installSearchFixtures();
    await page.locator('#globalSearchInput').fill('کتاب');
    await waitFor(page, 'document.querySelectorAll(".global-search-result").length > 0', 'global search restores its persisted index after refresh');
    const searchIndexRestored = await page.evaluate(() => window.__getGlobalSearchDiagnostics());
    if (searchIndexRestored.built !== 0 || searchIndexRestored.restored !== 1 || !searchIndexRestored.persisted || searchIndexRestored.size !== searchIndexFirst.size) throw new Error('Global search did not restore the versioned index after refresh: ' + JSON.stringify(searchIndexRestored));
    await page.evaluate(() => { const key='vocab_expander_global_search_index_v1'; const payload=JSON.parse(localStorage.getItem(key)||'{}'); payload.version='deliberately-stale'; localStorage.setItem(key,JSON.stringify(payload)); });
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('#globalSearchInput', { state: 'visible', timeout: 60000 });
    await installSearchFixtures();
    await page.locator('#globalSearchInput').fill('کتاب');
    await waitFor(page, 'document.querySelectorAll(".global-search-result").length > 0', 'global search rebuilds after a version mismatch');
    const searchIndexInvalidated = await page.evaluate(() => window.__getGlobalSearchDiagnostics());
    if (searchIndexInvalidated.built !== 1 || searchIndexInvalidated.restored !== 0 || !searchIndexInvalidated.persisted) throw new Error('Global search failed to invalidate a stale version: ' + JSON.stringify(searchIndexInvalidated));
    console.log('PASS: global search builds once, persists across refresh, and invalidates stale versions');

    const assertFixtureSearch = async (query, expectedLabel, label) => {
      await page.locator('#globalSearchInput').fill(query);
      await page.waitForFunction(({query, expectedLabel}) => {
        const input = document.querySelector('#globalSearchInput');
        const meta = document.querySelector('#globalSearchMeta');
        const results = [...document.querySelectorAll('.global-search-result')];
        return input?.value === query && meta && !meta.textContent.includes('Loading') &&
          results.some(node => node.textContent.includes(expectedLabel));
      }, {query, expectedLabel}, {timeout:120000});
      const match = await page.locator('.global-search-result').filter({hasText: expectedLabel}).count();
      if (!match) throw new Error('Global search did not find ' + label + ' for query "' + query + '".');
      console.log('PASS: ' + label);
    };
    for (const label of ['عبارت آزمایشی ویژه', 'واژهٔ آزمایش دوم', 'واژهٔ آزمایش سوم']) {
      await assertFixtureSearch('cross-term-search-fixture', label, 'cross-term search finds ' + label);
    }
    const fieldChecks = [
      ['accepted-form-fixture','عبارت آزمایشی ویژه','accepted spelling'],
      ['alias-fixture','عبارت آزمایشی ویژه','alias'],
      ['variant-fixture','عبارت آزمایشی ویژه','spelling variant'],
      ['synonym-fixture','عبارت آزمایشی ویژه','synonym'],
      ['persian-example-fixture','عبارت آزمایشی ویژه','Persian example'],
      ['extra-transliteration-fixture','عبارت آزمایشی ویژه','additional example transliteration'],
      ['english-example-fixture','عبارت آزمایشی ویژه','English example'],
      ['extra-example-fixture','عبارت آزمایشی ویژه','additional example'],
      ['extra-note-fixture','عبارت آزمایشی ویژه','additional note'],
      ['note-field-fixture','عبارت آزمایشی ویژه','note'],
      ['masdar-form-fixture','عبارت آزمایشی ویژه','masdar form'],
      ['imperative-form-fixture','عبارت آزمایشی ویژه','imperative form'],
      ['masdar-example-fixture','عبارت آزمایشی ویژه','masdar example'],
      ['imperative-example-fixture','عبارت آزمایشی ویژه','imperative example'],
      ['arabic-semantic-fixture','عبارت آزمایشی ویژه','Arabic semantic meaning'],
      ['persian-semantic-fixture','عبارت آزمایشی ویژه','Persian semantic meaning'],
      ['english-semantic-fixture','عبارت آزمایشی ویژه','English semantic meaning'],
      ['azmāyesh-vizhe','عبارت آزمایشی ویژه','transliteration']
    ];
    for (const [query, label, description] of fieldChecks) {
      await assertFixtureSearch(query, label, 'global search indexes ' + description);
    }
    await assertFixtureSearch('عبارت آزمایشی ویژه','عبارت آزمایشی ویژه','global search indexes a multiword Persian phrase');
    console.log('PASS: global search covers phrases, cross-term records, aliases, variants, examples, notes, verb forms and trilingual semantic fields');

    await page.goto(target, { waitUntil: 'load', timeout: 120000 });
    await page.waitForSelector('[data-open-verbs]', { state: 'visible', timeout: 60000 });
    await page.click('[data-open-verbs]');
    await page.waitForSelector('#verbSearch', { state: 'visible', timeout: 120000 });
    console.log('PASS: Verb Treasury loads all-term data on demand');

    // Reset to a clean portal context: Verb Treasury intentionally loaded all
    // semantic dictionaries, which must not contaminate the school cold-start test.
    await page.goto(target, { waitUntil: 'load', timeout: 120000 });
    await page.waitForSelector('#globalSearchInput', { state: 'visible', timeout: 60000 });

    const learningDiagnostics = [];
    page.on('pageerror', error => learningDiagnostics.push('pageerror: ' + String(error)));
    page.on('console', message => { if (message.type() === 'error') learningDiagnostics.push('console: ' + message.text()); });
    await page.goto(target + '#/learning', { waitUntil: 'load', timeout: 120000 });
    try {
      await page.waitForSelector('.learning-school', { timeout: 30000 });
    const registeredModes = await page.evaluate(() => window.VocabLearningSchoolModeIds || []);
    if (registeredModes.join(',') !== 'imla,imla-school,skip-gram,letter-sequence,meaning-recall,reverse-meaning') throw new Error('Learning School registry modes are incomplete: ' + registeredModes.join(','));
    } catch (error) {
      const state = await page.evaluate(() => ({
        hash: location.hash,
        learningSchool: typeof window.learningSchool,
        ensureLearningSchool: typeof window.ensureLearningSchool,
        modeRegistry: typeof window.VocabLearningModeRegistry,
        progressSummary: typeof window.VocabLearningProgressSummary,
        body: document.body.innerText.slice(-1200)
      }));
      throw new Error('Learning School did not mount: ' + JSON.stringify(state) + '; diagnostics: ' + learningDiagnostics.join(' | ') + '; ' + String(error));
    }
    await waitFor(page, 'typeof window.VocabImla?.validate === "function" && typeof window.VocabSkipGram?.validate === "function" && typeof window.VocabReviewScheduler?.evaluate === "function" && typeof window.VocabMeaningRecall?.validate === "function" && typeof window.VocabLearningModeRegistry?.create === "function" && typeof window.VocabLearningProgressSummary?.build === "function" && typeof window.VocabLearningConfidence?.evaluate === "function" && typeof window.VocabLearningExerciseRecommender?.recommend === "function" && typeof window.__getAllVocabRows === "function"', 'Learning School and independent Imla/Skip-gram modules load on demand');
    await page.waitForSelector('.learning-question #learningAnswer', { timeout: 30000 });
    const schoolFirstPaint = await page.evaluate(() => ({
      coreReady: performance.getEntriesByName('vocab-learning-school-core-ready')[0]?.startTime ?? null,
      firstExercise: performance.getEntriesByName('vocab-learning-school-first-exercise')[0]?.startTime ?? null,
      semanticFlags: [window.TERM01_SEMANTICS_READY, window.TERM02_SEMANTICS_READY, window.TERM03_SEMANTICS_READY],
      semanticRequests: performance.getEntriesByType('resource').filter(entry => /learning-school-meanings|semantic-meanings|term01-semantic|term02-(?:core|additional)-semantics|term03-additional-semantics/.test(entry.name)).map(entry => entry.name)
    }));
    if (schoolFirstPaint.coreReady == null || schoolFirstPaint.firstExercise == null || schoolFirstPaint.firstExercise < schoolFirstPaint.coreReady || schoolFirstPaint.semanticFlags.some(Boolean) || schoolFirstPaint.semanticRequests.length) {
      throw new Error('Learning School should render its first exercise before optional semantic bundles load: ' + JSON.stringify(schoolFirstPaint));
    }
    console.log('Learning School first-exercise timing: core ready ' + Math.round(schoolFirstPaint.coreReady) + ' ms; first exercise ' + Math.round(schoolFirstPaint.firstExercise) + ' ms; post-core queue/render ' + Math.max(0, Math.round(schoolFirstPaint.firstExercise - schoolFirstPaint.coreReady)) + ' ms');
    console.log('PASS: Learning School first exercise renders without loading optional semantic dictionaries');
    const manifestStatus = await page.evaluate(() => {
      const data = window.LEARNING_SCHOOL_DATA;
      return {
        valid: data.aliasIndex.valid && data.aliasIndex.ambiguous.length === 0,
        errors: data.aliasIndex.errors || [],
        count: data.stats.indexedItems,
        ambiguous: data.aliasIndex.ambiguous.length
      };
    });
    if (!manifestStatus.valid || manifestStatus.count < 3000 || manifestStatus.ambiguous !== 0) {
      throw new Error('Canonical source identity manifest is invalid or incomplete: ' + JSON.stringify(manifestStatus));
    }
    console.log('PASS: canonical manifest indexes all term records with no ambiguous legacy IDs (' + manifestStatus.count + ')');
    if (await page.locator('.learning-term-card').count() !== 3) throw new Error('Cross-term practice summary must show all three terms.');
    await page.locator('#learningTerm').selectOption('1');
    const imlaTarget = await page.evaluate(() => window.LEARNING_SCHOOL_DATA.rows.find(item => item.bk === 1 && window.VocabImla.eligible(item))?.fa);
    if (!imlaTarget) throw new Error('No eligible Term 01 Imla sample was found.');
    await page.locator('#learningAnswer').fill(imlaTarget);
    await page.locator('#learningCheck').click();
    await page.waitForSelector('.learning-feedback.correct', { timeout: 10000 });
    console.log('PASS: Imla accepts a source-backed Term 01 vocabulary answer');
    await page.locator('#learningVocabCard').click();
    await page.waitForSelector('#sharedVocabModal[aria-hidden="false"]', { timeout: 10000 });
    await page.locator('#sharedVocabFlip').click();
    await waitFor(page, 'document.querySelector("#sharedVocabCard .meaning-en")?.textContent.trim().length > 0', 'Learning School opens the shared trilingual vocabulary card');
    await page.keyboard.press('Escape');
    await page.locator('#sharedVocabModal').waitFor({ state: 'hidden', timeout: 10000 });
    // Curated site-wide links intentionally use the live term arrays. Load them
    // only for this separate global-linking regression, after school startup was measured.
    await page.evaluate(() => window.ensureAllTermsLoaded());
    const linkAudit = await page.evaluate(() => {
      const host = document.createElement('div');
      host.innerHTML = 'دانشجویان واژه‌ساختگی';
      document.body.append(host);
      const count = window.attachVocabularyLinks(host);
      const links = [...host.querySelectorAll('.kh-word')].map(button => ({
        text: button.textContent,
        row: window.__getAllVocabRows().find(item => String(item.id) === String(button.dataset.vocabId))
      }));
      return { count, links: links.map(item => ({ text: item.text, headword: item.row?.fa })), fakeLinked: links.some(item => item.text === 'واژه‌ساختگی') };
    });
    if (linkAudit.count !== 1 || linkAudit.links[0]?.text !== 'دانشجویان' || linkAudit.links[0]?.headword !== 'دانشجو' || linkAudit.fakeLinked) {
      throw new Error('Curated alias/exact-only vocabulary linking failed: ' + JSON.stringify(linkAudit));
    }
    console.log('PASS: reviewed inflection alias resolves to its base card; unrelated token remains unlinked');
    await page.locator('.kh-word').filter({ hasText: 'دانشجویان' }).click();
    await waitFor(page, 'document.querySelector("#sharedVocabCard .fa")?.textContent.includes("دانشجو")', 'Curated inflection opens its base headword card');
    await page.locator('#sharedVocabFlip').click();
    await waitFor(page, 'document.querySelector("#sharedVocabCard .meaning-en")?.textContent.trim().length > 0', 'Curated alias reveals the base card English meaning');
    await page.keyboard.press('Escape');
    await page.locator('#sharedVocabModal').waitFor({ state: 'hidden', timeout: 10000 });
    if (await page.locator("#sharedVocabModal").getAttribute("aria-hidden") !== "true") throw new Error("Escape must close the shared vocabulary card and set aria-hidden=true.");

    await page.locator('[data-mode="skip-gram"]').click();
    const skipTarget = await page.evaluate(() => window.LEARNING_SCHOOL_DATA.rows.find(item => item.bk === 1 && window.VocabSkipGram.eligible(item))?.fa);
    if (!skipTarget) throw new Error('No eligible Term 01 Skip-gram sample was found.');
    await page.locator('#learningAnswer').fill(skipTarget);
    await page.locator('#learningCheck').click();
    await page.waitForSelector('.learning-feedback.correct', { timeout: 10000 });
    const learningEvents = await page.evaluate(() => JSON.parse(localStorage.getItem('vocab_learning_attempts_v1') || '[]'));
    if (!learningEvents.every(event => String(event.itemId).startsWith('vocab:canonical:') && event.legacyId)) throw new Error('Practice events must use canonical IDs and preserve legacy aliases: ' + JSON.stringify(learningEvents));
    if (new Set(learningEvents.map(event => event.itemId)).size !== 1) throw new Error('Imla and Skip-gram must share one canonical identity for the same vocabulary item: ' + JSON.stringify(learningEvents));
    if (!learningEvents.some(event => event.modeId === 'imla' && event.correct) || !learningEvents.some(event => event.modeId === 'skip-gram' && event.correct)) {
      throw new Error('Imla and Skip-gram attempts were not persisted independently: ' + JSON.stringify(learningEvents));
    }
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('.learning-school', { timeout: 120000 });
    await waitFor(page, 'JSON.parse(localStorage.getItem("vocab_learning_attempts_v1") || "[]").length >= 2', 'Imla and Skip-gram attempt history persists after refresh');
    console.log('PASS: Skip-gram reconstruction and cross-mode attempt persistence');

    await page.locator('#learningTerm').selectOption('3');
    await page.locator('[data-mode="meaning-recall"]').click();
    await waitFor(page, 'window.LEARNING_SCHOOL_SEMANTICS_READY === true', 'trilingual semantic bundles load only when Meaning Recall is selected');
    const meaningCoverage = await page.evaluate(() => {
      const rows = window.LEARNING_SCHOOL_DATA.rows;
      return {
        english: rows.filter(item => item.bk === 3 && window.VocabMeaningRecall.eligible(item, {language: 'en'})).length,
        arabic: rows.filter(item => item.bk === 3 && window.VocabMeaningRecall.eligible(item, {language: 'ar'})).length
      };
    });
    if (meaningCoverage.english < 100 || meaningCoverage.arabic < 100) throw new Error('Term 03 reviewed trilingual meaning coverage is unexpectedly low: ' + JSON.stringify(meaningCoverage));
    await page.locator('#learningMeaningLanguage').selectOption('ar');
    const arabicMeaning = await page.evaluate(() => {
      const item = window.LEARNING_SCHOOL_DATA.rows.find(x => x.bk === 3 && window.VocabMeaningRecall.eligible(x, {language: 'ar'}));
      return item ? {id: item.id, answer: item.sem.arSynonyms?.[0] || item.sem.arMeaning} : null;
    });
    if (!arabicMeaning?.answer) throw new Error('No reviewed Arabic meaning was available for Term 03.');
    await page.locator('#learningAnswer').fill(arabicMeaning.answer);
    await page.locator('#learningCheck').click();
    await page.waitForSelector('.learning-feedback.correct', { timeout: 10000 });
    await page.locator('#learningMeaningLanguage').selectOption('en');
    const englishMeaning = await page.evaluate(() => {
      const item = window.LEARNING_SCHOOL_DATA.rows.find(x => x.bk === 3 && window.VocabMeaningRecall.eligible(x, {language: 'en'}));
      return item ? {id: item.id, answer: item.sem.enSynonyms?.[0] || item.sem.enMeaning} : null;
    });
    if (!englishMeaning?.answer) throw new Error('No reviewed English meaning was available for Term 03.');
    await page.locator('#learningAnswer').fill(englishMeaning.answer);
    await page.locator('#learningCheck').click();
    await page.waitForSelector('.learning-feedback.correct', { timeout: 10000 });
    const meaningEvents = await page.evaluate(() => JSON.parse(localStorage.getItem('vocab_learning_attempts_v1') || '[]'));
    if (!meaningEvents.some(event => event.modeId === 'meaning-recall-ar' && event.correct) || !meaningEvents.some(event => event.modeId === 'meaning-recall-en' && event.correct)) {
      throw new Error('English and Arabic meaning attempts were not tracked independently: ' + JSON.stringify(meaningEvents));
    }
    console.log('PASS: Term 03 English and Arabic meaning recall use reviewed trilingual semantics');

    await page.locator('[data-mode="imla"]').click();
    await page.locator('#learningAnswer').fill('not-the-right-answer');
    await page.locator('#learningCheck').click();
    await page.waitForSelector('.learning-feedback.incorrect', { timeout: 10000 });
    if (!(await page.locator('#learningFeedback').textContent()).includes('Letter-level feedback')) throw new Error('Imla did not provide grapheme-level error feedback.');
    const dueLabel = await page.locator('#learningQueue option[value="due"]').textContent();
    if (!dueLabel.includes('1')) throw new Error('A missed Imla answer was not immediately due for review: ' + dueLabel);
    await page.locator('#learningNotebook').click();
    await page.waitForSelector('.learning-notebook', { timeout: 10000 });
    if (await page.locator('.learning-mistake-entry').count() < 1) throw new Error('The mistake notebook did not list the missed item.');
    if (!(await page.locator('.learning-mistake-entry').first().textContent()).includes('positions:')) throw new Error('The mistake notebook did not retain error positions.');
    const mistakeId = await page.locator('[data-practice-mistake]').first().getAttribute('data-practice-mistake');
    await page.locator('[data-practice-mistake]').first().click();
    await page.waitForSelector('.learning-question', { timeout: 10000 });
    const mistakeAnswer = await page.evaluate(id => window.LEARNING_SCHOOL_DATA.rows.find(item => item.id === id)?.fa, mistakeId);
    if (!mistakeAnswer) throw new Error('The mistake notebook did not preserve its source item identity.');
    await page.locator('#learningAnswer').fill(mistakeAnswer);
    await page.locator('#learningCheck').click();
    await page.waitForSelector('.learning-feedback.correct', { timeout: 10000 });
    await page.locator('#learningNotebook').click();
    await page.waitForSelector('.learning-notebook', { timeout: 10000 });
    if (await page.locator('.learning-mistake-entry').count() !== 0) throw new Error('A successfully recalled item should leave the unresolved mistake notebook.');
    console.log('PASS: a later correct recall clears the unresolved notebook entry');
    await page.locator('#closeLearningNotebook').click();
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('.learning-school', { timeout: 120000 });
    await waitFor(page, 'JSON.parse(localStorage.getItem("vocab_learning_attempts_v1") || "[]").length >= 6', 'Meaning, mistake and re-practice attempts persist after refresh');
    await page.locator('#learningNotebook').click();
    await page.waitForSelector('.learning-notebook', { timeout: 10000 });
    if (await page.locator('.learning-mistake-entry').count() !== 0) throw new Error('Resolved mistakes reappeared after refresh.');
    await page.locator('#closeLearningNotebook').click();

    // Verify that a learner's saved legacy completion ID is carried to its canonical merged ID.
    const migrationContext = await browser.newContext({ viewport: { width: 1365, height: 900 } });
    const migrationPage = await migrationContext.newPage();
    await migrationPage.addInitScript(() => {
      localStorage.setItem('persian_done_v1', JSON.stringify(['3|4|KH3-04|اختراع']));
    });
    await migrationPage.goto(target + '#/term/3/fa/chapter/1', { waitUntil: 'load', timeout: 120000 });
    await waitFor(migrationPage, 'window.TERM03_UNIT_SEMANTICS_READY === true && window.TERM03_CURRENT_UNIT === 1 && window.TERM03_DEDUP_AUDIT?.progressMigrated === true', 'Term 03 unit is ready and saved-progress migration has completed for a returning learner');
    const migration = await migrationPage.evaluate(() => ({
      audit: window.TERM03_DEDUP_AUDIT,
      done: JSON.parse(localStorage.getItem('persian_done_v1') || '[]')
    }));
    await migrationContext.close();
    if (!migration.audit.progressMigrated || !migration.done.includes('3|17|FA3-17|اختراع') || migration.done.includes('3|4|KH3-04|اختراع')) {
      throw new Error('Term 03 saved progress was not migrated to the canonical ID: ' + JSON.stringify(migration));
    }
    console.log('PASS: legacy Term 03 completion IDs migrate to canonical merged IDs without losing progress');

    const cleanupContext = await browser.newContext({ viewport: { width: 1365, height: 900 } });
    const cleanupPage = await cleanupContext.newPage();
    await cleanupPage.addInitScript(() => {
      localStorage.setItem('persian_done_v1', JSON.stringify(['3|4|KH3-04|اختراع', '3|17|FA3-17|اختراع']));
      localStorage.setItem('term03_dedup_migration_v1', '1');
    });
    await cleanupPage.goto(target + '#/term/3/fa/chapter/1', { waitUntil: 'load', timeout: 120000 });
    await waitFor(cleanupPage, 'window.TERM03_UNIT_SEMANTICS_READY === true && window.TERM03_CURRENT_UNIT === 1 && window.TERM03_DEDUP_AUDIT?.progressMigrated === true', 'Term 03 unit is ready and stale progress cleanup has completed');
    const cleanedProgress = await cleanupPage.evaluate(() => ({
      audit: window.TERM03_DEDUP_AUDIT,
      done: JSON.parse(localStorage.getItem('persian_done_v1') || '[]')
    }));
    await cleanupContext.close();
    if (!cleanedProgress.audit.progressMigrated || !cleanedProgress.done.includes('3|17|FA3-17|اختراع') || cleanedProgress.done.includes('3|4|KH3-04|اختراع')) {
      throw new Error('A stale legacy ID must be removed and persisted even when its canonical ID was already complete: ' + JSON.stringify(cleanedProgress));
    }
    console.log('PASS: stale legacy completion IDs are removed even when the canonical card was already memorised');

    if (pageErrors.length) throw new Error('Browser page errors: ' + pageErrors.join(' | '));
    console.log('All lazy-loading browser smoke tests passed.');
  } finally {
    await context.close();
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
