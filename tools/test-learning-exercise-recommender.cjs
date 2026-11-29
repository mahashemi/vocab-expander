#!/usr/bin/env node
"use strict";
const assert=require("node:assert/strict");
require("../website/learning/exercise-recommender.js");
const now=Date.parse("2026-11-29T12:00:00Z");
const event=(mode,correct,days=0,errorTypes=[],hintsUsed=0)=>({modeId:mode,correct,occurredAt:new Date(now-days*86400000).toISOString(),errorTypes,hintsUsed});
const eligible=["imla","imla-school","skip-gram","meaning-recall-en","meaning-recall-ar"];
const empty=VocabLearningExerciseRecommender.recommend({fa:"کتاب"},[],eligible);
assert.equal(empty.modeId,"imla-school");
assert.equal(VocabLearningExerciseRecommender.recommend({},[],[]),null);
const spelling=VocabLearningExerciseRecommender.recommend({fa:"کتاب"},[event("imla",false,0,["substitution"])],eligible);
assert.equal(spelling.modeId,"imla-school");
assert.match(spelling.reason,/spelling|letter/i);
const english=VocabLearningExerciseRecommender.recommend({},[event("meaning-recall-en",false,2),event("meaning-recall-en",false,0)],eligible);
assert.equal(english.modeId,"meaning-recall-en");
const arabic=VocabLearningExerciseRecommender.recommend({},[event("meaning-recall-ar",false,2),event("meaning-recall-ar",false,0)],eligible);
assert.equal(arabic.modeId,"meaning-recall-ar");
const skip=VocabLearningExerciseRecommender.recommend({},[event("skip-gram",false,2),event("skip-gram",true,0,[],1)],eligible);
assert.equal(skip.modeId,"skip-gram");
const weakest=VocabLearningExerciseRecommender.recommend({},[
 event("imla",true,3),event("imla",true,2),
 event("skip-gram",false,3),event("skip-gram",true,2),event("skip-gram",false,0)
],["imla","skip-gram"]);
assert.equal(weakest.modeId,"skip-gram");
const noIneligible=VocabLearningExerciseRecommender.recommend({},[event("meaning-recall-en",false,2),event("meaning-recall-en",false,0)],["imla"]);
assert.equal(noIneligible.modeId,"imla");
assert.ok(noIneligible.evidence.eligibleModes.includes("imla"));
console.log("PASS: deterministic, eligibility-safe exercise recommendations for spelling, reconstruction and meaning retrieval");
