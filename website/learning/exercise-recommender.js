(function(root){
 "use strict";
 const ORDER=["imla-school","imla","skip-gram","meaning-recall-en","meaning-recall-ar"];
 const SPELLING_ERRORS=new Set(["omission","insertion","substitution","transposition","spacing-or-zwnj"]);
 const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
 function recommend(item,events,eligibleModes){
  const eligible=new Set((Array.isArray(eligibleModes)?eligibleModes:[]).map(value=>String(typeof value==="string"?value:value?.id||"")).filter(Boolean));
  const sorted=(Array.isArray(events)?events:[]).filter(event=>event&&typeof event==="object"&&Number.isFinite(Date.parse(event.occurredAt||""))).slice().sort((a,b)=>Date.parse(a.occurredAt)-Date.parse(b.occurredAt));
  if(!eligible.size)return null;
  const byMode=new Map();
  for(const event of sorted){
   const id=String(event.modeId||"");
   if(!id)continue;
   if(!byMode.has(id))byMode.set(id,[]);
   byMode.get(id).push(event);
  }
  const latest=sorted[sorted.length-1]||null;
  if(latest&&!latest.correct&&["imla","imla-school"].includes(String(latest.modeId||""))){
   const errors=(latest.errorTypes||[]).map(String);
   if(errors.some(type=>SPELLING_ERRORS.has(type))&&eligible.has("imla-school")){
    return {modeId:"imla-school",reason:"Your latest answer showed a spelling or letter-placement difficulty. Spelling School practises sound families, letter shapes and meaning together.",evidence:{sourceMode:latest.modeId,errorTypes:errors,attempts:(byMode.get(String(latest.modeId))||[]).length}};
   }
  }
  for(const id of ["meaning-recall-en","meaning-recall-ar"]){
   const attempts=byMode.get(id)||[];
   if(eligible.has(id)&&attempts.length>=2){
    const accuracy=attempts.filter(event=>event.correct===true).length/attempts.length;
    if(accuracy<0.7)return {modeId:id,reason:"Meaning retrieval in this language has been difficult. A short focused recall round can strengthen the connection.",evidence:{attempts:attempts.length,accuracy:Math.round(accuracy*100)}};
   }
  }
  const skip=byMode.get("skip-gram")||[];
  if(eligible.has("skip-gram")&&skip.length>=2){
   const accuracy=skip.filter(event=>event.correct===true).length/skip.length;
   const hintRate=skip.filter(event=>Number(event.hintsUsed||0)>0).length/skip.length;
   if(accuracy<0.7||hintRate>=0.5)return {modeId:"skip-gram",reason:"Rebuilding a partially hidden word gives another route to practise its letter sequence.",evidence:{attempts:skip.length,accuracy:Math.round(accuracy*100),hintRate:Math.round(hintRate*100)}};
  }
  const measured=[...eligible].map(id=>{
   const attempts=byMode.get(id)||[];
   return {id,attempts:attempts.length,accuracy:attempts.length?attempts.filter(event=>event.correct===true).length/attempts.length:null};
  }).filter(value=>value.attempts>=2);
  if(measured.length){
   measured.sort((a,b)=>(a.accuracy??1)-(b.accuracy??1)||ORDER.indexOf(a.id)-ORDER.indexOf(b.id)||a.id.localeCompare(b.id));
   const weakest=measured[0];
   return {modeId:weakest.id,reason:"This is currently your least accurate practised mode for this item. Repeating it will target the weakest observed skill.",evidence:{attempts:weakest.attempts,accuracy:Math.round(weakest.accuracy*100)}};
  }
  const modeId=ORDER.find(id=>eligible.has(id))||[...eligible].sort()[0];
  return {modeId,reason:"This item has little or no practice history. Start with a source-grounded activity, then the recommendation will adapt to your answers.",evidence:{attempts:sorted.length,eligibleModes:[...eligible]}};
 }
 root.VocabLearningExerciseRecommender=Object.freeze({recommend});
})(typeof window!=="undefined"?window:globalThis);
