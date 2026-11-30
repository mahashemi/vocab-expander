#!/usr/bin/env node
"use strict";
const assert=require("node:assert/strict");
global.window={LEARNING_SCHOOL_DATA:{rows:[
 {fa:"صبر",en:"patience",xf:"او با صبر منتظر ماند.",bk:1,ch:1,id:"1|1|صبر"},
 {fa:"سیر",en:"garlic",xf:"سیر را خرد کرد.",bk:1,ch:2,id:"1|2|سیر"},
 {fa:"ثواب",en:"spiritual reward",bk:2,ch:1,id:"2|1|ثواب"},
 {fa:"ذکر",en:"remembrance",bk:2,ch:2,id:"2|2|ذکر"},
 {fa:"ضرب",en:" ضرب / ضربه",bk:2,ch:3,id:"2|3|ضرب"},
 {fa:"ظلم",en:"injustice",bk:3,ch:1,id:"3|1|ظلم"},
 {fa:"زبان",en:"language",bk:1,ch:3,id:"1|3|زبان"},
 {fa:"تاریخ",en:"history",bk:1,ch:4,id:"1|4|تاریخ"},
 {fa:"طبیب",en:"doctor",bk:2,ch:4,id:"2|4|طبیب"},
 {fa:"حقیقت",en:"truth",bk:2,ch:5,id:"2|5|حقیقت"},
 {fa:"هوا",en:"weather",bk:1,ch:5,id:"1|5|هوا"},
 {fa:"قلب",en:"heart",bk:3,ch:2,id:"3|2|قلب"},
 {fa:"غذا",en:"food",bk:3,ch:3,id:"3|3|غذا"},
 {fa:"پدر",en:"father",bk:1,ch:6,id:"1|6|پدر"},
 {fa:"جنگ",en:"war",bk:1,ch:7,id:"1|7|جنگ"},
 {fa:"چشم",en:"eye",bk:1,ch:8,id:"1|8|چشم"},
 {fa:"خوب",en:"good",bk:1,ch:9,id:"1|9|خوب"},
 {fa:"دست",en:"hand",bk:1,ch:10,id:"1|10|دست"},
 {fa:"ذهن",en:"mind",bk:2,ch:6,id:"2|6|ذهن"},
 {fa:"روز",en:"day",bk:1,ch:11,id:"1|11|روز"},
 {fa:"زرد",en:"yellow",bk:1,ch:12,id:"1|12|زرد"},
 {fa:"ژاله",en:"dew",bk:2,ch:7,id:"2|7|ژاله"},
 {fa:"سلام",en:"hello",bk:1,ch:13,id:"1|13|سلام"},
 {fa:"شیر",en:"milk",bk:1,ch:14,id:"1|14|شیر"},
 {fa:"صدا",en:"sound",bk:1,ch:15,id:"1|15|صدا"},
 {fa:"طلا",en:"gold",bk:2,ch:8,id:"2|8|طلا"},
 {fa:"ظهر",en:"noon",bk:2,ch:9,id:"2|9|ظهر"},
 {fa:"علم",en:"knowledge",bk:2,ch:10,id:"2|10|علم"},
 {fa:"کار",en:"work",bk:1,ch:16,id:"1|16|کار"},
 {fa:"گلاب",en:"rosewater",bk:2,ch:11,id:"2|11|گلاب"},
 {fa:"خانه",en:"house",acceptedForms:["خانۀ"],bk:1,ch:17,id:"1|17|خانه"},
 {fa:"از طرف",en:"on behalf of",xf:"نامه از طرف او رسید.",bk:3,ch:4,id:"3|4|از طرف"}
]}};
require("../website/learning/imla-school.js");
const mode=window.VocabImlaSchool;
assert.equal(mode.groups.filter(g=>g.kind==="same-sound").length,4);
assert.ok(mode.groups.some(g=>g.id==="q-gh"&&g.kind==="near-sound"));
assert.ok(mode.groups.some(g=>g.id==="sin-shin"&&g.kind==="visual"));
assert.equal(mode.eligible({fa:"صبر",en:"patience"}),true);
assert.equal(mode.eligible({fa:"در نتیجه",en:"as a result"}),true,"source-attested phrases are eligible for shared spelling practice");
assert.equal(mode.eligible({fa:"کتاب"}),false,"items without a reliable meaning are excluded");
assert.equal(mode.getFilter(),"sound","sound-based spelling is the default learning priority");
assert.equal(mode.eligible({fa:"پدر",en:"father"}),false,"visual-only families are excluded from the default sound-first queue");
mode.setFilter("visual");
assert.equal(mode.eligible({fa:"پدر",en:"father"}),true,"learners can switch to visual-shape practice");
assert.equal(mode.eligible({fa:"قانون",en:"law"}),false,"visual-only mode excludes items with no visual-family letters");
mode.setFilter("both");
assert.equal(mode.eligible({fa:"صبر",en:"patience"}),true);
assert.equal(mode.eligible({fa:"پدر",en:"father"}),true);
assert.ok(mode.priority({fa:"صبر"})<mode.priority({fa:"پدر"}),"both mode ranks sound families before visual-only families");
mode.setFilter("visual");
assert.equal(mode.priority({fa:"صبر"}),mode.priority({fa:"پدر"}),"visual-only mode must not retain hidden sound-first ranking for words that also match a sound family");
mode.setFilter("sound");
const item={fa:"صبر",en:"patience",acceptedForms:["صبّر"],xf:"او با صبر منتظر ماند."};
const house={fa:"خانه",en:"house",acceptedForms:["خانۀ"]};
assert.equal(mode.validate(house,"خانۀ",{accepted:[house.fa,...house.acceptedForms],type:"reconstruct"}).correct,true,"explicitly recorded legitimate spelling variants are accepted");
assert.equal(mode.validate(item,"سبر",{accepted:[item.fa],type:"reconstruct"}).correct,false);
const seen=new Set();
let discrimination=null,missing=null,reconstruction=null,sentence=null;
for(let i=0;i<60;i++){
 const p=mode.createPrompt(item);
 seen.add(p.group.kind);
 if(p.type==="discriminate")discrimination=p;
 if(p.type==="missing")missing=p;
 if(p.type==="reconstruct")reconstruction=p;
 if(p.type==="sentence")sentence=p;
}
assert.ok(seen.has("same-sound")||seen.has("near-sound"),"default spelling practice selects sound-based families before visual families");
assert.ok(discrimination&&discrimination.choices.length>=2,"discrimination provides at least two grounded vocabulary options");
assert.equal(discrimination.choices.filter(x=>x.correct).length,1,"discrimination has exactly one defensible answer");
assert.ok(missing&&missing.pattern.includes("＿")&&missing.tiles.includes(missing.missing),"missing-letter challenge includes the correct tile");
assert.ok(reconstruction&&reconstruction.tiles.length>1,"full-word reconstruction supplies letter tiles");
const phrase={fa:"از طرف",en:"on behalf of",xf:"نامه از طرف او رسید."};
let phraseReconstruction=null;
for(let i=0;i<30&&!phraseReconstruction;i++){const p=mode.createPrompt(phrase);if(p.type==="reconstruct")phraseReconstruction=p}
assert.ok(phraseReconstruction&&phraseReconstruction.tiles.some(tile=>tile.ch===" "),"phrase reconstruction preserves word boundaries");
assert.equal(mode.validate(phrase,"از طرف",phraseReconstruction).correct,true);
assert.ok(sentence&&sentence.sentence.includes("＿"),"sentence completion only uses a source example containing the target");
assert.equal(sentence?.example,item.xf,"spelling sentence context uses the Persian source example, not its English translation");
assert.equal(mode.validate(item,item.fa,discrimination).correct,true);
assert.equal(mode.validate(item,missing.missing,missing).correct,true);
assert.equal(mode.validate(item,item.fa,reconstruction).correct,true);
console.log("PASS: shared Persian spelling taxonomy, source-grounded choices, missing letters, reconstruction, verified-example sentence completion and accepted variants");
