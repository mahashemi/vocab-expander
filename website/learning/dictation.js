(function(root){
 "use strict";
 const FAMILIES=[
  {id:"s",letters:["س","ص","ث"],kind:"same-sound",weight:1,label:"س / ص / ث"},
  {id:"z",letters:["ز","ذ","ض","ظ"],kind:"same-sound",weight:1,label:"ز / ذ / ض / ظ"},
  {id:"t",letters:["ت","ط"],kind:"same-sound",weight:1,label:"ت / ط"},
  {id:"h",letters:["ح","ه"],kind:"same-sound",weight:1,label:"ح / ه"},
  {id:"q",letters:["ق","غ"],kind:"near-sound",weight:.45,label:"ق / غ"}
 ];
 const norm=s=>String(s||"").normalize("NFC").replace(/[يى]/g,"ی").replace(/ك/g,"ک").replace(/[\u064b-\u065f\u0670\u0640]/g,"").replace(/[\u200c\u200d\s]+/g," ").trim();
 function analyse(word){
  const text=norm(word),families=[];
  let exactLetters=0,nearLetters=0;
  for(const family of FAMILIES){
   const count=Array.from(text).filter(ch=>family.letters.includes(ch)).length;
   if(count){families.push({...family,count});if(family.kind==="same-sound")exactLetters+=count;else nearLetters+=count;}
  }
  const exactFamilies=families.filter(x=>x.kind==="same-sound").length;
  const multi=exactFamilies>=2;
  const score=exactLetters*1.6+Math.max(0,exactFamilies-1)*3+nearLetters*.6;
  return {families,exactFamilies,exactLetters,nearLetters,multi,score};
 }
 function eligible(row){
  const word=String(row?.fa||"").trim(),meaning=String(row?.en||row?.sem?.enMeaning||"").trim();
  return !!(word&&!/[\s\u200c]/.test(word)&&meaning&&analyse(word).score>0);
 }
 function select(rows,count,random=Math.random){
  const unique=new Map();
  for(const row of Array.isArray(rows)?rows:[]){
   if(!eligible(row))continue;
   const key=norm(row.fa);
   if(!unique.has(key)||String(row.en||"").length>String(unique.get(key).en||"").length)unique.set(key,row);
  }
  const pool=[...unique.values()].map(row=>({row,analysis:analyse(row.fa)}));
  const chosen=[];
  while(pool.length&&chosen.length<count){
   const weights=pool.map(x=>1+Math.pow(x.analysis.score,2)*(x.analysis.multi?2.2:1));
   const total=weights.reduce((a,b)=>a+b,0);
   let target=Math.max(0,Math.min(.999999999,Number(random())||0))*total,index=0;
   while(index<weights.length-1&&target>=weights[index])target-=weights[index++];
   chosen.push(pool.splice(index,1)[0]);
  }
  return chosen;
 }
 function findPersianVoice(voices){
  const list=Array.isArray(voices)?voices:[];
  return list.find(v=>/^fa(?:-|$)/i.test(v.lang||""))||null;
 }
 root.VocabDictation=Object.freeze({families:FAMILIES,analyse,eligible,select,findPersianVoice});
})(typeof window!=="undefined"?window:globalThis);
