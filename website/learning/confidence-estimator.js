(function(root){
 "use strict";
 const DAY=86400000,WINDOW=5;
 const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
 function evaluate(events,now=Date.now()){
  const sorted=(Array.isArray(events)?events:[])
   .filter(event=>event&&typeof event==="object"&&Number.isFinite(Date.parse(event.occurredAt||"")))
   .slice().sort((a,b)=>Date.parse(a.occurredAt)-Date.parse(b.occurredAt));
  const attempts=sorted.length;
  if(!attempts)return {confidence:0,status:"new",attempts:0,independentCorrect:0,modeCount:0,spanDays:0,streak:0,reasons:["No practice attempts yet."],provisionallySecure:false};
  const recent=sorted.slice(-WINDOW);
  const weighted=recent.reduce((sum,event,index)=>{
   const weight=[0.65,0.8,0.9,1,1.1][5-recent.length+index];
   const evidence=event.correct===true?(Number(event.hintsUsed||0)>0?0.55:1):0;
   return {score:sum.score+weight*evidence,weight:sum.weight+weight};
  },{score:0,weight:0});
  const recentSuccess=weighted.weight?weighted.score/weighted.weight:0;
  let streak=0;
  for(let i=sorted.length-1;i>=0&&sorted[i].correct===true;i--)streak++;
  const independent=sorted.filter(event=>event.correct===true&&Number(event.hintsUsed||0)===0);
  const independentCorrect=independent.length;
  const modes=new Set(independent.map(event=>String(event.modeId||"unknown")));
  const modeCount=modes.size;
  const timestamps=independent.map(event=>Date.parse(event.occurredAt)).sort((a,b)=>a-b);
  const spanDays=timestamps.length>1?(timestamps[timestamps.length-1]-timestamps[0])/DAY:0;
  const independentRatio=sorted.filter(event=>event.correct===true).length?independentCorrect/sorted.filter(event=>event.correct===true).length:0;
  const streakScore=clamp(streak/4,0,1);
  const modeScore=clamp((modeCount-1)/2,0,1);
  const timeScore=clamp(spanDays/7,0,1);
  let confidence=Math.round(100*(0.4*recentSuccess+0.2*streakScore+0.2*independentRatio+0.1*modeScore+0.1*timeScore));
  const last=sorted[sorted.length-1];
  const recentError=last.correct!==true;
  if(recentError)confidence=Math.min(confidence,34);
  if(independentCorrect<2)confidence=Math.min(confidence,49);
  if(modeCount<2)confidence=Math.min(confidence,64);
  if(spanDays<1)confidence=Math.min(confidence,64);
  const provisionallySecure=attempts>=4&&streak>=3&&independentCorrect>=3&&modeCount>=2&&spanDays>=1&&!recentError&&Number(last.hintsUsed||0)===0;
  if(!provisionallySecure)confidence=Math.min(confidence,74);
  const reasons=[];
  reasons.push(independentCorrect+" independent correct retrieval"+(independentCorrect===1?"":"s"));
  reasons.push(modeCount+" learning mode"+(modeCount===1?"":"s")+" represented");
  reasons.push(Math.round(spanDays*10)/10+" days between independent successes");
  if(recentError)reasons.push("Most recent attempt was incorrect; review is recommended.");
  else if(Number(last.hintsUsed||0)>0)reasons.push("Most recent success used a hint.");
  if(!provisionallySecure&&attempts<4)reasons.push("More practice is needed before a secure estimate is possible.");
  if(!provisionallySecure&&modeCount<2)reasons.push("Practise in another mode to confirm independent recall.");
  if(!provisionallySecure&&spanDays<1)reasons.push("Repeat successful recall on a later day.");
  const status=recentError?"revisit":provisionallySecure?"provisionally-secure":confidence>=50?"developing":"building";
  return {confidence,status,attempts,independentCorrect,modeCount,spanDays:Math.round(spanDays*10)/10,streak,recentError,provisionallySecure,reasons};
 }
 root.VocabLearningConfidence=Object.freeze({evaluate});
})(typeof window!=="undefined"?window:globalThis);
