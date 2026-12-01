(function(root){
 "use strict";
 const marks=/[\u064b-\u065f\u0670]/g;
 const normalize=value=>String(value??"").normalize("NFKC").replace(/[يى]/g,"ی").replace(/ك/g,"ک").replace(marks,"").replace(/\s+/g," ").trim();
 function clusters(value){
  const chars=Array.from(String(value||"").normalize("NFC")),out=[];
  for(const ch of chars){
   if(/[\u064b-\u065f\u0670]/.test(ch)&&out.length)out[out.length-1]+=ch;
   else out.push(ch);
  }
  return out;
 }
 function eligible(item){
  const letters=clusters(item?.fa).filter(ch=>/[\u0620-\u064a\u066e-\u06d3\u06fa-\u06fc]/.test(ch));
  return !!(item?.fa&&!/[\\s\\u200c]/.test(item.fa)&&String(item.en||item.sem?.enMeaning||"").trim()&&letters.length>=3&&letters.length===clusters(item.fa).length);
 }
 function createPrompt(item){
  const chars=clusters(item.fa),letterIndexes=chars.map((ch,index)=>/[\u0620-\u064a\u066e-\u06d3\u06fa-\u06fc]/.test(ch)?index:-1).filter(index=>index>=0);
  let seed=Array.from(String(item.id||item.fa)).reduce((n,ch)=>(n*33+ch.charCodeAt(0))>>>0,7919);
  const shuffled=letterIndexes.slice();
  for(let i=shuffled.length-1;i>0;i--){seed=(seed*1664525+1013904223)>>>0;const j=seed%(i+1);[shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];}
  if(shuffled.every((value,index)=>value===letterIndexes[index])&&shuffled.length>1)shuffled.push(shuffled.shift());
  const tiles=shuffled.map((sourceIndex,index)=>({id:index,ch:chars[sourceIndex]}));
  return {target:item.fa,chars,tiles,meaning:item.en||item.sem?.enMeaning||"",version:1};
 }
 function validate(item,response){
  const answer=normalize(response),accepted=[item.fa,...(item.acceptedForms||[])].map(normalize);
  const correct=!!answer&&accepted.includes(answer);
  return {correct,response:String(response??""),errorTypes:correct?[]:["letter-order"],target:item.fa};
 }
 function hint(item,prompt,step){
  if(step===0)return "Meaning: "+prompt.meaning;
  if(step===1)return "First letter: "+clusters(item.fa).find(ch=>/[\u0620-\u064a\u066e-\u06d3\u06fa-\u06fc]/.test(ch));
  return "The answer contains "+prompt.tiles.length+" letter tiles. Keep the original spaces and word order.";
 }
 root.VocabLetterSequence=Object.freeze({id:"letter-sequence",title:"Letter Sequence",eligible,createPrompt,validate,hint,clusters,normalize});
})(typeof window!=="undefined"?window:globalThis);
