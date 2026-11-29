(function(root){
 "use strict";
 const norm=s=>String(s||"").normalize("NFC").replace(/[يى]/g,"ی").replace(/ك/g,"ک").replace(/[\u064b-\u065f\u0670\u0640]/g,"").replace(/[\u200c\u200d\s]+/g," ").trim();
 const groups=[
  {id:"s-sad-se",letters:["س","ص","ث"],kind:"same-sound",label:"س / ص / ث",note:"These letters share the /s/ sound in standard Persian. Meaning and established spelling decide the correct letter."},
  {id:"z-zal-zad-za",letters:["ز","ذ","ض","ظ"],kind:"same-sound",label:"ز / ذ / ض / ظ",note:"These letters are pronounced alike as /z/ in standard Persian. Learn each word's established spelling."},
  {id:"t-ta",letters:["ت","ط"],kind:"same-sound",label:"ت / ط",note:"ت and ط share the /t/ sound in Persian; spelling is lexical, not guessed from sound."},
  {id:"h-heh",letters:["ح","ه"],kind:"same-sound",label:"ح / ه",note:"ح and ه are generally pronounced alike in Persian. Context and the word's established spelling matter."},
  {id:"q-gh",letters:["ق","غ"],kind:"near-sound",label:"ق / غ",note:"ق and غ may be merged or distinguished depending on speaker and dialect. Treat this as a near-sound contrast, not a universal exact homophone."},
  {id:"b-family",letters:["ب","پ","ت","ث"],kind:"visual",label:"ب / پ / ت / ث",note:"These letters share a related written skeleton; dot placement changes the letter."},
  {id:"j-family",letters:["ج","چ","ح","خ"],kind:"visual",label:"ج / چ / ح / خ",note:"These letters share a related written skeleton; the dot pattern distinguishes them."},
  {id:"d-family",letters:["د","ذ"],kind:"visual",label:"د / ذ",note:"ذ is distinguished from د by its dot."},
  {id:"r-family",letters:["ر","ز","ژ"],kind:"visual",label:"ر / ز / ژ",note:"Dots distinguish ز and ژ from ر."},
  {id:"sin-shin",letters:["س","ش"],kind:"visual",label:"س / ش",note:"ش adds three dots above the س skeleton."},
  {id:"sad-zad",letters:["ص","ض"],kind:"visual",label:"ص / ض",note:"ض is distinguished from ص by its dot."},
  {id:"ta-za",letters:["ط","ظ"],kind:"visual",label:"ط / ظ",note:"ظ is distinguished from ط by its dot."},
  {id:"ayn-ghayn",letters:["ع","غ"],kind:"visual",label:"ع / غ",note:"غ is distinguished from ع by its dot."},
  {id:"kaf-gaf",letters:["ک","گ"],kind:"visual",label:"ک / گ",note:"گ adds a stroke above ک."}
 ];
 const letters=[...new Set(groups.flatMap(g=>g.letters))];
 const chars=s=>Array.from(norm(s));
 const contains=(word,group)=>chars(word).some(c=>group.letters.includes(c));
 const matchingGroups=word=>groups.filter(g=>contains(word,g));
 const familyFor=(word,offset=0)=>{const matches=matchingGroups(word);return matches.length?matches[Math.abs(offset)%matches.length]:null};
 const rows=()=>Array.isArray(root.LEARNING_SCHOOL_DATA?.rows)?root.LEARNING_SCHOOL_DATA.rows:[];
 const usable=row=>row&&typeof row.fa==="string"&&norm(row.fa).length>=2&&String(row.en||row.sem?.enMeaning||"").trim();
 const uniqueRows=()=>{const seen=new Set();return rows().filter(row=>{const key=norm(row.fa);if(!usable(row)||seen.has(key))return false;seen.add(key);return true})};
 const shuffle=a=>{const out=a.slice();for(let i=out.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[out[i],out[j]]=[out[j],out[i]]}return out};
 let serial=0;
 function eligible(item){return !!usable(item)&&matchingGroups(item.fa).length>0}
 function createPrompt(item){
  const group=familyFor(item.fa,serial)||groups[serial%groups.length];serial++;
  const all=uniqueRows(),target=norm(item.fa),meaning=String(item.en||item.sem?.enMeaning||"").trim();
  const known=new Set(all.map(row=>norm(row.fa)));
  for(const accepted of item.acceptedForms||[])known.add(norm(accepted));
  const units=chars(target),distractorSet=new Set();
  units.forEach((letter,position)=>{
   if(!group.letters.includes(letter))return;
   for(const alternative of group.letters){
    if(alternative===letter)continue;
    const variant=units.slice();variant[position]=alternative;
    const candidate=variant.join("");
    if(candidate!==target&&!known.has(norm(candidate)))distractorSet.add(candidate);
   }
  });
  const distractors=shuffle([...distractorSet]).slice(0,3);
  const types=["missing","reconstruct"];
  if(distractors.length)types.unshift("discriminate");
  if(item.xe&&String(item.xe).includes(item.fa))types.push("sentence");
  const type=types[(serial-1)%types.length];
  const prompt={version:1,type,target,accepted:[item.fa,...(item.acceptedForms||[])],meaning,group:{id:group.id,kind:group.kind,label:group.label,note:group.note},example:String(item.xe||""),context:String(item.xf||""),position:-1,choices:[],tiles:[]};
  if(type==="discriminate"){
   const distractors=shuffle(candidates).slice(0,3);
   prompt.choices=shuffle([{fa:item.fa,en:meaning,correct:true},...distractors.map(fa=>({fa,en:"Practice spelling variant",correct:false}))]);
  }else if(type==="missing"){
   const units=chars(target),positions=units.map((ch,i)=>group.letters.includes(ch)?i:-1).filter(i=>i>=0);
   prompt.position=positions.length?positions[Math.floor(Math.random()*positions.length)]:Math.max(0,units.findIndex(ch=>!/[\s‌]/.test(ch)));
   prompt.missing=units[prompt.position]||units[0];
   prompt.pattern=units.map((ch,i)=>i===prompt.position?"＿":ch).join("");
   prompt.tiles=shuffle([...new Set([prompt.missing,...group.letters.filter(ch=>ch!==prompt.missing).slice(0,4)])]);
  }else if(type==="reconstruct"){
   prompt.tiles=shuffle(chars(target).filter(ch=>!/[\s‌]/.test(ch)).map((ch,i)=>({id:i,ch})));
  }else{
   prompt.sentence=String(item.xe).replace(item.fa,"＿");
  }
  return prompt;
 }
 function validate(item,response,prompt){
  const answer=norm(response),accepted=(prompt.accepted||[item.fa]).map(norm);
  const correct=accepted.includes(answer)||((prompt.type==="missing")&&answer===norm(prompt.missing));
  return {correct,response:String(response??""),answer,target:item.fa,accepted:accepted.length,errorTypes:correct?[]:["spelling"],errorPositions:[],errorDetails:[],challenge:prompt.type,family:prompt.group};
 }
 function hint(item,prompt,attempt){
  if(attempt===0)return prompt.group.note;
  if(attempt===1)return "Meaning: "+prompt.meaning;
  return "Look at the established spelling: "+item.fa;
 }
 root.VocabImlaSchool=Object.freeze({id:"imla-school",title:"Shared Persian Spelling School · املا",eligible,createPrompt,validate,hint,familyFor,groups,letters});
})(typeof window!=="undefined"?window:globalThis);
