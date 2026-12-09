#!/usr/bin/env node
'use strict';

// Focused cold-start regression test for the cross-term Learning School.
const { chromium } = require('playwright');

const base = new URL(process.env.SITE_URL || 'http://127.0.0.1:4173/');
base.searchParams.set('learning-school-test', process.env.GITHUB_RUN_ID || String(Date.now()));
base.hash = '#/learning';

async function waitFor(page, expression, label, timeout = 60000) {
  await page.waitForFunction(expression, null, { timeout });
  console.log('PASS: ' + label);
}

(async () => {
  const browser = await chromium.launch({ headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  const page = await browser.newPage({ viewport: { width: 1365, height: 900 } });
  const errors = [];
  const consoleErrors = [];
  const failedRequests = [];
  page.on('pageerror', error => errors.push(String(error)));
  page.on('console', message => { if (message.type() === 'error') consoleErrors.push(message.text()); });
  page.on('requestfailed', request => failedRequests.push({url: request.url(), error: request.failure()?.errorText || 'failed'}));

  try {
    // Verify the portal warms the Learning School core without requiring a click.
    const portalPage = await browser.newPage({ viewport: { width: 1365, height: 900 } });
    const portalUrl = new URL(base.toString());
    portalUrl.hash = '#/';
    await portalPage.goto(portalUrl.toString(), { waitUntil: 'load', timeout: 120000 });
    // The preload is intentionally route-independent; do not make a UI control a prerequisite.
    await portalPage.waitForFunction(() => performance.getEntriesByName('vocab-learning-school-core-ready').length > 0, null, { timeout: 90000 });
    const preloadState = await portalPage.evaluate(() => ({
      coreReady: performance.getEntriesByName('vocab-learning-school-core-ready')[0]?.startTime ?? null,
      loadedTerms: window.getLoadedTermNumbers?.() || [],
      semanticReady: !!window.LEARNING_SCHOOL_SEMANTICS_READY,
      exerciseRendered: !!document.querySelector('.learning-question')
    }));
    if (preloadState.coreReady == null || preloadState.loadedTerms.length || preloadState.semanticReady || preloadState.exerciseRendered) {
      throw new Error('Portal background preload must warm only Learning School core modules: ' + JSON.stringify(preloadState));
    }
    await portalPage.close();
    console.log('PASS: portal background-preloads Learning School core without user interaction or eager term/semantic bundles');

    await page.goto(base.toString(), { waitUntil: 'load', timeout: 120000 });
    const bismillah = await page.locator('.bismillah-image').evaluate(image => ({
      currentSrc: image.currentSrc,
      complete: image.complete,
      naturalWidth: image.naturalWidth,
      naturalHeight: image.naturalHeight,
      src: image.getAttribute('src'),
      width: image.getAttribute('width'),
      height: image.getAttribute('height')
    }));
    if (!bismillah.complete || !bismillah.currentSrc.endsWith('.webp') || !bismillah.naturalWidth || !bismillah.naturalHeight ||
        !bismillah.src.endsWith('.png') || !bismillah.width || !bismillah.height) {
      throw new Error('Bismillah should render the optimized WebP with the original dimensioned PNG fallback: ' + JSON.stringify(bismillah));
    }
    console.log('PASS: Bismillah renders the lossless WebP with intrinsic dimensions and the original PNG fallback');
    try {
      await page.waitForSelector('.learning-question #learningAnswer', { timeout: 90000 });
    const corePayloadShape=await page.evaluate(()=>{
      const rows=window.LEARNING_SCHOOL_DATA?.rows||[];
      const allowed=new Set(['id','bk','ch','fa','tr','en','pos','xf','xt','xe','acceptedForms','source','sources']);
      const fields=[...new Set(rows.flatMap(row=>Object.keys(row)))];
      return {rows:rows.length,required:rows.every(row=>row.id&&row.fa&&Number(row.bk)>0&&Number(row.ch)>=0),provenanceRows:rows.filter(row=>row.source||(Array.isArray(row.sources)&&row.sources.length)).length,unexpected:fields.filter(field=>!allowed.has(field)),fields};
    });
    if(!corePayloadShape.rows||!corePayloadShape.required||corePayloadShape.provenanceRows<2500||corePayloadShape.unexpected.length){
      throw new Error('Learning School hot-path rows contain missing or unnecessary fields: '+JSON.stringify(corePayloadShape));
    }
    console.log('PASS: Learning School initial index contains only validated hot-path fields');
    } catch (error) {
      const diagnostics = await page.evaluate(() => ({
        url: location.href,
        title: document.title,
        body: (document.body?.innerText || '').slice(0, 1800),
        hasSchoolData: !!window.LEARNING_SCHOOL_DATA,
        rowCount: window.LEARNING_SCHOOL_DATA?.rows?.length || 0,
        aliasIndexValid: window.LEARNING_SCHOOL_DATA?.aliasIndex?.valid,
        loadedTerms: window.getLoadedTermNumbers?.() || [],
        schoolLoader: typeof window.ensureLearningSchool,
        marks: performance.getEntriesByType('mark').map(mark => mark.name).filter(name => name.includes('learning-school'))
      }));
      throw new Error('Learning School first exercise did not render: ' + JSON.stringify({ diagnostics, errors, consoleErrors, failedRequests }) + ' / ' + error.message);
    }

    const startup = await page.evaluate(() => ({
      coreReady: performance.getEntriesByName('vocab-learning-school-core-ready')[0]?.startTime ?? null,
      firstExercise: performance.getEntriesByName('vocab-learning-school-first-exercise')[0]?.startTime ?? null,
      dataReady: performance.getEntriesByName('vocab-learning-school-data-ready')[0]?.startTime ?? null,
      loadedTerms: window.getLoadedTermNumbers?.() || [],
      rows: window.LEARNING_SCHOOL_DATA?.rows?.length || 0,
      termCounts: (window.LEARNING_SCHOOL_DATA?.rows || []).reduce((counts, row) => { counts[row.bk] = (counts[row.bk] || 0) + 1; return counts; }, {}),
      semanticFlags: [window.TERM01_SEMANTICS_READY, window.TERM02_SEMANTICS_READY, window.TERM03_SEMANTICS_READY],
      semanticRequests: performance.getEntriesByType('resource')
        .filter(entry => /learning-school-meanings|semantic-meanings|term01-semantic|term02-(?:core|additional)-semantics|term03-additional-semantics/.test(entry.name))
        .map(entry => new URL(entry.name).pathname.split('/').pop())
    }));

    if (startup.dataReady == null || startup.coreReady == null || startup.firstExercise == null || startup.firstExercise < startup.coreReady) {
      throw new Error('The first exercise did not follow Learning School core readiness: ' + JSON.stringify(startup));
    }
    if (startup.loadedTerms.length !== 0 || startup.rows < 3000 || ![1, 2, 3].every(term => startup.termCounts[term] > 0)) {
      throw new Error('The cross-term core vocabulary is incomplete: ' + JSON.stringify(startup));
    }
    if (startup.semanticFlags.some(Boolean) || startup.semanticRequests.length) {
      throw new Error('Optional semantic bundles loaded before the first exercise: ' + JSON.stringify(startup));
    }
    console.log('Learning School timing: core ready ' + Math.round(startup.coreReady) + ' ms; first exercise ' + Math.round(startup.firstExercise) + ' ms; queue/render after core ' + Math.max(0, Math.round(startup.firstExercise - startup.coreReady)) + ' ms');
    console.log('PASS: first exercise appears from the static three-term index without loading any full term bundles or optional meanings');

    await page.locator('#learningAnswer').fill('جواب نامعتبر');
    await page.locator('#learningCheck').click();
    await page.waitForSelector('#learningLoadSemantics', { timeout: 10000 });
    const lazyFeedbackBefore = await page.evaluate(() => ({
      hasProvenance: !!document.querySelector('.learning-provenance'),
      hasLazyMeaningAction: !!document.querySelector('#learningLoadSemantics'),
      semanticReady: !!window.LEARNING_SCHOOL_SEMANTICS_READY
    }));
    if (!lazyFeedbackBefore.hasProvenance || !lazyFeedbackBefore.hasLazyMeaningAction || lazyFeedbackBefore.semanticReady) {
      throw new Error('First-answer feedback should expose provenance and an explicit lazy meaning action: ' + JSON.stringify(lazyFeedbackBefore));
    }
    await page.locator('#learningLoadSemantics').click();
    await waitFor(page, 'window.LEARNING_SCHOOL_SEMANTICS_READY === true', 'feedback action loads verified trilingual meanings on demand');
    const lazyFeedbackAfter = await page.evaluate(() => ({
      actionRemoved: !document.querySelector('#learningLoadSemantics'),
      arabic: document.querySelector('#learningSemanticDetails [lang="ar"]')?.textContent || ''
    }));
    if (!lazyFeedbackAfter.actionRemoved || lazyFeedbackAfter.arabic.includes('has not been loaded yet')) {
      throw new Error('Lazy trilingual enrichment did not replace the placeholder and remove its action: ' + JSON.stringify(lazyFeedbackAfter));
    }
    console.log('PASS: lazy semantic feedback enriches the existing answer without leaving the Learning School');

    await page.locator('[data-mode="meaning-recall"]').click();
    await waitFor(page, 'window.LEARNING_SCHOOL_SEMANTICS_READY === true', 'Meaning Recall loads the complete trilingual semantic layer');
    const coverage = await page.evaluate(() => {
      const rows = window.LEARNING_SCHOOL_DATA.rows;
      return {
        english: rows.filter(item => item.bk === 3 && window.VocabMeaningRecall.eligible(item, { language: 'en' })).length,
        arabic: rows.filter(item => item.bk === 3 && window.VocabMeaningRecall.eligible(item, { language: 'ar' })).length
      };
    });
    if (coverage.english < 100 || coverage.arabic < 100) {
      throw new Error('Meaning Recall coverage regressed after lazy semantic loading: ' + JSON.stringify(coverage));
    }
    console.log('PASS: English and Arabic Meaning Recall retain reviewed Term 03 coverage (' + coverage.english + ' / ' + coverage.arabic + ')');
    const meaningLoadState = await page.evaluate(() => ({
      loadedTerms: window.getLoadedTermNumbers?.() || [],
      termSemanticFlags: [window.TERM01_SEMANTICS_READY, window.TERM02_SEMANTICS_READY, window.TERM03_SEMANTICS_READY]
    }));
    if (meaningLoadState.loadedTerms.length || meaningLoadState.termSemanticFlags.some(Boolean)) {
      throw new Error('Learning School Meaning Recall should not load the full term bundles: ' + JSON.stringify(meaningLoadState));
    }
    console.log('PASS: trilingual Meaning Recall uses its own static data without loading full term bundles');

    await page.locator('[data-mode="imla"]').click();
    await page.waitForSelector('.learning-question #learningAnswer', { timeout: 10000 });
    await page.locator('[data-mode="skip-gram"]').click();
    await page.waitForSelector('.learning-question #learningAnswer', { timeout: 10000 });
    console.log('PASS: Imla and Skip-gram remain available after semantic enrichment');

    await page.locator('[data-mode="letter-sequence"]').click();
    await page.waitForSelector('.letter-sequence-tiles [data-sequence-tile]', { timeout: 10000 });
    const sequenceState = await page.evaluate(() => ({
      tileCount: document.querySelectorAll('.letter-sequence-tiles [data-sequence-tile]').length,
      answerDirection: document.querySelector('#learningAnswer')?.dir,
      hasUndo: !!document.querySelector('#sequenceUndo'),
      hasClear: !!document.querySelector('#sequenceClear'),
      allSingleLetters: [...document.querySelectorAll('.letter-sequence-tiles [data-sequence-tile]')].every(button => Array.from(button.textContent.trim()).length > 0)
    }));
    if (sequenceState.tileCount < 3 || sequenceState.answerDirection !== 'rtl' || !sequenceState.hasUndo || !sequenceState.hasClear || !sequenceState.allSingleLetters) {
      throw new Error('Letter Sequence UI is incomplete: ' + JSON.stringify(sequenceState));
    }
    await page.locator('.letter-sequence-tiles [data-sequence-tile]').first().click();
    if (!(await page.locator('#learningAnswer').inputValue())) throw new Error('Letter tile did not enter the answer');
    await page.locator('#sequenceUndo').click();
    if (await page.locator('#learningAnswer').inputValue()) throw new Error('Letter Sequence undo did not clear the selected tile');
    console.log('PASS: Letter Sequence renders Persian grapheme tiles with tap, Undo and Clear');

    await page.locator('[data-mode="reverse-meaning"]').click();
    await page.waitForSelector('.learning-question #learningAnswer', { timeout: 10000 });
    const reverseState = await page.evaluate(() => ({
      cue: document.querySelector('.learning-meaning')?.textContent?.trim() || '',
      cueLanguage: document.querySelector('.learning-meaning')?.getAttribute('lang'),
      cueDirection: document.querySelector('.learning-meaning')?.dir,
      answerDirection: document.querySelector('#learningAnswer')?.dir,
      languageControlVisible: getComputedStyle(document.querySelector('#learningMeaningControls')).display !== 'none',
      feedbackModesRegistered: typeof window.VocabReverseMeaning?.validate === 'function'
    }));
    if (!reverseState.cue || !['en','ar'].includes(reverseState.cueLanguage) || !['ltr','rtl'].includes(reverseState.cueDirection) || reverseState.answerDirection !== 'rtl' || !reverseState.languageControlVisible || !reverseState.feedbackModesRegistered) {
      throw new Error('Reverse meaning-to-Persian retrieval UI is incomplete: ' + JSON.stringify(reverseState));
    }
    console.log('PASS: Reverse Meaning Retrieval presents a trilingual cue and expects a Persian answer');
    await page.locator('#learningAnswer').fill('جواب نامعتبر');
    await page.locator('#learningCheck').click();
    await page.waitForSelector('#learningFeedback .semantic-feedback', { timeout: 10000 });
    const reverseFeedback = await page.evaluate(() => ({
      persian: !!document.querySelector('.semantic-feedback [lang="fa"]'),
      english: !!document.querySelector('.semantic-feedback [lang="en"]'),
      arabic: !!document.querySelector('.semantic-feedback [lang="ar"]'),
      nextEnabled: !document.querySelector('#learningNext')?.disabled
    }));
    if (!reverseFeedback.persian || !reverseFeedback.english || !reverseFeedback.arabic || !reverseFeedback.nextEnabled) {
      throw new Error('Reverse retrieval did not provide complete trilingual feedback: ' + JSON.stringify(reverseFeedback));
    }
    console.log('PASS: Reverse retrieval answer checking provides Persian, English and Arabic feedback');
    const provenanceState = await page.evaluate(() => ({
      text: document.querySelector('.learning-provenance')?.innerText || '',
      sourceMissing: (document.querySelector('.learning-provenance')?.innerText || '').includes('Source reference not recorded'),
      languages: ['fa','en','ar'].every(language => !!document.querySelector('.learning-semantic-feedback [lang="' + language + '"]'))
    }));
    if (!provenanceState.text.includes('Term 0') || !provenanceState.text.includes('Dars') || provenanceState.sourceMissing || !provenanceState.languages) {
      throw new Error('Learning feedback is missing exact source provenance or trilingual meanings: ' + JSON.stringify(provenanceState));
    }
    console.log('PASS: all learning modes expose source provenance and trilingual meaning feedback');

    await page.locator('[data-mode="imla-school"]').click();
    await waitFor(page, '!!document.querySelector(".imla-family") && !!document.querySelector(".learning-actionbar")', 'Shared Persian Spelling School renders with its letter-family guide and action bar');
    const spellingUx = await page.evaluate(() => ({
      position: getComputedStyle(document.querySelector('.learning-actionbar')).position,
      controls: ['learningCheck','learningHint','learningNext','learningVocabCard'].every(id => !!document.getElementById(id)),
      family: document.querySelector('.imla-family')?.innerText || '',
      term: document.querySelector('.learning-progress-line')?.innerText || ''
    }));
    const spellingFilters = await page.evaluate(() => ({
      controls: ['sound','visual','both'].every(value => !!document.querySelector('[data-imla-filter="' + value + '"]')),
      selected: document.querySelector('[data-imla-filter="sound"]')?.getAttribute('aria-pressed'),
      defaultFilter: window.VocabImlaSchool.getFilter()
    }));
    if (!spellingFilters.controls || spellingFilters.selected !== 'true' || spellingFilters.defaultFilter !== 'sound') {
      throw new Error('Sound-first spelling filter is not visible and selected by default: ' + JSON.stringify(spellingFilters));
    }
    await page.locator('[data-imla-filter="visual"]').click();
    await waitFor(page, 'window.VocabImlaSchool.getFilter() === "visual" && document.querySelector("[data-imla-filter=visual]")?.getAttribute("aria-pressed") === "true"', 'Learner can switch to visually confusable letter practice');
    await page.locator('[data-imla-filter="both"]').click();
    await waitFor(page, 'window.VocabImlaSchool.getFilter() === "both"', 'Both spelling families can be practised with sound families prioritised');
    await page.locator('[data-imla-filter="sound"]').click();
    await waitFor(page, 'window.VocabImlaSchool.getFilter() === "sound"', 'Learner can restore the sound-first spelling queue');
    if (spellingUx.position !== 'sticky' || !spellingUx.controls || !spellingUx.family) {
      throw new Error('Shared spelling practice controls are not accessible/sticky: ' + JSON.stringify(spellingUx));
    }
    const buttonPolish = await page.evaluate(() => {
      const check = document.querySelector('#learningCheck');
      const style = getComputedStyle(check);
      const icon = getComputedStyle(check, '::before');
      const probe = document.createElement('button');
      probe.type = 'button';
      probe.textContent = 'Feedback probe';
      document.body.appendChild(probe);
      probe.click();
      const clicked = probe.classList.contains('is-clicked');
      probe.remove();
      return { radius: style.borderRadius, display: style.display, icon: icon.content, clicked };
    });
    if (buttonPolish.radius !== '999px' || !['inline-flex','flex'].includes(buttonPolish.display) || !buttonPolish.icon.includes('✓') || !buttonPolish.clicked) {
      throw new Error('Round icon controls or click confirmation are missing: ' + JSON.stringify(buttonPolish));
    }
    console.log('PASS: round icon controls, tactile click animation and global click confirmation are active');
    const readinessBefore=await page.locator('#learningReadiness').getAttribute('data-status');
    if(readinessBefore!=='new') throw new Error('A never-practised item should begin as not assessed: '+readinessBefore);
    const suggestedMode=await page.locator('#learningTryRecommended').getAttribute('data-recommended-mode');
    if(!['imla','imla-school','skip-gram','letter-sequence','meaning-recall-en','meaning-recall-ar','reverse-meaning-en','reverse-meaning-ar'].includes(suggestedMode)) throw new Error('No eligible suggested exercise was rendered: '+suggestedMode);
    if(!(await page.locator('#learningTryRecommended').isDisabled())) throw new Error('A suggested mode must not interrupt an unanswered exercise');
    await page.locator('#learningCheck').click();
    await page.waitForSelector('#learningFeedback .learning-feedback', { timeout: 10000 });
    const readinessAfter=await page.locator('#learningReadiness').getAttribute('data-status');
    if(readinessAfter!=='revisit') throw new Error('A recent incorrect answer should immediately lower recall readiness: '+readinessAfter);
    if(await page.locator('#learningTryRecommended').isDisabled()) throw new Error('The suggested exercise should become available after the learner submits an answer');
    await page.locator('#learningNext').click();
    console.log('PASS: Shared spelling mode supports check/feedback/next without scrolling to a separate control row');


    // Exercise recommendation selection and the real Try action on an item
    // that is eligible for BOTH Imla and the default sound-first Spelling
    // School. The first Imla row may contain no sound-family letter at all;
    // such a row correctly cannot recommend Spelling School.
    for (const term of [1, 2, 3]) {
      await page.evaluate(() => localStorage.removeItem('vocab_learning_attempts_v1'));
      await page.reload({ waitUntil: 'load', timeout: 120000 });
      await page.waitForSelector('.learning-question #learningAnswer', { timeout: 90000 });
      const targetIdentity = await page.evaluate(term => {
        const row = (window.LEARNING_SCHOOL_DATA?.rows || []).find(item =>
          Number(item.bk) === Number(term) &&
          window.VocabImla?.eligible?.(item, {}) &&
          window.VocabImlaSchool?.eligible?.(item, {})
        );
        if (!row) return null;
        return {
          legacyId: row.id,
          itemId: window.LEARNING_SCHOOL_DATA?.aliasIndex?.aliases?.[String(row.id)] || window.LEARNING_SCHOOL_DATA?.aliasIndex?.aliases?.[window.VocabLearningManifest.legacyStableKey(String(row.id), String(row.fa))] || '',
          headword: row.fa
        };
      }, term);
      if (!targetIdentity?.legacyId || !targetIdentity?.itemId) {
        throw new Error('Term ' + term + ' has no item eligible for both Imla and default sound-first Spelling School');
      }
      await page.evaluate(identity => {
        localStorage.setItem('vocab_learning_attempts_v1', JSON.stringify([{
          itemId: identity.itemId,
          legacyId: identity.legacyId,
          modeId: 'imla',
          occurredAt: new Date(Date.now() - 1000).toISOString(),
          correct: false,
          response: '',
          errorTypes: ['substitution'],
          errorPositions: [],
          errorDetails: [],
          hintsUsed: 0,
          elapsedMs: 1000,
          promptVersion: 1
        }]));
      }, targetIdentity);
      await page.reload({ waitUntil: 'load', timeout: 120000 });
      await page.waitForSelector('.learning-question #learningAnswer', { timeout: 90000 });
      await page.locator('[data-mode="imla"]').click();
      await page.locator('#learningTerm').selectOption(String(term));
      await page.locator('#learningQueue').selectOption('weak');
      await page.waitForSelector('.learning-question #learningAnswer', { timeout: 10000 });
      const recommendation = await page.locator('#learningTryRecommended').getAttribute('data-recommended-mode');
      const selectedIdentity = await page.locator('.learning-question').evaluate(node => ({
        legacyId: node.dataset.currentLegacyId,
        itemId: node.dataset.currentCanonicalId
      }));
      if (recommendation !== 'imla-school' || selectedIdentity.itemId !== targetIdentity.itemId) {
        throw new Error('Term ' + term + ' should recommend Spelling School for the exact seeded eligible item; got ' + recommendation + '; seeded=' + JSON.stringify(targetIdentity) + '; selected=' + JSON.stringify(selectedIdentity));
      }
      await page.locator('#learningAnswer').fill('not-the-answer');
      await page.locator('#learningCheck').click();
      await page.waitForFunction(() => {
        const button = document.querySelector('#learningTryRecommended');
        return button && !button.disabled;
      }, null, { timeout: 10000 });
      await page.locator('#learningTryRecommended').click();
      await page.waitForFunction(() =>
        document.querySelector('[data-mode="imla-school"]')?.classList.contains('pri') &&
        !!document.querySelector('.learning-question #learningAnswer')
      , null, { timeout: 10000 });
      console.log('PASS: Term ' + String(term).padStart(2, '0') + ' exact eligible spelling evidence recommends and opens Spelling School');
    }

    // Seed the two meaning-retrieval languages and Skip-gram independently.
    // Each scenario seeds every eligible source-backed row so the weak queue
    // can select a real item in each term without inventing semantics.
    const recommendationScenarios = [
      { modeId: 'meaning-recall-en', language: 'en', expectedDir: 'auto' },
      { modeId: 'meaning-recall-ar', language: 'ar', expectedDir: 'rtl' },
      { modeId: 'skip-gram', language: null, expectedDir: 'auto' }
    ];
    for (const scenario of recommendationScenarios) {
      if (scenario.modeId.startsWith('meaning-recall-')) {
        await page.evaluate(() => window.ensureLearningSemantics());
        await waitFor(page, 'window.LEARNING_SCHOOL_SEMANTICS_READY === true', 'Meaning Recall meanings are available before seeding ' + scenario.language + ' history');
      }
      const seededByTerm = await page.evaluate(({ modeId, language }) => {
        const rows = window.LEARNING_SCHOOL_DATA?.rows || [];
        const eligible = rows.filter(row => modeId === 'skip-gram'
          ? window.VocabSkipGram?.eligible?.(row, {})
          : window.VocabMeaningRecall?.eligible?.(row, { language }));
        const counts = { 1: 0, 2: 0, 3: 0 };
        const now = Date.now();
        const events = [];
        for (const row of eligible) {
          counts[Number(row.bk)] = (counts[Number(row.bk)] || 0) + 1;
          const itemId = window.VocabLearningManifest.identityForRow(row);
          for (let attempt = 0; attempt < 2; attempt++) {
            events.push({
              itemId,
              legacyId: row.id,
              modeId,
              occurredAt: new Date(now - (2 - attempt) * 86400000 - events.length).toISOString(),
              correct: false,
              response: '',
              errorTypes: modeId.startsWith('meaning-recall-') ? ['meaning-mismatch'] : ['missing-letter'],
              errorPositions: [],
              errorDetails: [],
              hintsUsed: modeId === 'skip-gram' ? 1 : 0,
              elapsedMs: 1200,
              promptVersion: 1
            });
          }
          // A latest correct Imla event suppresses the higher-priority spelling
          // branch so this scenario isolates the seeded meaning/Skip-gram gap.
          events.push({
            itemId,
            legacyId: row.id,
            modeId: 'imla',
            occurredAt: new Date(now + 1000 + events.length).toISOString(),
            correct: true,
            response: row.fa,
            errorTypes: [],
            errorPositions: [],
            errorDetails: [],
            hintsUsed: 0,
            elapsedMs: 900,
            promptVersion: 1
          });
        }
        if (!events.length) throw new Error('No source-backed rows are eligible for ' + modeId);
        localStorage.setItem('vocab_learning_attempts_v1', JSON.stringify(events));
        return { counts, attempts: events.length };
      }, scenario);
      for (const term of [1, 2, 3]) {
        if (!seededByTerm.counts[term]) {
          throw new Error('No eligible Term ' + term + ' source-backed rows for ' + scenario.modeId + ': ' + JSON.stringify(seededByTerm));
        }
      }
      await page.reload({ waitUntil: 'load', timeout: 120000 });
      await page.waitForSelector('.learning-question #learningAnswer', { timeout: 90000 });
      if (scenario.modeId.startsWith('meaning-recall-')) {
        await page.locator('[data-mode="meaning-recall"]').click();
        await waitFor(page, 'window.LEARNING_SCHOOL_SEMANTICS_READY === true', 'Meaning Recall semantics are ready for ' + scenario.language);
        await page.locator('#learningMeaningLanguage').selectOption(scenario.language);
      } else {
        await page.locator('[data-mode="skip-gram"]').click();
      }
      for (const term of [1, 2, 3]) {
        await page.locator('#learningTerm').selectOption(String(term));
        await page.locator('#learningQueue').selectOption('weak');
        await page.waitForSelector('.learning-question #learningAnswer', { timeout: 10000 });
        const recommended = await page.locator('#learningTryRecommended').getAttribute('data-recommended-mode');
        if (recommended !== scenario.modeId) {
          throw new Error('Term ' + term + ' should recommend ' + scenario.modeId + ' from seeded evidence; got ' + recommended);
        }
        await page.locator('#learningAnswer').fill('definitely-not-the-answer');
        await page.locator('#learningCheck').click();
        await page.waitForFunction(() => {
          const button = document.querySelector('#learningTryRecommended');
          return button && !button.disabled;
        }, null, { timeout: 10000 });
        await page.locator('#learningTryRecommended').click();
        if (scenario.modeId.startsWith('meaning-recall-')) {
          const state = await page.evaluate(() => ({
            active: document.querySelector('[data-mode="meaning-recall"]')?.classList.contains('pri'),
            language: document.querySelector('#learningMeaningLanguage')?.value,
            direction: document.querySelector('#learningAnswer')?.getAttribute('dir')
          }));
          if (!state.active || state.language !== scenario.language || state.direction !== scenario.expectedDir) {
            throw new Error('Try did not open the recommended meaning-recall language for Term ' + term + ': ' + JSON.stringify(state));
          }
        } else {
          const state = await page.evaluate(() => ({
            active: document.querySelector('[data-mode="skip-gram"]')?.classList.contains('pri'),
            mask: !!document.querySelector('.learning-mask')
          }));
          if (!state.active || !state.mask) {
            throw new Error('Try did not open Skip-gram for Term ' + term + ': ' + JSON.stringify(state));
          }
        }
        console.log('PASS: Term ' + String(term).padStart(2, '0') + ' seeded ' + scenario.modeId + ' recommendation and actual Try action');
      }
    }

    await page.evaluate(() => window.ensureAllTermsLoaded());
    await page.evaluate(() => window.gotoTab('cards'));
    await waitFor(page, '!!document.querySelector(".flashcard-actionbar") && !!document.querySelector(".flashcard-card")', 'Flashcards render the redesigned card and sticky controls');
    const flashcardUx = await page.evaluate(() => {
      const bar=document.querySelector('.flashcard-actionbar');
      const controls=['pv','flipCard','nx','sh','dn'].map(id=>document.getElementById(id));
      return {
        position:getComputedStyle(bar).position,
        top:getComputedStyle(bar).top,
        beforeCard:bar.compareDocumentPosition(document.querySelector('.flashcard-card')) & Node.DOCUMENT_POSITION_FOLLOWING ? true : false,
        controls:controls.every(Boolean),
        iconOnly:controls.every(button=>!button.textContent.trim()&&!!button.querySelector('svg')),
        accessible:controls.every(button=>!!button.getAttribute('aria-label')&&!!button.title),
        touchTargets:controls.every(button=>{const r=button.getBoundingClientRect();return r.width>=44&&r.height>=44}),
        cardHeight:Math.round(document.querySelector('.flashcard-card').getBoundingClientRect().height)
      };
    });
    if (flashcardUx.position !== 'sticky' || !flashcardUx.top || !flashcardUx.beforeCard || !flashcardUx.controls || !flashcardUx.iconOnly || !flashcardUx.accessible || !flashcardUx.touchTargets || flashcardUx.cardHeight < 220) {
      throw new Error('Flashcard sticky icon toolbar or card layout regressed: ' + JSON.stringify(flashcardUx));
    }
    const stickyPosition=await page.locator('.flashcard-actionbar').evaluate(async el=>{
      let scrollParent=null;
      for(let p=el.parentElement;p;p=p.parentElement){
        const style=getComputedStyle(p);
        if(/(auto|scroll|overlay)/.test(style.overflowY)&&p.scrollHeight>p.clientHeight+2){scrollParent=p;break;}
      }
      const scroller=scrollParent||document.scrollingElement;
      el.scrollIntoView({block:'start'});
      const before=el.getBoundingClientRect().top;
      scroller.scrollTop+=140;
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const after=el.getBoundingClientRect().top;
      return {before,after,delta:Math.abs(after-before),scroller:scrollParent?.tagName||'document'};
    });
    if(stickyPosition.delta>3) throw new Error('Flashcard toolbar did not remain pinned in its actual scroll context: '+JSON.stringify(stickyPosition));
    await page.locator('#flipCard').click();
    await page.waitForSelector('.flashcard-card.is-revealed', { timeout: 10000 });
    const bidi = await page.evaluate(() => ({
      persian: getComputedStyle(document.querySelector('.flashcard-card .fa')).direction,
      english: getComputedStyle(document.querySelector('.semantic-card[lang="en"]') || document.querySelector('.flashcard-card .tr')).direction,
      arabic: document.querySelector('.semantic-card[lang="ar"]') ? getComputedStyle(document.querySelector('.semantic-card[lang="ar"]')).direction : null,
      isolated: (() => { const probe=document.createElement('bdi'); probe.dir='ltr'; probe.lang='en'; probe.textContent='English'; document.body.appendChild(probe); const value=getComputedStyle(probe).unicodeBidi; probe.remove(); return value; })()
    }));
    if (bidi.persian !== 'rtl' || bidi.english !== 'ltr' || (bidi.arabic && bidi.arabic !== 'rtl')) {
      throw new Error('Mixed Persian/English/Arabic direction is inconsistent: ' + JSON.stringify(bidi));
    }
    console.log('PASS: Persian/Arabic render RTL while English/transliteration remain isolated LTR across vocabulary cards');

    // Notebook-first dictation keeps target spellings hidden until the final answer sheet.
    await page.goto(base.toString(), { waitUntil: 'load', timeout: 120000 });
    await page.waitForSelector('.learning-question #learningAnswer', { timeout: 90000 });
    await page.locator('#learningDictation').click();
    await page.waitForSelector('#dictationLength');
    await page.locator('#dictationLength').selectOption('10');
    await page.locator('#dictationStart').click();
    await page.waitForSelector('#dictationSpeak');
    const hiddenPrompt = await page.evaluate(() => ({
      hasAudioControls: !!document.querySelector('#dictationSpeak') && !!document.querySelector('#dictationReplay'),
      visiblePersianAnswer: !!document.querySelector('#learningExercise [lang="fa"]'),
      hasAnswerSheet: !!document.querySelector('.dictation-answer')
    }));
    if (!hiddenPrompt.hasAudioControls || hiddenPrompt.visiblePersianAnswer || hiddenPrompt.hasAnswerSheet) {
      throw new Error('Dictation must hide the target spelling during the listening round: ' + JSON.stringify(hiddenPrompt));
    }
    for (let i = 0; i < 10; i++) await page.locator('#dictationNext').click();
    await page.waitForSelector('.dictation-answer');
    const answerSheet = await page.evaluate(() => ({
      count: document.querySelectorAll('.dictation-answer').length,
      flashcardActions: document.querySelectorAll('.dictation-answer [data-dictation-card]').length,
      hasPersianWords: [...document.querySelectorAll('.dictation-answer .fa')].every(node => !!node.textContent.trim()),
      selfAssessmentExplained: document.querySelector('#learningExercise')?.textContent.includes('not machine-graded')
    }));
    if (answerSheet.count !== 10 || answerSheet.flashcardActions !== answerSheet.count || !answerSheet.hasPersianWords || !answerSheet.selfAssessmentExplained) {
      throw new Error('Dictation answer sheet is incomplete or misleading: ' + JSON.stringify(answerSheet));
    }
    await page.locator('[data-dictation-mark="0"][data-value="correct"]').click();
    const firstDictationWord = await page.locator(".dictation-answer").first().locator(".fa").textContent();
    const memorizedBeforeCard = await page.evaluate(() => ({
      doneIds: window.__getDoneIds?.() || [],
      modern: localStorage.getItem("vocab_memorized_words_v1"),
      legacy: localStorage.getItem("persian_done_v1")
    }));
    await page.locator('[data-dictation-card="0"]').click();
    await page.waitForSelector("#sharedVocabModal:not([hidden])", { timeout: 30000 });
    const openedDictationCard = await page.evaluate(() => ({
      word: document.querySelector("#sharedVocabCard .fa")?.textContent || "",
      english: document.querySelector("#sharedVocabCard .meaning-en")?.textContent || "",
      persian: document.querySelector("#sharedVocabCard .meaning-fa")?.textContent || "",
      arabic: document.querySelector("#sharedVocabCard .meaning-ar")?.textContent || ""
    }));
    if (openedDictationCard.word !== firstDictationWord || !openedDictationCard.english) {
      throw new Error("Dictation flashcard must open the exact answer with its meaning: " + JSON.stringify({ firstDictationWord, openedDictationCard }));
    }
    await page.locator("#sharedVocabModal [data-vocab-close]").first().click();
    await page.waitForFunction(() => document.querySelector("#sharedVocabModal")?.hidden === true);
    const afterDictationCard = await page.evaluate(() => ({
      count: document.querySelectorAll(".dictation-answer").length,
      markedCorrect: document.querySelector('[data-dictation-mark="0"][data-value="correct"]')?.getAttribute("aria-pressed") === "true",
      doneIds: window.__getDoneIds?.() || [],
      modern: localStorage.getItem("vocab_memorized_words_v1"),
      legacy: localStorage.getItem("persian_done_v1")
    }));
    if (afterDictationCard.count !== 10 || !afterDictationCard.markedCorrect || JSON.stringify(afterDictationCard.doneIds) !== JSON.stringify(memorizedBeforeCard.doneIds) ||
        afterDictationCard.modern !== memorizedBeforeCard.modern || afterDictationCard.legacy !== memorizedBeforeCard.legacy) {
      throw new Error("Closing a dictation flashcard must preserve results and memorized state: " + JSON.stringify({ memorizedBeforeCard, afterDictationCard }));
    }
    console.log("PASS: each dictation result opens its exact revealed trilingual flashcard and returns without changing results or memorized state");

    await page.locator('#dictationSave').click();
    const savedAssessment = await page.evaluate(() => JSON.parse(localStorage.getItem('vocab_dictation_self_assessment_v1') || '[]'));
    if (!savedAssessment.length || savedAssessment[savedAssessment.length - 1].items[0].status !== 'correct') {
      throw new Error('Notebook self-assessment did not persist locally');
    }
    await page.locator('#dictationBack').click();
    await page.waitForSelector('.learning-question #learningAnswer');
    console.log('PASS: dictation hides words until the answer sheet, supports notebook self-check and persists separate self-assessment');

    // Explicit memorized-word collection is independent of quiz correctness.
    const memorizedSeed = await page.evaluate(() => {
      const button=document.querySelector('#learningMarkMemorized');
      if(!button)throw new Error('Practice view is missing the Mark memorized control');
      const question=document.querySelector('.learning-question');
      const identity=question?.dataset.currentCanonicalId;
      button.click();
      const saved=JSON.parse(localStorage.getItem('vocab_memorized_words_v1')||'[]');
      return {identity,saved:saved.length,record:saved[0],label:button.textContent};
    });
    if(!memorizedSeed.identity||memorizedSeed.saved!==1||memorizedSeed.record.itemId!==memorizedSeed.identity||!memorizedSeed.label.includes('Memorized')) {
      throw new Error('Explicit memorized status did not persist for the current canonical item: '+JSON.stringify(memorizedSeed));
    }
    await page.locator('#learningMemorized').click();
    await page.waitForTimeout(500);
    const memorizedList = await page.evaluate(() => {
      const result=document.querySelector('#memorizedWordResults');
      const panel=result?.closest('.memorized-words-list');
      const button=document.querySelector('#learningMemorized');
      return ({
        hash:location.hash,
        title:document.querySelector('.memorized-words-list h3')?.textContent||'',
        count:document.querySelectorAll('#memorizedWordResults .memorized-word-entry').length,
        actions:document.querySelectorAll('#memorizedWordResults [data-memorized-practice]').length,
        word:document.querySelector('#memorizedWordResults .fa')?.textContent||'',
        search:!!document.querySelector('#memorizedWordSearch'),
        dedicatedPage:!!document.querySelector('.memorized-library-page'),
        learningFiltersVisible:!!document.querySelector('.learning-filterbar'),
        termNavigationVisible:!!document.querySelector('#termNav')&&!document.querySelector('#termNav').hidden,
        stored:JSON.parse(localStorage.getItem('vocab_memorized_words_v1')||'[]').length,
        openMemorizedType:typeof window.openMemorizedWordsPage,
        learningSchoolType:typeof window.learningSchool,
        buttonHandler:button?.onclick?.toString?.().slice(0,250)||null,
        panelDisplay:panel?getComputedStyle(panel).display:null,
        resultDisplay:result?getComputedStyle(result).display:null,
        routeBoot:document.documentElement.classList.contains('route-boot'),
        body:(document.body?.innerText||'').slice(0,700)
      });
    });
    if(memorizedList.hash!=='#/memorized')throw new Error('Memorized button did not retain its dedicated route: '+JSON.stringify(memorizedList));
    await page.waitForSelector('#memorizedWordResults',{state:'attached',timeout:30000});
    if(memorizedList.actions!==1)throw new Error('Memorized route did not render the saved record: '+JSON.stringify({...memorizedList,pageErrors:errors,consoleErrors,failedRequests:failedRequests.slice(-8)}));
    if(!memorizedList.title.includes('Memorized words')||memorizedList.count!==1||!memorizedList.word||!memorizedList.search||!memorizedList.dedicatedPage||memorizedList.learningFiltersVisible||memorizedList.termNavigationVisible) {
      throw new Error('Memorized words did not render as a standalone library page: '+JSON.stringify(memorizedList));
    }
    await page.reload({waitUntil:'load',timeout:120000});
    // A refresh on the dedicated route must restore the memorized library, not
    // silently redirect to a Learning School exercise.
    await page.waitForSelector('#memorizedWordResults',{timeout:90000});
    const afterReloadState=await page.evaluate(()=>({
      hash:location.hash,
      title:document.querySelector('.memorized-words-list h3')?.textContent||'',
      actions:document.querySelectorAll('#memorizedWordResults [data-memorized-practice]').length,
      stored:JSON.parse(localStorage.getItem('vocab_memorized_words_v1')||'[]').length,
      schoolModule:typeof window.learningSchool,
      memorizedRoute:typeof window.openMemorizedWordsPage,
      dedicatedPage:!!document.querySelector('.memorized-library-page'),
      learningFiltersVisible:!!document.querySelector('.learning-filterbar'),
      termNavigationVisible:!!document.querySelector('#termNav')&&!document.querySelector('#termNav').hidden,
      body:(document.body?.innerText||'').slice(0,700)
    }));
    const afterReload=afterReloadState.actions;
    if(afterReload!==1||!afterReloadState.dedicatedPage||afterReloadState.learningFiltersVisible||afterReloadState.termNavigationVisible)throw new Error('Memorized library did not survive refresh as a standalone page: '+JSON.stringify(afterReloadState));
    await page.setViewportSize({width:390,height:844});
    const mobileLibrary=await page.evaluate(()=>({viewport:document.documentElement.clientWidth,scrollWidth:document.documentElement.scrollWidth,pageWidth:document.querySelector('.memorized-library-page')?.getBoundingClientRect().width,searchVisible:!!document.querySelector('#memorizedWordSearch'),toolbarVisible:!!document.querySelector('.memorized-list-toolbar')}));
    if(mobileLibrary.scrollWidth>mobileLibrary.viewport+1||!mobileLibrary.searchVisible||!mobileLibrary.toolbarVisible)throw new Error('Memorized library has a mobile layout/overflow issue: '+JSON.stringify(mobileLibrary));
    await page.setViewportSize({width:1365,height:900});
    await page.locator('#memorizedWordSearch').fill(memorizedSeed.record.fa);
    await page.waitForFunction(value=>document.querySelector('#memorizedWordResults')?.textContent.includes(value),memorizedSeed.record.fa);
    await page.locator('[data-memorized-practice]').click();
    await page.waitForFunction(()=>location.hash==='#/learning',{timeout:30000});
    await page.waitForSelector('.learning-question #learningAnswer',{timeout:90000});
    const practicedIdentity=await page.locator('.learning-question').getAttribute('data-current-canonical-id');
    if(practicedIdentity!==memorizedSeed.identity)throw new Error('Practise from memorized list did not open the exact saved word');
    await page.locator('#learningMemorized').click();
    await page.waitForSelector('[data-memorized-remove]');
    await page.locator('[data-memorized-remove]').click();
    const removed=await page.evaluate(()=>JSON.parse(localStorage.getItem('vocab_memorized_words_v1')||'[]').length);
    if(removed!==0)throw new Error('Removing a memorized word did not update persistent storage');

    // The existing flashcard bookmark (persian_done_v1) is the original source
    // of memorized status; Flashcards must open the same shared memorized route.
    await page.evaluate(() => window.ensureAllTermsLoaded());
    await page.evaluate(() => window.gotoTab('cards'));
    await page.waitForSelector('#dn');
    await page.locator('#dn').click();
    const legacyBookmark = await page.evaluate(() => {
      const ids=JSON.parse(localStorage.getItem('persian_done_v1')||'[]');
      return {ids,record:window.__getAllVocabRows().find(row=>ids.includes(row.id))};
    });
    if(!legacyBookmark.ids.length||!legacyBookmark.record)throw new Error('Flashcard memorized action did not save its original progress key');
    await page.locator('#viewMemorized').click();
    await page.waitForFunction(()=>location.hash==='#/memorized',{timeout:30000});
    await page.waitForSelector('#memorizedWordResults',{timeout:30000});
    const flashcardList = await page.evaluate(() => ({
      count:document.querySelectorAll('#memorizedWordResults [data-memorized-card]').length,
      word:document.querySelector('#memorizedWordResults .memorized-word-fa')?.textContent||'',
      term:document.querySelector('#memorizedWordResults .memorized-word-card-top')?.textContent||'',
      title:document.querySelector('.memorized-words-list h3')?.textContent||''
    }));
    if(flashcardList.count!==1||flashcardList.word!==legacyBookmark.record.fa||!flashcardList.term.includes('TERM 03')||!flashcardList.title.includes('Memorized words')) {
      throw new Error('Flashcards did not open the shared memorized words list: '+JSON.stringify(flashcardList));
    }
    const learningRoute=new URL(base.toString());learningRoute.searchParams.set('memorized-sync-test','1');
    await page.goto(learningRoute.toString(),{waitUntil:'load',timeout:120000});
    await page.waitForSelector('.learning-question #learningAnswer',{timeout:90000});
    await page.locator('#learningMemorized').click();
    await page.waitForSelector('#memorizedWordResults [data-memorized-remove]');
    const syncedLegacy = await page.evaluate(expected => ({
      visible:[...document.querySelectorAll('#memorizedWordResults .fa')].some(node=>node.textContent===expected),
      doneIds:window.__getDoneIds()
    }),legacyBookmark.record.fa);
    if(!syncedLegacy.visible||!syncedLegacy.doneIds.includes(legacyBookmark.record.id)) {
      throw new Error('Legacy flashcard memorized words were not included in Learning School: '+JSON.stringify(syncedLegacy));
    }
    await page.locator('[data-memorized-remove]').click();
    const legacyRemoved=await page.evaluate(()=>JSON.parse(localStorage.getItem('persian_done_v1')||'[]').length);
    if(legacyRemoved!==0)throw new Error('Removing a legacy memorized word did not clear the original flashcard progress flag');
    console.log('PASS: existing flashcard bookmarks have a visible list and stay synchronized with Learning School');

    await page.locator("#closeMemorizedWords").click();
    await page.waitForSelector(".learning-question #learningAnswer");
    // The global filters are kept together and the memorized-only/hide filters
    // affect the active practice queue rather than navigating to another view.
    const filterLayout = await page.evaluate(() => ({
      controls: ['#learningTerm','#learningDifficulty','#learningSpelling','#learningMemorizedFilter'].filter(selector=>!!document.querySelector(selector)).length,
      spellingPriorityGrouped: document.querySelector('#imlaFilterControls')?.parentElement?.classList.contains('learning-filterbar')===true,
      soundFilterLabel: document.querySelector('#learningSpelling option[value="sound"]')?.textContent||'',
      gridColumns: getComputedStyle(document.querySelector('.learning-filterbar')).gridTemplateColumns,
      width: document.documentElement.scrollWidth,
      viewport: window.innerWidth
    }));
    if(filterLayout.controls!==4||!filterLayout.spellingPriorityGrouped||!filterLayout.soundFilterLabel.includes('near-sound')||filterLayout.width>filterLayout.viewport+1) {
      throw new Error('Unified Learning School filter bar is incomplete or overflows: '+JSON.stringify(filterLayout));
    }
    const attributeCoverage = await page.evaluate(() => {
      const rows=(window.LEARNING_SCHOOL_DATA?.rows||[]).filter(row=>window.VocabImla?.eligible?.(row,{}));
      const profiles=rows.map(row=>window.__getLearningSchoolFilterAttributes(row));
      return {
        eligible:rows.length,
        sound:profiles.filter(item=>item.hasSoundFamily).length,
        visual:profiles.filter(item=>item.hasVisualFamily).length,
        unclassified:profiles.filter(item=>!item.hasSoundFamily&&!item.hasVisualFamily).length,
        diagnostics:window.__getLearningSchoolFilterDiagnostics?.()||null,
        summary:document.querySelector('#learningFilterSummary')?.textContent||''
      };
    });
    if(!attributeCoverage.eligible||!attributeCoverage.sound||!attributeCoverage.visual||
       !attributeCoverage.diagnostics||!attributeCoverage.summary.includes('Showing')) {
      throw new Error('Learning School vocabulary rows are missing derived filter attributes or live coverage counts: '+JSON.stringify(attributeCoverage));
    }
    for (const [filter, attribute] of [['sound','hasSoundFamily'],['visual','hasVisualFamily']]) {
      await page.locator('#learningSpelling').selectOption(filter);
      await page.waitForFunction(key=>document.querySelector('.learning-question')?.dataset[key]==='true',attribute);
      const active=await page.locator('.learning-question').getAttribute('data-'+(filter==='sound'?'has-sound-family':'has-visual-family'));
      if(active!=='true')throw new Error('Spelling filter '+filter+' selected a card without its matching derived attribute');
    }
    await page.locator('#learningSpelling').selectOption('all');
    for (const term of ['1','2','3']) {
      await page.locator('#learningTerm').selectOption(term);
      await page.waitForFunction(value=>document.querySelector('.learning-question')?.dataset.learningTerm===value,term);
    }
    await page.locator('#learningTerm').selectOption('all');
    const difficultySeeds = await page.evaluate(() => {
      const rows=(window.LEARNING_SCHOOL_DATA?.rows||[]).filter(row=>window.VocabImla?.eligible?.(row,{}));
      const easy=rows[0],easyId=easy?window.VocabLearningManifest.identityForRow(easy):'',hard=rows.find(row=>row.id!==easy?.id&&window.VocabLearningManifest.identityForRow(row)!==easyId);
      if(!easy||!hard)throw new Error('Need two Imla-eligible rows to exercise difficulty filters');
      const now=Date.now(),events=[];
      for(let i=0;i<3;i++)events.push({itemId:window.VocabLearningManifest.identityForRow(easy),legacyId:easy.id,modeId:'imla',occurredAt:new Date(now-(3-i)*86400000).toISOString(),correct:true,errorTypes:[],hintsUsed:0});
      for(let i=0;i<2;i++)events.push({itemId:window.VocabLearningManifest.identityForRow(hard),legacyId:hard.id,modeId:'imla',occurredAt:new Date(now-(2-i)*3600000).toISOString(),correct:false,errorTypes:['substitution'],hintsUsed:0});
      localStorage.setItem('vocab_learning_attempts_v1',JSON.stringify(events));
      return {easy:easy.id,hard:hard.id};
    });
    await page.reload({waitUntil:'load',timeout:120000});
    await page.waitForSelector('.learning-question #learningAnswer',{timeout:90000});
    for (const level of ['easy','hard','medium']) {
      await page.locator('#learningDifficulty').selectOption(level);
      await page.waitForFunction(value=>document.querySelector('.learning-question')?.dataset.learningDifficulty===value,level);
    }
    await page.locator('#learningDifficulty').selectOption('all');
    console.log('PASS: Term, sound-family, visual-family and history-derived difficulty filters select matching cards across all three terms; coverage counts are visible');
    const filterSeed = await page.evaluate(() => {
      const question=document.querySelector('.learning-question'),button=document.querySelector('#learningMarkMemorized');
      if(!question||!button)throw new Error('Could not locate the current practice item and its memorized control');
      const id=String(question.dataset.currentLegacyId);
      if(button.getAttribute('aria-pressed')!=='true')button.click();
      const row=window.LEARNING_SCHOOL_DATA.rows.find(item=>String(item.id)===id);
      return {id,itemId:row?window.VocabLearningManifest.identityForRow(row):''};
    });
    await page.locator('#learningMemorizedFilter').selectOption('only');
    await page.waitForFunction(expected=>document.querySelector('.learning-question')?.dataset.currentLegacyId===expected,filterSeed.id);
    await page.locator('#learningMemorizedFilter').selectOption('hide');
    await page.waitForFunction(expected=>document.querySelector('.learning-question')?.dataset.currentLegacyId!==expected,filterSeed.id);
    await page.locator('#learningMemorizedFilter').selectOption('all');
    console.log('PASS: term, difficulty, spelling and memorized filters share one responsive toolbar; memorized-only and hide filters change the active queue');

    // Bulk selection and clear-all only remove memorized flags, never vocabulary
    // rows or practice history. Confirm and cancel paths are both exercised.
    const bulkSeed = await page.evaluate(excludeId => {
      const rows=window.LEARNING_SCHOOL_DATA.rows.filter(row=>row.fa&&String(row.id)!==excludeId).slice(0,2);
      for(const row of rows){
        const itemId=window.VocabLearningManifest.identityForRow(row);
        window.VocabMemorizedWords.mark({itemId,legacyId:String(row.id),fa:String(row.fa),en:String(row.en||''),bk:Number(row.bk),ch:Number(row.ch)});
        window.__setDoneId(row.id,true);
      }
      return rows.map(row=>String(row.id));
    },filterSeed.id);
    await page.locator('#learningMemorized').click();
    await page.waitForSelector('#memorizedSelectAll');
    const visibleMemorizedCount=await page.locator('#memorizedWordResults .memorized-word-entry').count();
    if(visibleMemorizedCount<3)throw new Error('Expected the seeded memorized words to be visible before bulk selection: '+visibleMemorizedCount);
    await page.locator('#memorizedSelectAll').check();
    const selectedCount=await page.locator('#memorizedSelectionCount').textContent();
    if(!selectedCount.includes(visibleMemorizedCount+' selected'))throw new Error('Select all did not select every visible memorized word: '+JSON.stringify({selectedCount,visibleMemorizedCount}));
    page.once('dialog',dialog=>dialog.accept());
    await page.locator('#memorizedRemoveSelected').click();
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('vocab_memorized_words_v1')||'[]').length===0);
    const afterBulk=await page.evaluate(()=>({memorized:JSON.parse(localStorage.getItem('vocab_memorized_words_v1')||'[]').length,legacy:JSON.parse(localStorage.getItem('persian_done_v1')||'[]').length}));
    if(afterBulk.memorized!==0||afterBulk.legacy!==0)throw new Error('Bulk removal did not synchronize both memorized stores: '+JSON.stringify(afterBulk));

    await page.evaluate(ids=>{
      const rows=window.LEARNING_SCHOOL_DATA.rows.filter(row=>ids.includes(String(row.id)));
      const row=rows[0],itemId=window.VocabLearningManifest.identityForRow(row);
      window.VocabMemorizedWords.mark({itemId,legacyId:String(row.id),fa:String(row.fa),en:String(row.en||''),bk:Number(row.bk),ch:Number(row.ch)});
      window.__setDoneId(row.id,true);
    },bulkSeed);
    await page.reload({waitUntil:'load',timeout:120000});
    await page.waitForSelector('.memorized-library-page',{timeout:90000});
    await page.waitForSelector('#memorizedRemoveAll');
    page.once('dialog',dialog=>dialog.dismiss());
    await page.locator('#memorizedRemoveAll').click();
    const afterCancel=await page.evaluate(()=>JSON.parse(localStorage.getItem('vocab_memorized_words_v1')||'[]').length);
    if(afterCancel!==1)throw new Error('Cancelling clear-all unexpectedly removed memorized words');
    page.once('dialog',dialog=>dialog.accept());
    await page.locator('#memorizedRemoveAll').click();
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('vocab_memorized_words_v1')||'[]').length===0);
    const afterClearAll=await page.evaluate(()=>({memorized:JSON.parse(localStorage.getItem('vocab_memorized_words_v1')||'[]').length,legacy:JSON.parse(localStorage.getItem('persian_done_v1')||'[]').length}));
    if(afterClearAll.memorized!==0||afterClearAll.legacy!==0)throw new Error('Clear-all did not remove only memorized flags from both stores: '+JSON.stringify(afterClearAll));
    console.log('PASS: select-all, remove-selected, clear-all confirmation/cancellation and legacy bookmark synchronization');


    console.log('PASS: memorized words can be marked explicitly, searched, reopened for practice, survive reload and be removed');


    // Measure the same click-to-first-exercise path on a mobile viewport
    // with the same 3G-like network and 4x CPU throttling used by the site baseline.
    const mobileContext = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
      serviceWorkers: 'block'
    });
    const mobilePage = await mobileContext.newPage();
    mobilePage.on('pageerror', error => errors.push('mobile: ' + String(error)));
    const mobileBase = new URL(base.toString());
    mobileBase.searchParams.set('learning-school-test', 'mobile-' + (process.env.GITHUB_RUN_ID || 'local'));
    const mobileCdp = await mobileContext.newCDPSession(mobilePage);
    await mobileCdp.send('Network.enable');
    await mobileCdp.send('Network.emulateNetworkConditions', {
      offline: false,
      latency: 150,
      downloadThroughput: 200 * 1024,
      uploadThroughput: 75 * 1024,
      connectionType: 'cellular3g'
    });
    await mobileCdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
    await mobileCdp.send('Network.clearBrowserCache');
    await mobilePage.goto(mobileBase.toString(), { waitUntil: 'load', timeout: 120000 });
    await mobilePage.waitForSelector('.learning-question #learningAnswer', { timeout: 90000 });
    const mobileStartup = await mobilePage.evaluate(() => ({
      dataReady: performance.getEntriesByName('vocab-learning-school-data-ready')[0]?.startTime ?? null,
      coreReady: performance.getEntriesByName('vocab-learning-school-core-ready')[0]?.startTime ?? null,
      firstExercise: performance.getEntriesByName('vocab-learning-school-first-exercise')[0]?.startTime ?? null,
      loadedTerms: window.getLoadedTermNumbers?.() || [],
      rows: window.LEARNING_SCHOOL_DATA?.rows?.length || 0,
      semanticFlags: [window.TERM01_SEMANTICS_READY, window.TERM02_SEMANTICS_READY, window.TERM03_SEMANTICS_READY],
      semanticRequests: performance.getEntriesByType('resource')
        .filter(entry => /learning-school-meanings|semantic-meanings|term01-semantic|term02-(?:core|additional)-semantics|term03-additional-semantics/.test(entry.name))
        .map(entry => new URL(entry.name).pathname.split('/').pop())
    }));
    if (mobileStartup.dataReady == null || mobileStartup.coreReady == null || mobileStartup.firstExercise == null || mobileStartup.firstExercise < mobileStartup.coreReady) {
      throw new Error('Mobile first exercise did not follow Learning School core readiness: ' + JSON.stringify(mobileStartup));
    }
    if (mobileStartup.loadedTerms.length !== 0 || mobileStartup.rows < 3000 || mobileStartup.semanticFlags.some(Boolean) || mobileStartup.semanticRequests.length) {
      throw new Error('Mobile Learning School loaded optional semantics before the first exercise: ' + JSON.stringify(mobileStartup));
    }
    console.log('Learning School mobile 3G/4x timing: core ready ' + Math.round(mobileStartup.coreReady) + ' ms; first exercise ' + Math.round(mobileStartup.firstExercise) + ' ms; queue/render after core ' + Math.max(0, Math.round(mobileStartup.firstExercise - mobileStartup.coreReady)) + ' ms');
    console.log('PASS: mobile first exercise appears from the static index without full term or semantic bundles');

    await mobilePage.locator('[data-mode="letter-sequence"]').click();
    await mobilePage.waitForSelector('.letter-sequence-tiles [data-sequence-tile]', { timeout: 30000 });
    const mobileSequence = await mobilePage.evaluate(() => ({
      width: document.documentElement.scrollWidth,
      viewport: window.innerWidth,
      tiles: document.querySelectorAll('.letter-sequence-tiles [data-sequence-tile]').length,
      actionbar: !!document.querySelector('.learning-actionbar')
    }));
    if (mobileSequence.width > mobileSequence.viewport + 1 || mobileSequence.tiles < 3 || !mobileSequence.actionbar) {
      throw new Error('Mobile Letter Sequence layout overflows or is incomplete: ' + JSON.stringify(mobileSequence));
    }
    await mobilePage.locator('[data-mode="reverse-meaning"]').click();
    await mobilePage.waitForSelector('.learning-question #learningAnswer[dir="rtl"]', { timeout: 30000 });
    const mobileReverse = await mobilePage.evaluate(() => ({
      cue: document.querySelector('.learning-meaning')?.textContent?.trim() || '',
      answerDirection: document.querySelector('#learningAnswer')?.dir,
      width: document.documentElement.scrollWidth,
      viewport: window.innerWidth
    }));
    if (!mobileReverse.cue || mobileReverse.answerDirection !== 'rtl' || mobileReverse.width > mobileReverse.viewport + 1) {
      throw new Error('Mobile reverse retrieval is incomplete or overflows: ' + JSON.stringify(mobileReverse));
    }
    console.log('PASS: new Letter Sequence and reverse retrieval modes render without mobile horizontal overflow');
    await mobileCdp.detach();
    await mobileContext.close();

    if (errors.length) throw new Error('Browser page errors: ' + errors.join(' | '));
    console.log('Learning School desktop and mobile cold-start browser tests passed.');
  } finally {
    await browser.close();
  }
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
