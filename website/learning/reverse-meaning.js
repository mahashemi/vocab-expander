(function(root){
 "use strict";
 const normalize=value=>String(value??"").normalize("NFKC").replace(/[يى]/g,"ی").replace(/ك/g,"ک").replace(/[\u064b-\u065f\u0670\u0640]/g,"").replace(/[ـ.,;:!?،؛()[\]{}"'“”‘’]/g," ").replace(/\s+/g," ").trim();
 function targetFor(item,language){
  const sem=item?.sem||{};
  if(language==="ar")return {target:sem.arMeaning||"",synonyms:sem.arSynonyms||[]};
  return {target:sem.enMeaning||item.en||"",synonyms:sem.enSynonyms||[]};
 }
 function eligible(item,context={}){
  const language=context.language||"en",target=targetFor(item,language).target;
  return !!(item?.fa&&normalize(item.fa)&&target&&normalize(target));
 }
 function createPrompt(item,context={}){
  const language=context.language||"en",t=targetFor(item,language);
  return {language,target:t.target,synonyms:Array.isArray(t.synonyms)?t.synonyms:[],cue:t.target,version:1};
 }
 function validate(item,response){
  const answer=normalize(response),accepted=[item.fa,...(item.acceptedForms||[])].map(normalize);
  const correct=!!answer&&accepted.includes(answer);
  return {correct,response:String(response??""),errorTypes:correct?[]:["persian-word-mismatch"],acceptedCount:accepted.length};
 }
 function hint(item,prompt,step){
  if(step===0)return prompt.language==="ar"?"اكتب الكلمة الفارسية التي تعبّر عن هذا المعنى":"Write the Persian word for this meaning";
  if(step===1)return "Persian word length: "+Array.from(String(item.fa||"")).length;
  return "First letter: "+Array.from(String(item.fa||""))[0];
 }
 root.VocabReverseMeaning=Object.freeze({id:"reverse-meaning",title:"Meaning → Persian",eligible,createPrompt,validate,hint,normalize});
})(typeof window!=="undefined"?window:globalThis);
