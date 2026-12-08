#!/usr/bin/env node
"use strict";
const assert=require("node:assert/strict");
const vm=require("node:vm");
const fs=require("node:fs");
const path=require("node:path");
const source=fs.readFileSync(path.join(__dirname,"../website/learning/dictation.js"),"utf8");
const context={window:{}};
vm.runInNewContext(source,context);
const api=context.window.VocabDictation;
assert.ok(api,"dictation selector exports its API");
const words=[
 {fa:"استثنایی",en:"exceptional"},
 {fa:"ضرورت",en:"necessity"},
 {fa:"حقیقت",en:"truth"},
 {fa:"طبیعت",en:"nature"},
 {fa:"کتاب",en:"book"},
 {fa:"خانه",en:"house"},
 {fa:"پدر",en:"father"},
 {fa:"صدا",en:"sound"}
];
const ranked=words.map(row=>({row,score:api.analyse(row.fa).score,multi:api.analyse(row.fa).multi}));
assert.ok(ranked.find(x=>x.row.fa==="استثنایی").score>ranked.find(x=>x.row.fa==="کتاب").score,"multi-family word outranks a single-family word");
assert.equal(api.analyse("استثنایی").exactFamilies,2,"counts distinct same-sound families");
assert.equal(api.analyse("حقیقت").families.find(x=>x.id==="q").kind,"near-sound","qaf/ghayn remains dialect-sensitive rather than exact homophone");
assert.equal(api.eligible({fa:"کتاب",en:"book"}),true);
assert.equal(api.eligible({fa:"در نتیجه",en:"as a result"}),false,"dictation targets single words");
assert.equal(api.eligible({fa:"کتاب"}),false,"items without a reliable meaning are excluded");
const sequence=[.42,.12,.87,.23,.69,.31,.52,.08,.74,.19];
let cursor=0;
const selected=api.select(words,6,()=>sequence[cursor++%sequence.length]);
assert.equal(selected.length,6);
assert.equal(new Set(selected.map(x=>x.row.fa)).size,6,"one session never repeats a word");
assert.ok(selected.some(x=>x.analysis.multi),"weighted sample includes multi-family words");
const empty=api.select([{fa:"پدر",en:"father"}],10,()=>.5);
assert.equal(empty.length,0,"no target-family word means no false dictation item");
assert.equal(api.findPersianVoice([{name:"English",lang:"en-US"},{name:"Persian",lang:"fa-IR"}]).name,"Persian");
assert.equal(api.findPersianVoice([{name:"English",lang:"en-US"}]),null,"missing Persian voice is reported rather than silently misidentified");
console.log("PASS: weighted dictation families, multi-family priority, no-repeat sessions, eligibility and Persian voice detection");
