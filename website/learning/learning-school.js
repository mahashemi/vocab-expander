(function(){
 "use strict";
 const STORE="vocab_learning_attempts_v1",MAX_EVENTS=5000;
 const $=s=>document.querySelector(s),esc=s=>{const d=document.createElement("div");d.textContent=s??"";return d.innerHTML.replace(/"/g,"&quot;")};
 const read=()=>{try{const x=JSON.parse(localStorage.getItem(STORE)||"[]");return Array.isArray(x)?x:[]}catch(_){return[]}};
 const write=x=>{try{localStorage.setItem(STORE,JSON.stringify(x.slice(-MAX_EVENTS)))}catch(_){}};
 let rowSnapshot=null,canonicalItemIds=new Set(),reviewMapBuilt=false,difficultySnapshot=null,legacyDoneSnapshot=null;
 const items=()=>rowSnapshot||(rowSnapshot=(()=>{
  const rows=Array.isArray(window.LEARNING_SCHOOL_DATA?.rows)?window.LEARNING_SCHOOL_DATA.rows.slice():(typeof window.__getAllVocabRows==="function"?window.__getAllVocabRows():[]);
  const custom=typeof window.__getCustomVocabRows==="function"?window.__getCustomVocabRows():[];
  for(const entry of custom){
   if(!Array.isArray(entry)||entry.length<5)continue;
   const [book,chapter,fa,tr,en,xf="",xt="",xe=""]=entry;
   const bk=Number(book),ch=Number(chapter);
   if(![1,2,3].includes(bk)||!fa)continue;
   rows.push({bk,ch,units:[ch],fa:String(fa),tr:String(tr||""),en:String(en||""),xf:String(xf||""),xt:String(xt||""),xe:String(xe||""),nt:"",source:"user-added",sources:[],id:bk+"|"+ch+"|"+String(fa),sem:(window.PERSIAN_SEMANTICS||{})[String(fa)]||null});
  }
  return rows;
 })());
 const modes={imla:{...window.VocabImla,id:"imla"},"imla-school":{...window.VocabImlaSchool,id:"imla-school"},"skip-gram":{...window.VocabSkipGram,id:"skip-gram"},"letter-sequence":{...window.VocabLetterSequence,id:"letter-sequence"},"meaning-recall":{...window.VocabMeaningRecall,id:"meaning-recall"},"reverse-meaning":{...window.VocabReverseMeaning,id:"reverse-meaning"}};
 const modeRegistry=window.VocabLearningModeRegistry.create(Object.values(modes));
 window.VocabLearningSchoolModeIds=modeRegistry.list().map(item=>item.id);
 if(["imla","imla-school","skip-gram","letter-sequence","meaning-recall","reverse-meaning"].some(id=>!modeRegistry.get(id)))throw new Error("The Learning School is missing a required independent learning mode.");
 let mode="imla",term="all",queueFilter="all",difficultyFilter="all",spellingFilter="all",memorizedFilter="all",queue=[],index=0,current=null,prompt=null,hints=0,started=0,checked=false,identitySnapshot=null,reviewMap=new Map(),reviewCounts={new:0,due:0,weak:0},showMistakes=false,showMemorized=false,memorizedQuery="",selectedMemorized=new Set(),focusedLegacyId=null,meaningLanguage="en",dictationSession=null,dictationIndex=0,dictationLength=10,dictationMarks={};
 function buildIdentity(){
  if(identitySnapshot)return;
  const data=window.LEARNING_SCHOOL_DATA;
  if(data?.aliasIndex){
   const aliases={...(data.aliasIndex.aliases||{})};
   const ambiguous=[...(data.aliasIndex.ambiguous||[])];
   const canonicalIds=new Set(Object.values(aliases));
   const customRows=items().filter(row=>row.source==="user-added");
   if(customRows.length){
    const customBuilt=window.VocabLearningManifest.build(customRows);
    for(const [legacyId,itemId] of Object.entries(customBuilt.aliasIndex.aliases||{})){
     if(aliases[legacyId]&&aliases[legacyId]!==itemId)continue;
     aliases[legacyId]=itemId;
     canonicalIds.add(itemId);
    }
    ambiguous.push(...(customBuilt.aliasIndex.ambiguous||[]));
   }
   const aliasIndex={valid:!!data.aliasIndex.valid,errors:[],aliases,ambiguous:[...new Set(ambiguous)]};
   identitySnapshot={
    manifest:{schemaVersion:1,items:[...canonicalIds].map(itemId=>({itemId}))},
    aliasIndex,
    stats:{...(data.stats||{}),indexedItems:canonicalIds.size,ambiguousAliases:aliasIndex.ambiguous.length}
   };
  }else identitySnapshot=window.VocabLearningManifest.build(items());
  canonicalItemIds=new Set(identitySnapshot.manifest.items.map(item=>item.itemId));
 }
 function canonicalItemId(legacyId,storedItemId,row){
  const priorId=String(storedItemId||"");
  if(priorId.startsWith("vocab:canonical:")&&canonicalItemIds.has(priorId))return priorId;
  if(priorId.startsWith("vocab:source:")){
   const prior=window.VocabLearningIdentity.resolveLegacyId(identitySnapshot?.aliasIndex,priorId);
   if(prior.status==="resolved")return prior.itemId;
  }
  if(row?.fa){
   const sourceId=window.VocabLearningManifest.legacyStableKey(String(legacyId||""),String(row.fa));
   const prior=window.VocabLearningIdentity.resolveLegacyId(identitySnapshot?.aliasIndex,sourceId);
   if(prior.status==="resolved")return prior.itemId;
   const rowId=window.VocabLearningManifest.identityForRow(row);
   if(canonicalItemIds.has(rowId))return rowId;
  }
  const result=window.VocabLearningIdentity.resolveLegacyId(identitySnapshot?.aliasIndex,String(legacyId||""));
  return result.status==="resolved"?result.itemId:"legacy:"+String(legacyId||"unknown");
 }
 function history(){return read().map(event=>{const legacyId=event.legacyId||event.itemId;const itemId=canonicalItemId(legacyId,event.itemId);return {...event,legacyId,itemId}})}
 function reviewKey(itemId,modeId){return itemId+"|"+modeId}
 function progressModeId(){return ["meaning-recall","reverse-meaning"].includes(mode)?mode+"-"+meaningLanguage:mode}
 function buildReviewMap(){reviewMap=new Map();for(const event of history()){const key=reviewKey(event.itemId,event.modeId);if(!reviewMap.has(key))reviewMap.set(key,[]);reviewMap.get(key).push(event)}reviewMapBuilt=true}
 function reviewFor(item){return window.VocabReviewScheduler.evaluate(reviewMap.get(reviewKey(canonicalItemId(item.id,null,item),progressModeId()))||[])}
 function confidenceFor(item){
  const itemId=canonicalItemId(item.id,null,item);
  return window.VocabLearningConfidence.evaluate(history().filter(event=>String(event.itemId)===String(itemId)));
 }
 function recommendationFor(item){
  const itemId=canonicalItemId(item.id,null,item),eligible=[];
  for(const id of ["imla","imla-school","skip-gram","letter-sequence"]){const candidate=modeRegistry.get(id);if(candidate?.eligible(item,{}))eligible.push(id)}
  for(const id of ["meaning-recall","reverse-meaning"]){if(modes[id].eligible(item,{language:"en"}))eligible.push(id+"-en");if(modes[id].eligible(item,{language:"ar"}))eligible.push(id+"-ar")}
  return window.VocabLearningExerciseRecommender.recommend(item,history().filter(event=>String(event.itemId)===String(itemId)),eligible);
 }
 const recommendationLabels={"imla":"Imla","imla-school":"Spelling School","skip-gram":"Skip-gram","letter-sequence":"Letter Sequence","meaning-recall-en":"Persian → English Meaning","meaning-recall-ar":"Persian → Arabic Meaning","reverse-meaning-en":"English → Persian Retrieval","reverse-meaning-ar":"Arabic → Persian Retrieval"};
 const readinessLabels={"new":"Not assessed","revisit":"Needs review","building":"Building","developing":"Developing","provisionally-secure":"Provisionally secure"};
 function updateReadiness(item){
  const element=$("#learningReadiness");if(!element)return;
  const result=confidenceFor(item),label=readinessLabels[result.status]||"Building";
  const labelNode=element.querySelector("[data-readiness-label]"),scoreNode=element.querySelector("[data-readiness-score]");
  if(labelNode)labelNode.textContent=label;
  if(scoreNode)scoreNode.textContent=result.confidence+"%";
  const explanation=result.reasons.join(" ");
  element.title=explanation;
  element.setAttribute("aria-label","Recall confidence: "+label+", "+result.confidence+" percent. "+explanation);
  element.dataset.status=result.status;
 }
 function itemDifficulty(item){
  if(!difficultySnapshot){const grouped=new Map();for(const event of history()){if(!grouped.has(event.itemId))grouped.set(event.itemId,[]);grouped.get(event.itemId).push(event)}difficultySnapshot=new Map();for(const [id,events] of grouped){const accuracy=events.filter(event=>event.correct).length/events.length,errorEvents=events.filter(event=>!event.correct||(event.errorTypes||[]).length>0).length;const level=events.length>=3&&accuracy>=.85&&errorEvents===0?"easy":events.length>=2&&(accuracy<.6||errorEvents>=3)?"hard":"medium";difficultySnapshot.set(id,level)}}
  return difficultySnapshot.get(canonicalItemId(item.id,null,item))||"medium";
 }
 function legacyDoneIds(){if(!legacyDoneSnapshot)legacyDoneSnapshot=new Set((window.__getDoneIds?.()||[]).map(String));return legacyDoneSnapshot}
 // Flashcards and Learning School share the legacy bookmark store. Invalidate
 // the cached snapshot whenever Flashcards persists a bookmark change.
 window.__invalidateLearningMemorizedSnapshot=()=>{legacyDoneSnapshot=null};
 // Vocabulary JSON deliberately stays compact. Learning attributes are derived
 // from canonical spelling and learner history so old and custom rows are covered.
 function spellingAttributes(item){
  const word=String(item?.fa||"").normalize("NFKC").replace(/[يى]/g,"ی").replace(/ك/g,"ک").replace(/[\u064b-\u065f\u0670\u0640]/g,""),groups=window.VocabImlaSchool?.groups||[];
  const matched=groups.filter(group=>(group.letters||[]).some(letter=>word.includes(letter)));
  return {
   soundFamilies:matched.filter(group=>group.kind==="same-sound"||group.kind==="near-sound").map(group=>group.id),
   visualFamilies:matched.filter(group=>group.kind==="visual").map(group=>group.id)
  };
 }
 function learningAttributes(item){
  const spelling=spellingAttributes(item);
  return {term:Number(item?.bk)||0,chapter:Number(item?.ch)||0,difficulty:itemDifficulty(item),
   soundFamilies:spelling.soundFamilies,visualFamilies:spelling.visualFamilies,
   hasSoundFamily:spelling.soundFamilies.length>0,hasVisualFamily:spelling.visualFamilies.length>0,
   memorized:isMemorized(item)};
 }
 window.__getLearningSchoolFilterAttributes=learningAttributes;
 function matchesGlobalFilters(item){
  const attributes=learningAttributes(item);
  if(difficultyFilter!=="all"&&attributes.difficulty!==difficultyFilter)return false;
  if(spellingFilter==="sound"&&!attributes.hasSoundFamily)return false;
  if(spellingFilter==="visual"&&!attributes.hasVisualFamily)return false;
  if(memorizedFilter==="only"&&!attributes.memorized)return false;
  if(memorizedFilter==="hide"&&attributes.memorized)return false;
  return true;
 }
 function eligibleRows(applyGlobalFilters=true){
  const selected=modeRegistry.get(mode);
  let candidates=items().filter(x=>term==="all"||Number(x.bk)===Number(term));
  if(focusedLegacyId)candidates=candidates.filter(x=>String(x.id)===String(focusedLegacyId));
  const canonicalRows=window.VocabLearningManifest.selectPracticeRows(candidates,identitySnapshot?.aliasIndex,term);
  const eligible=canonicalRows.filter(x=>selected&&selected.eligible(x,mode==="meaning-recall"?{language:meaningLanguage}:{}));
  return applyGlobalFilters?eligible.filter(matchesGlobalFilters):eligible;
 }
 function filterDiagnostics(){
  const rows=eligibleRows(false),visible=rows.filter(matchesGlobalFilters);
  const counts={eligible:rows.length,visible:visible.length,sound:0,visual:0,easy:0,medium:0,hard:0,memorized:0};
  for(const row of rows){const a=learningAttributes(row);if(a.hasSoundFamily)counts.sound++;if(a.hasVisualFamily)counts.visual++;counts[a.difficulty]++;if(a.memorized)counts.memorized++;}
  return counts;
 }
 window.__getLearningSchoolFilterDiagnostics=filterDiagnostics;
 function updateFilterSummary(){
  const node=$("#learningFilterSummary");if(!node)return;
  const c=filterDiagnostics();
  node.textContent="Showing "+c.visible+" of "+c.eligible+" eligible cards · Sound families "+c.sound+" · Similar-looking letters "+c.visual+" · Easy "+c.easy+" · Medium / not assessed "+c.medium+" · Hard "+c.hard+" · Memorized "+c.memorized;
 }
 function notebookRows(){
  const latest=new Map(),byLegacy=new Map();
  for(const row of items()){
   const key=String(row.id)+"|"+canonicalItemId(row.id,null,row);
   byLegacy.set(key,row);
  }
  for(const event of history()){const key=reviewKey(event.itemId,event.modeId),old=latest.get(key);if(!old||Date.parse(event.occurredAt||0)>=Date.parse(old.occurredAt||0))latest.set(key,event)}
  return [...latest.values()].filter(event=>!event.correct).map(event=>({event,item:byLegacy.get(String(event.legacyId)+"|"+event.itemId)})).filter(x=>x.item&&(term==="all"||Number(x.item.bk)===Number(term))).sort((a,b)=>Date.parse(b.event.occurredAt||0)-Date.parse(a.event.occurredAt||0));
 }
 function memorizedRecords(){
  const records=new Map(window.VocabMemorizedWords.list().map(record=>[record.itemId,record]));
  // Read the current legacy bookmark set directly here: the list is an
  // explicit cross-surface view and must not inherit a stale queue snapshot.
  const doneIds=new Set((window.__getDoneIds?.()||[]).map(String));
  legacyDoneSnapshot=doneIds;
  const byCanonical=new Map(items().map(item=>[canonicalItemId(item.id,null,item),item]));
  const sourceRows=new Map((window.__getAllVocabRows?.()||[]).map(item=>[String(item.id),item]));
  // The static Learning School index may carry canonical row IDs, while the
  // original Flashcards store carries legacy occurrence IDs. Resolve aliases
  // first; when full term rows are already loaded, use the source row's
  // legacyStableKey as a second exact route to the same canonical identity.
  for(const legacyId of doneIds){
   const legacy=String(legacyId);
   const resolved=window.VocabLearningIdentity.resolveLegacyId(identitySnapshot?.aliasIndex,legacy);
   let itemId=resolved.status==="resolved"?resolved.itemId:"";
   let item=itemId?byCanonical.get(itemId):null;
   if(!item){
    const source=sourceRows.get(legacy);
    if(source){
     itemId=canonicalItemId(source.id,null,source);
     item=byCanonical.get(itemId)||source;
    }
   }
   if(!itemId||!item||records.has(itemId))continue;
   records.set(itemId,{itemId,legacyId:legacy,fa:String(item.fa||""),en:String(item.en||item.sem?.enMeaning||""),bk:Number(item.bk)||0,ch:Number(item.ch)||0,markedAt:""});
  }
  return [...records.values()];
 }
 function memorizedCount(){return memorizedRecords().length}
 function isMemorized(item){return !!item&&(window.VocabMemorizedWords.has(canonicalItemId(item.id,null,item))||legacyDoneIds().has(String(item.id)))}
 function setMemorized(item,marked){
  if(!item)return;
  const itemId=canonicalItemId(item.id,null,item);
  if(marked)window.VocabMemorizedWords.mark({itemId,legacyId:String(item.id),fa:String(item.fa||""),en:String(item.en||item.sem?.enMeaning||""),bk:Number(item.bk)||0,ch:Number(item.ch)||0});
  else window.VocabMemorizedWords.unmark(itemId);
  window.__setDoneId?.(item.id,marked);legacyDoneSnapshot=null;
  updateMemorizedButton();updateQueueStats();
 }
 function updateMemorizedButton(){const button=$("#learningMemorized");if(button)button.textContent="★ Memorized words · "+memorizedCount()}

 function removeMemorizedRecord(record){
  if(!record)return;
  window.VocabMemorizedWords.unmark(record.itemId);
  const legacy=String(record.legacyId||items().find(row=>canonicalItemId(row.id,null,row)===record.itemId)?.id||"");
  if(legacy)window.__setDoneId?.(legacy,false);legacyDoneSnapshot=null;
  selectedMemorized.delete(record.itemId);
 }
 function renderMemorizedResults(){
  const target=$("#memorizedWordResults");if(!target)return;
  // Re-read legacy bookmarks when the list is opened/refreshed: Flashcards may
  // have changed persian_done_v1 since the last Learning School render.
  legacyDoneSnapshot=null;
  const query=memorizedQuery.trim().toLocaleLowerCase(),all=memorizedRecords(),byId=new Map(items().map(row=>[canonicalItemId(row.id,null,row),row])),groupFilter=$("#memorizedGroupFilter")?.value||"all";
  // The memorized library is global across terms; the active practice-term
  // filter must never hide a saved word from this dedicated page.
  const records=all.filter(record=>{const item=byId.get(record.itemId),text=[record.fa,record.en,item?.tr,item?.xf,String(record.bk),String(record.ch),record.groupName||""].join(" ").toLocaleLowerCase(),groupMatches=groupFilter==="all"||(groupFilter==="ungrouped"?!record.groupName:record.groupName===groupFilter);return groupMatches&&(!query||text.includes(query))}).sort((a,b)=>Date.parse(b.markedAt||0)-Date.parse(a.markedAt||0));
  const selectedVisible=records.filter(record=>selectedMemorized.has(record.itemId)).length;
  const count=$("#memorizedWordCount");if(count)count.textContent=records.length+" shown · "+all.length+" saved";
  const savedCount=$("#memorizedSavedCount");if(savedCount)savedCount.textContent=all.length;
  target.innerHTML='<div class="memorized-list-toolbar"><label class="memorized-select-all"><input type="checkbox" id="memorizedSelectAll" '+(records.length&&selectedVisible===records.length?'checked':'')+' '+(!records.length?'disabled':'')+'> Select all shown</label><span class="mut" id="memorizedSelectionCount">'+selectedMemorized.size+' selected</span><button type="button" id="memorizedRemoveSelected" '+(!selectedMemorized.size?'disabled':'')+'>Remove selected</button><button type="button" class="danger" id="memorizedRemoveAll" '+(!all.length?'disabled':'')+'>Remove all from memorized</button></div><div class="memorized-list-scroll" role="region" aria-label="Memorized vocabulary list" tabindex="0">'+(records.length?records.map(record=>{
   const item=byId.get(record.itemId),fa=item?.fa||record.fa||"",en=item?.en||item?.sem?.enMeaning||record.en||"";
   const groups=window.VocabMemorizedWords.groups(),groupOptions='<option value="">Ungrouped</option>'+groups.map(group=>'<option value="'+esc(group.name)+'" '+(record.groupName===group.name?'selected':'')+'>'+esc(group.name)+'</option>').join(""),dateLabel=record.markedAt?new Date(record.markedAt).toLocaleString():"Date unknown · legacy bookmark";
   return '<article class="memorized-word-card memorized-word-entry"><div class="memorized-word-card-top"><label class="memorized-word-select"><input type="checkbox" data-memorized-select="'+esc(record.itemId)+'" '+(selectedMemorized.has(record.itemId)?'checked':'')+'><span class="mut">Select word</span></label><span class="mut">TERM 0'+esc(item?.bk||record.bk||"?")+' · Chapter '+esc(item?.ch??record.ch??"?")+'</span></div><div class="memorized-word-meta"><span><b>Mastered:</b> '+esc(dateLabel)+'</span><label><b>Study group:</b> <select data-memorized-group="'+esc(record.itemId)+'">'+groupOptions+'</select></label></div><div class="fa memorized-word-fa" dir="rtl" lang="fa">'+esc(fa)+'</div><div class="memorized-word-en" dir="auto">'+esc(en)+'</div>'+(item?.tr?'<div class="mut memorized-word-tr" dir="ltr">'+esc(item.tr)+'</div>':"")+'<div class="memorized-word-actions"><button type="button" data-memorized-practice="'+esc(record.itemId)+'" '+(!item?"disabled":"") +'>Practise</button><button type="button" data-memorized-card="'+esc(record.itemId)+'" '+(!item?"disabled":"") +'>Vocabulary card</button><button type="button" data-memorized-remove="'+esc(record.itemId)+'">Remove</button></div></article>';
  }).join(""):'<p class="mut memorized-empty">'+(all.length?"No memorized words match this search or term.":"You have not marked any words as memorized yet. Open a practice question and select “Mark memorized” to add it here.")+'</p>')+'</div>';
  const refreshSelection=()=>{const count=selectedMemorized.size,shown=records.filter(record=>selectedMemorized.has(record.itemId)).length,label=$("#memorizedSelectionCount"),remove=$("#memorizedRemoveSelected"),allBox=$("#memorizedSelectAll");if(label)label.textContent=count+" selected";if(remove)remove.disabled=!count;if(allBox){allBox.checked=records.length>0&&shown===records.length;allBox.indeterminate=shown>0&&shown<records.length}};
  target.querySelectorAll("[data-memorized-select]").forEach(box=>box.onchange=()=>{if(box.checked)selectedMemorized.add(box.dataset.memorizedSelect);else selectedMemorized.delete(box.dataset.memorizedSelect);refreshSelection()});
  $("#memorizedSelectAll").onchange=e=>{for(const record of records){if(e.target.checked)selectedMemorized.add(record.itemId);else selectedMemorized.delete(record.itemId)}renderMemorizedResults()};
  $("#memorizedRemoveSelected").onclick=()=>{if(!selectedMemorized.size)return;const chosen=all.filter(record=>selectedMemorized.has(record.itemId));if(!window.confirm("Remove "+chosen.length+" selected word(s) from your memorized list? Your vocabulary and practice history will remain."))return;chosen.forEach(removeMemorizedRecord);renderMemorizedResults();updateMemorizedButton()};
  $("#memorizedRemoveAll").onclick=()=>{if(!all.length)return;if(!window.confirm("Remove all "+all.length+" word(s) from memorized? This only clears the memorized/bookmark flags; vocabulary and practice history will remain."))return;all.forEach(removeMemorizedRecord);selectedMemorized.clear();renderMemorizedResults();updateMemorizedButton()};
  target.querySelectorAll("[data-memorized-group]").forEach(select=>select.onchange=()=>{const record=all.find(row=>row.itemId===select.dataset.memorizedGroup);window.VocabMemorizedWords.assignGroup(select.dataset.memorizedGroup,select.value,record);renderMemorizedResults()});
  target.querySelectorAll("[data-memorized-practice]").forEach(button=>button.onclick=()=>{const item=byId.get(button.dataset.memorizedPractice);if(!item)return;term=String(item.bk);mode="imla";queueFilter="all";difficultyFilter="all";spellingFilter="all";memorizedFilter="all";focusedLegacyId=String(item.id);showMemorized=false;location.hash="#/learning"});
  target.querySelectorAll("[data-memorized-card]").forEach(button=>button.onclick=()=>{const item=byId.get(button.dataset.memorizedCard);if(item)window.openSharedVocabularyCard?.(item.id,button,item)});
  target.querySelectorAll("[data-memorized-remove]").forEach(button=>button.onclick=()=>{const record=all.find(item=>item.itemId===button.dataset.memorizedRemove);removeMemorizedRecord(record);renderMemorizedResults();updateMemorizedButton()});
 }
 function renderMemorizedList(){
  const root=$("#v");if(!root)return;
  // A new visit starts with an unfiltered collection; do not let an old query
  // hide bookmarks added from Flashcards or another practice screen.
  memorizedQuery="";selectedMemorized.clear();
  // The standalone route bypasses the normal Learning School shell, so build
  // the shared canonical identity index before resolving stored bookmarks.
  buildIdentity();
  root.innerHTML='<section class="memorized-words-list memorized-library-page" aria-labelledby="memorizedLibraryTitle"><style>'+
   '.memorized-library-page{max-width:980px;margin:12px auto 28px;padding:clamp(16px,3vw,30px);border:1px solid var(--bd);border-radius:24px;background:var(--card);box-shadow:var(--shadow)}'+
   '.memorized-library-page .memorized-list-heading{display:flex;align-items:flex-start;justify-content:space-between;gap:18px;padding:0 0 20px;border-bottom:1px solid var(--bd)}'+
   '.memorized-library-page .memorized-heading-copy{min-width:0}.memorized-library-page .memorized-kicker{font-size:11px;letter-spacing:.14em;font-weight:850;color:var(--gold)}'+
   '.memorized-library-page h3{margin:5px 0 7px;font-size:clamp(24px,4vw,32px);line-height:1.25;color:var(--ink)}'+
   '.memorized-library-page .memorized-intro{max-width:650px;margin:0;color:var(--mut);font-size:14px;line-height:1.7}'+
   '.memorized-library-page #closeMemorizedWords{flex:0 0 auto;min-height:42px;border-radius:999px;background:var(--soft);border-color:var(--bd);color:var(--ac);font-weight:750}'+
   '.memorized-library-page .memorized-library-stats{display:flex;align-items:center;gap:10px;margin:18px 0 14px;flex-wrap:wrap}'+
   '.memorized-library-page .memorized-count-pill{display:inline-flex;align-items:center;gap:7px;padding:7px 12px;border:1px solid var(--bd);border-radius:999px;background:var(--soft);font-size:13px;font-weight:800;color:var(--ink)}'+
   '.memorized-library-page .memorized-count-pill strong{font-variant-numeric:tabular-nums;color:var(--ac)}'+
   '.memorized-library-page .memorized-search-row{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:7px 14px;align-items:center;padding:14px;margin:14px 0 10px;border:1px solid var(--bd);border-radius:16px;background:color-mix(in srgb,var(--soft) 55%,var(--card))}'+
   '.memorized-library-page .memorized-search-row label{grid-column:1/-1;font-size:12px;font-weight:800;color:var(--mut)}'+
   '.memorized-library-page .memorized-search-row input{width:100%;min-width:0;margin:0;min-height:46px;border-radius:12px;background:var(--card)}'+
   '.memorized-library-page .memorized-search-row select{min-height:42px;border-radius:10px;background:var(--card);border:1px solid var(--bd);padding:7px 10px;min-width:0}'+
   '.memorized-library-page .memorized-word-meta{grid-column:1/-1;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-top:5px;color:var(--mut);font-size:12px}'+
   '.memorized-library-page .memorized-word-meta select{max-width:220px;min-height:34px;border:1px solid var(--bd);border-radius:9px;background:var(--card);padding:5px 8px}'+
   '.memorized-library-page #memorizedWordCount{font-size:12px;white-space:nowrap}'+
   '.memorized-library-page .memorized-list-toolbar{position:sticky;top:8px;z-index:5;display:flex;align-items:center;gap:9px;flex-wrap:wrap;padding:11px 12px;margin:12px 0;border:1px solid var(--bd);border-radius:15px;background:color-mix(in srgb,var(--card) 96%,transparent);box-shadow:0 5px 18px rgba(20,35,29,.07);backdrop-filter:blur(10px)}'+
   '.memorized-library-page .memorized-list-toolbar .memorized-select-all{display:flex;align-items:center;gap:8px;margin-inline-end:auto;font-size:13px;font-weight:750;color:var(--ink)}'+
   '.memorized-library-page .memorized-list-toolbar input{width:18px;height:18px;margin:0;accent-color:var(--ac)}'+
   '.memorized-library-page .memorized-list-toolbar button{min-height:40px;border-radius:999px;padding:8px 14px;font-size:12px;font-weight:800}'+
   '.memorized-library-page .memorized-list-toolbar .danger{color:#a33;border-color:#d9aaa5;background:#fff8f6}'+
   '.memorized-library-page .memorized-list-scroll{max-height:min(62vh,680px);overflow:auto;overscroll-behavior:contain;padding:2px 3px 12px;scrollbar-gutter:stable}'+
   '.memorized-library-page .memorized-word-card{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:5px 16px;align-items:center;padding:16px 18px;margin:10px 0;border:1px solid var(--bd);border-radius:17px;background:var(--card);box-shadow:0 3px 12px rgba(25,40,32,.045)}'+
   '.memorized-library-page .memorized-word-card-top{grid-column:1/-1;display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap;padding-bottom:7px;border-bottom:1px solid color-mix(in srgb,var(--bd) 70%,transparent)}'+
   '.memorized-library-page .memorized-word-select{display:flex;align-items:center;gap:7px;font-size:12px;color:var(--mut)}'+
   '.memorized-library-page .memorized-word-select input{width:17px;height:17px;margin:0;accent-color:var(--ac)}'+
   '.memorized-library-page .memorized-word-fa{grid-column:1/-1;margin:7px 0 0;font-family:Vazirmatn,Tahoma,sans-serif;font-size:clamp(25px,4vw,32px);font-weight:700;line-height:1.65;text-align:right;color:var(--ink)}'+
   '.memorized-library-page .memorized-word-en{font-size:15px;line-height:1.55;direction:ltr;unicode-bidi:isolate;text-align:left;color:var(--fg)}'+
   '.memorized-library-page .memorized-word-tr{font-size:12px;direction:ltr;unicode-bidi:isolate;text-align:left}'+
   '.memorized-library-page .memorized-word-actions{grid-column:1/-1;display:flex;gap:8px;flex-wrap:wrap;margin-top:8px;padding-top:10px;border-top:1px solid color-mix(in srgb,var(--bd) 70%,transparent)}'+
   '.memorized-library-page .memorized-word-actions button{min-height:37px;padding:7px 13px;border-radius:999px;font-size:12px;font-weight:750}'+
   '.memorized-library-page .memorized-empty{padding:42px 18px;text-align:center;border:1px dashed var(--bd);border-radius:16px;color:var(--mut);line-height:1.8}'+
   '@media(max-width:640px){.memorized-library-page{padding:15px;margin:8px -4px 20px;border-radius:18px}.memorized-library-page .memorized-list-heading{display:grid}.memorized-library-page #closeMemorizedWords{justify-self:start}.memorized-library-page .memorized-search-row{grid-template-columns:minmax(0,1fr)}.memorized-library-page #memorizedWordCount{white-space:normal}.memorized-library-page .memorized-list-toolbar{top:4px;gap:7px}.memorized-library-page .memorized-list-toolbar .memorized-select-all{flex-basis:100%}.memorized-library-page .memorized-list-toolbar button{flex:1 1 auto}.memorized-library-page .memorized-word-card{padding:13px}.memorized-library-page .memorized-word-actions button{flex:1 1 auto}}'+
   '</style><div class="memorized-list-heading"><div class="memorized-heading-copy"><div class="memorized-kicker">YOUR PERSONAL VOCABULARY COLLECTION</div><h3 id="memorizedLibraryTitle">Memorized words · واژه‌های حفظ‌شده</h3><p class="memorized-intro">A quiet place to revisit the words you have saved across all three terms. Remove bookmarks at any time; your vocabulary and practice history stay untouched.</p></div><button type="button" id="closeMemorizedWords">← Back to Learning School</button></div><div class="memorized-library-stats"><span class="memorized-count-pill"><strong id="memorizedSavedCount">'+memorizedCount()+'</strong> saved words</span><span class="mut">Stored on this device · shared across Terms 01–03</span></div><div class="memorized-search-row"><label for="memorizedWordSearch">Find a saved word</label><input id="memorizedWordSearch" type="search" dir="auto" autocomplete="off" placeholder="Search Persian, transliteration or English…"><label for="memorizedGroupFilter">Study group</label><select id="memorizedGroupFilter"><option value="all">All groups</option><option value="ungrouped">Ungrouped / legacy</option>'+window.VocabMemorizedWords.groups().map(group=>'<option value="'+esc(group.name)+'">'+esc(group.name)+' · '+group.count+'</option>').join("")+'</select><div class="mut" id="memorizedWordCount">'+memorizedCount()+' memorized words</div></div><div id="memorizedWordResults"></div></section>';
  const input=$("#memorizedWordSearch");input.value=memorizedQuery;input.oninput=()=>{memorizedQuery=input.value;renderMemorizedResults()};
  const groupSelect=$("#memorizedGroupFilter");if(groupSelect)groupSelect.onchange=renderMemorizedResults;
  $("#closeMemorizedWords").onclick=()=>{showMemorized=false;window.gotoTab?.("school")};renderMemorizedResults();
 }
 function stats(){const h=history(),errors=new Map();for(const event of h)if(event.modeId==="imla")for(const type of event.errorTypes||[])errors.set(type,(errors.get(type)||0)+1);const spellingPatterns=[...errors].sort((a,b)=>b[1]-a[1]).slice(0,3);return {attempts:h.length,correct:h.filter(x=>x.correct).length,items:new Set(h.map(x=>x.itemId)).size,mistakes:notebookRows().length,spellingPatterns}}
 function makeQueue(){
  buildIdentity();if(!reviewMapBuilt)buildReviewMap();
  const candidates=eligibleRows();reviewCounts={new:0,due:0,weak:0};
  const decorated=candidates.map(item=>({item,state:reviewFor(item)}));
  for(const x of decorated){if(x.state.isNew)reviewCounts.new++;if(x.state.due)reviewCounts.due++;if(x.state.weak)reviewCounts.weak++}
  let chosen=decorated.filter(x=>queueFilter==="all"||(queueFilter==="new"&&x.state.isNew)||(queueFilter==="due"&&x.state.due)||(queueFilter==="weak"&&x.state.weak));
  if(focusedLegacyId)chosen=chosen.filter(x=>String(x.item.id)===String(focusedLegacyId));
  chosen.sort((a,b)=>{
   const rank=x=>x.state.isNew?0:x.state.due?1:x.state.weak?2:3;
   const familyRank=mode==="imla-school"&&modes[mode].getFilter()==="both"?(x=>modes[mode].priority(x.item)):()=>0;
   return familyRank(a)-familyRank(b)||rank(a)-rank(b)||a.state.attempts-b.state.attempts;
  });
  queue=chosen.map(x=>x.item);index=0;loadCurrent();
 }
 function loadCurrent(){
  if(!queue.length){current=null;prompt=null;return}
  if(index>=queue.length)index=0;
  current=queue[index];
  const review=reviewFor(current);
  prompt=mode==="skip-gram"?modes[mode].createPrompt(current,review.streak):["meaning-recall","reverse-meaning"].includes(mode)?modes[mode].createPrompt(current,{language:meaningLanguage}):modes[mode].createPrompt(current);
  hints=0;started=Date.now();checked=false;
 }
 function record(result){
  const rows=read();
  rows.push({itemId:canonicalItemId(current.id,null,current),legacyId:current.id,modeId:progressModeId(),occurredAt:new Date().toISOString(),correct:result.correct,response:result.response,errorTypes:result.errorTypes||[],errorPositions:result.errorPositions||[],errorDetails:result.errorDetails||[],hintsUsed:hints,elapsedMs:Math.max(0,Date.now()-started),promptVersion:prompt.version||1});
  write(rows);difficultySnapshot=null;buildReviewMap();updateQueueStats();
 }
 function updateQueueStats(){
  reviewCounts={new:0,due:0,weak:0};
  for(const item of eligibleRows()){const state=reviewFor(item);if(state.isNew)reviewCounts.new++;if(state.due)reviewCounts.due++;if(state.weak)reviewCounts.weak++;}
  const queueSelect=$("#learningQueue");if(queueSelect){queueSelect.querySelector('option[value="new"]').textContent="New · "+reviewCounts.new;queueSelect.querySelector('option[value="due"]').textContent="Due · "+reviewCounts.due;queueSelect.querySelector('option[value="weak"]').textContent="Needs review · "+reviewCounts.weak;}
  const notebook=$("#learningNotebook");if(notebook)notebook.textContent="Mistake notebook · "+notebookRows().length;updateMemorizedButton();
 }
 function summaryCards(){
  const report=window.VocabLearningProgressSummary.build(history(),items());
  const cards=report.terms.map(item=>{
   const accuracy=item.accuracy==null?"Not practised yet":Math.round(item.accuracy*100)+"% accuracy";
   return '<article class="learning-term-card"><b>Term 0'+item.term+'</b><strong>'+item.distinctItems+'</strong><span>items practised</span><small>'+item.attempts+' attempts · '+accuracy+'</small></article>';
  }).join("");
  const total=report.all.accuracy==null?"No attempts yet":Math.round(report.all.accuracy*100)+"% accuracy";
  return '<div class="learning-summary"><div class="learning-summary-heading"><b>Practice across all three terms</b><span>'+report.all.distinctItems+' term-specific items · '+report.all.attempts+' attempts · '+total+'</span></div><div class="learning-term-grid">'+cards+'</div><p class="mut">These are practice statistics, not mastery claims. The same vocabulary may appear in more than one term.</p></div>';
 }
 function shell(){
  const s=stats(),m=identitySnapshot?.stats||{indexedItems:0,ambiguousAliases:0},mistakes=s.mistakes,memorized=memorizedCount(),patterns=s.spellingPatterns.length?" · Common spelling errors: "+s.spellingPatterns.map(([k,v])=>k+" ("+v+")").join(", "):"";
  return '<section class="writing-wrap learning-school"><style>.learning-school .learning-mode-row{display:flex;flex-wrap:wrap;gap:.5rem;align-items:center}.learning-school .learning-filterbar{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:.65rem;margin:1rem 0;align-items:end}.learning-school .learning-filterbar label{display:flex;flex-direction:column;gap:.3rem;min-width:0;font-size:.88rem;font-weight:600}.learning-school .learning-filterbar select{width:100%;min-width:0}.learning-school .learning-session-group{display:grid;gap:.45rem;margin:.9rem 0;padding:.8rem;border:1px solid var(--border,#ddd);border-radius:13px;background:var(--soft,#f8faf8)}.learning-school .learning-session-group>label{font-size:.86rem;font-weight:750}.learning-school .learning-session-controls{display:flex;gap:.5rem;flex-wrap:wrap}.learning-school .learning-session-controls input{flex:1 1 220px;min-width:0;min-height:42px;padding:.55rem .75rem;border:1px solid var(--border,#ddd);border-radius:10px}.learning-school .learning-session-controls button{min-height:40px}.learning-school .learning-filterbar #imlaFilterControls{grid-column:1/-1;margin:.1rem 0 0}.learning-school .memorized-list-heading,.learning-school .memorized-list-toolbar,.learning-school .memorized-word-card-top,.learning-school .memorized-word-actions{display:flex;align-items:center;justify-content:space-between;gap:.65rem;flex-wrap:wrap}.learning-school .memorized-list-heading{position:sticky;top:0;z-index:3;background:var(--panel,#fff);padding:.6rem 0}.learning-school .memorized-search-row{display:grid;grid-template-columns:1fr minmax(9rem,auto);gap:.35rem .8rem;align-items:center;position:sticky;top:4.5rem;z-index:2;background:var(--panel,#fff);padding:.6rem 0}.learning-school .memorized-search-row label{grid-column:1/-1}.learning-school .memorized-search-row input{min-width:0;width:100%}.learning-school .memorized-list-toolbar{position:sticky;top:8.5rem;z-index:2;padding:.65rem;background:var(--panel,#fff);border:1px solid var(--border,#ddd);border-radius:12px;margin:.5rem 0}.learning-school .memorized-list-scroll{max-height:min(62vh,680px);overflow:auto;overscroll-behavior:contain;padding:.25rem .25rem .75rem}.learning-school .memorized-word-card{border:1px solid var(--border,#ddd);border-radius:14px;padding:.9rem;margin:.65rem 0;background:var(--card,#fff);box-shadow:0 1px 3px #0000000a}.learning-school .memorized-word-fa{font-size:1.55rem;font-weight:650;margin:.6rem 0 .25rem}.learning-school .memorized-word-actions{justify-content:flex-start;margin-top:.7rem}.learning-school .memorized-word-select{display:flex;align-items:center;gap:.35rem}.learning-school .memorized-list-toolbar .danger{border-color:#b44;color:#a22}.learning-school .memorized-list-toolbar button:disabled{opacity:.45;cursor:not-allowed}@media(max-width:700px){.learning-school .learning-filterbar{grid-template-columns:repeat(2,minmax(0,1fr))}.learning-school .memorized-search-row{top:5.5rem;grid-template-columns:1fr}.learning-school .memorized-list-toolbar{top:10rem;justify-content:flex-start}.learning-school .memorized-list-scroll{max-height:58vh}.learning-school .memorized-list-heading{align-items:flex-start}.learning-school .memorized-word-actions button{flex:1 1 auto}}</style><div class="eyebrow">VOCAB EXPANDER · LEARNING SCHOOL</div><div class="row"><button type="button" data-learning-back>← Back to library</button></div><h2>تمرین و یادگیری · Practice & Remember</h2><p>Choose a learning method. Practise words and phrases across all three terms, then revisit weak and due items.</p><div class="panel"><div class="learning-mode-row"><button type="button" data-mode="imla" class="'+(mode==="imla"?"pri":"")+'">املاء · Imla</button><button type="button" data-mode="imla-school" class="'+(mode==="imla-school"?"pri":"")+'">Spelling School · املا</button><button type="button" data-mode="skip-gram" class="'+(mode==="skip-gram"?"pri":"")+'">Skip-gram</button><button type="button" data-mode="letter-sequence" class="'+(mode==="letter-sequence"?"pri":"")+'">Letter sequence · ترتیب حروف</button><button type="button" data-mode="meaning-recall" class="'+(mode==="meaning-recall"?"pri":"")+'">معنی‌یابی · Meaning recall</button><button type="button" data-mode="reverse-meaning" class="'+(mode==="reverse-meaning"?"pri":"")+'">Meaning → Persian · از معنی به واژه</button><button type="button" id="learningDictation" class="'+(mode==="dictation"?"pri":"")+'">🎧 Notebook dictation · املای شنیداری</button></div><div class="learning-filterbar" role="group" aria-label="Practice filters"><label>Term<select id="learningTerm"><option value="all">All terms</option><option value="1">Term 01</option><option value="2">Term 02</option><option value="3">Term 03</option></select></label><label>Difficulty<select id="learningDifficulty"><option value="all">All levels</option><option value="easy">Easy</option><option value="medium">Medium / unassessed</option><option value="hard">Hard</option></select></label><label>Spelling focus<select id="learningSpelling"><option value="all">All spelling</option><option value="sound">Sound / near-sound families</option><option value="visual">Similar-looking letters</option></select></label><label>Memorized<select id="learningMemorizedFilter"><option value="all">All words</option><option value="hide">Hide memorized</option><option value="only">Memorized only</option></select></label><div class="row imla-filter-controls" id="imlaFilterControls" style="'+(mode==="imla-school"?"display:flex":"display:none")+'" role="group" aria-label="Spelling practice filter"><span class="imla-filter-label">Prioritise:</span><button type="button" data-imla-filter="sound" aria-pressed="'+(window.VocabImlaSchool.getFilter()==="sound"?"true":"false")+'" class="'+(window.VocabImlaSchool.getFilter()==="sound"?"pri":"")+'">Same sound</button><button type="button" data-imla-filter="visual" aria-pressed="'+(window.VocabImlaSchool.getFilter()==="visual"?"true":"false")+'" class="'+(window.VocabImlaSchool.getFilter()==="visual"?"pri":"")+'">Similar appearance</button><button type="button" data-imla-filter="both" aria-pressed="'+(window.VocabImlaSchool.getFilter()==="both"?"true":"false")+'" class="'+(window.VocabImlaSchool.getFilter()==="both"?"pri":"")+'">Both</button><small class="mut">'+(window.VocabImlaSchool.getFilter()==="sound"?"Sound-based families first; exact homophones are separated from dialect-sensitive near-sounds.":window.VocabImlaSchool.getFilter()==="visual"?"Practise visually confusable letter shapes and dot patterns.":"Sound-based families are prioritised before visual families.")+'</small></div></div><p class="mut learning-filter-summary" id="learningFilterSummary" aria-live="polite"></p><div class="row" id="learningMeaningControls" style="'+(["meaning-recall","reverse-meaning"].includes(mode)?"display:flex":"display:none")+'"><label for="learningMeaningLanguage">Meaning language</label><select id="learningMeaningLanguage"><option value="en">English</option><option value="ar">العربية · Arabic</option></select></div><div class="learning-session-group"><label for="learningSessionGroup">Study group for this session</label><div class="learning-session-controls"><input id="learningSessionGroup" type="text" maxlength="80" placeholder="e.g. Day 1 · Morning revision"><button type="button" id="startLearningSession" class="pri">Start session</button><button type="button" id="endLearningSession" disabled>End session</button></div><small id="learningSessionStatus" class="mut" aria-live="polite">Choose a group before studying; new memorized words will inherit it.</small></div><div class="row learning-tools"><label for="learningQueue">Practice queue</label><select id="learningQueue"><option value="all">All eligible items</option><option value="new">New · '+reviewCounts.new+'</option><option value="due">Due · '+reviewCounts.due+'</option><option value="weak">Needs review · '+reviewCounts.weak+'</option></select><button type="button" id="learningNotebook">Mistake notebook · '+mistakes+'</button><button type="button" id="learningMemorized">★ Memorized words · '+memorized+'</button></div><div class="mut">'+s.attempts+' attempts · '+s.correct+' correct · '+s.items+' distinct items · '+m.indexedItems+' identities indexed · '+m.ambiguousAliases+' ambiguous aliases blocked'+esc(patterns)+'</div></div>'+summaryCards()+'<div id="learningExercise"></div></section>';
 }
 function renderNotebook(){
  const root=$("#learningExercise"),rows=notebookRows();
  if(!root)return;
  root.innerHTML='<div class="panel learning-notebook"><div class="row"><div><h3>Mistake notebook · دفتر اشتباهات</h3><p class="mut">Your latest incorrect response for each item and learning mode.</p></div><button id="closeLearningNotebook">Back to practice</button></div>'+(rows.length?rows.map(({event,item})=>'<article class="learning-mistake-entry"><div class="mut">TERM 0'+item.bk+' · Chapter '+esc(item.ch)+' · '+esc(event.modeId)+' · '+esc(event.occurredAt||"")+'</div><div class="fa" dir="rtl" lang="fa">'+esc(item.fa)+'</div><div>'+esc(item.en||"")+'</div><div class="mut">Your answer: '+esc(event.response||"—")+' · '+esc((event.errorTypes||[]).join(", ")||"unclassified")+(event.errorPositions?.length?' · positions: '+esc(event.errorPositions.join(", ")):"")+'</div>'+(event.errorDetails?.length?'<div class="mut">Details: '+esc(event.errorDetails.slice(0,4).map(x=>x.position+': '+(x.expected||"∅")+' → '+(x.actual||"∅")).join(" · "))+'</div>':"")+'<button data-practice-mistake="'+esc(item.id)+'" data-practice-mode="'+esc(event.modeId)+'">Practise this item</button></article>').join(""):'<p>No mistakes recorded in this term yet. Keep practising; missed answers will appear here.</p>')+'</div>';
  $("#closeLearningNotebook").onclick=()=>{showMistakes=false;exercise()};
  root.querySelectorAll("[data-practice-mistake]").forEach(button=>button.onclick=()=>{focusedLegacyId=button.dataset.practiceMistake;const savedMode=button.dataset.practiceMode;if(savedMode.startsWith("meaning-recall-")){mode="meaning-recall";meaningLanguage=savedMode.slice("meaning-recall-".length)}else if(savedMode.startsWith("reverse-meaning-")){mode="reverse-meaning";meaningLanguage=savedMode.slice("reverse-meaning-".length)}else mode=savedMode;queueFilter="all";showMistakes=false;makeQueue();render()});
 }
 function exercise(){
  const root=$("#learningExercise");if(!root)return;
  if(showMemorized){renderMemorizedList();return}
  if(showMistakes){renderNotebook();return}
  if(!current){root.innerHTML='<div class="panel"><h3>No eligible items in this selection</h3><p>Try another term, mode or queue. Items without a reliable meaning or usable spelling are intentionally excluded.</p></div>';return}
  const meaningMode=["meaning-recall","reverse-meaning"].includes(mode),reverseMode=mode==="reverse-meaning",sequenceMode=mode==="letter-sequence",meaning=mode==="meaning-recall"?current.fa:reverseMode?prompt.target:(current.en||current.sem?.enMeaning||""),shown=mode==="skip-gram"?modes[mode].mask(prompt):"",review=reviewFor(current),confidence=confidenceFor(current),recommendation=recommendationFor(current);
  const state=review.isNew?"New item":review.due?"Due for review":review.weak?"Needs review":"In practice";
  const instruction=mode==="meaning-recall"?(meaningLanguage==="en"?"Write the English meaning":"اكتب المعنى بالعربية"):reverseMode?(meaningLanguage==="en"?"Write the Persian word for this meaning":"واژهٔ فارسیِ این معنی را بنویسید"):sequenceMode?"Put the Persian letters in the correct order":(mode==="imla-school"?"Persian spelling · sound, shape and meaning":"Recall the Persian spelling");
  const context=reverseMode?"":(current.xf||"");
  const placeholder=mode==="meaning-recall"?(meaningLanguage==="en"?"Type the English meaning…":"المعنى بالعربية…"):"پاسخ را اینجا بنویسید…";
  const direction=mode==="meaning-recall"&&meaningLanguage==="ar"?"rtl":reverseMode?"rtl":"auto";
  const spelling=mode==="imla-school"?prompt:null;
  const attributes=learningAttributes(current);
  let challenge="";
  if(sequenceMode)challenge='<p class="imla-instruction">Tap letters in the correct order, or type the complete Persian word. Each tile can be used once; use Undo or Clear to correct your sequence.</p><div class="imla-tiles letter-sequence-tiles" role="group" aria-label="Shuffled Persian letter tiles">'+prompt.tiles.map(tile=>'<button type="button" class="imla-tile" data-sequence-tile="'+tile.id+'" aria-label="Letter '+esc(tile.ch)+'">'+esc(tile.ch)+'</button>').join("")+'</div><div class="row"><button type="button" id="sequenceUndo">Undo</button><button type="button" id="sequenceClear">Clear</button></div><label for="learningAnswer">Build the Persian word</label><input id="learningAnswer" class="learning-answer" dir="rtl" lang="fa" autocomplete="off" placeholder="حروف را به ترتیب بچینید" '+(checked?"disabled":"")+'>';
  else if(spelling?.type==="discriminate")challenge='<p class="imla-instruction">Choose the established Persian spelling that matches this meaning.</p><div class="imla-choice-grid" role="group" aria-label="Persian spelling choices">'+spelling.choices.map((choice,i)=>'<button type="button" class="imla-choice" data-imla-choice="'+esc(choice.fa)+'" aria-pressed="false"><span class="fa" dir="rtl" lang="fa">'+esc(choice.fa)+'</span><small>Option '+(i+1)+'</small></button>').join("")+'</div><input id="learningAnswer" type="hidden" value="">';
  else if(spelling?.type==="missing")challenge='<p class="imla-instruction">Tap or drag the missing letter into the blank. You can also type it.</p><div class="imla-word" dir="rtl" lang="fa">'+esc(spelling.pattern)+'</div><div class="imla-tiles" role="group" aria-label="Choose the missing letter">'+spelling.tiles.map(ch=>'<button type="button" draggable="true" class="imla-tile" data-imla-tile="'+esc(ch)+'">'+esc(ch)+'</button>').join("")+'</div><label for="learningAnswer">Missing letter</label><input id="learningAnswer" class="learning-answer imla-short-answer" dir="rtl" lang="fa" maxlength="2" autocomplete="off" placeholder="حرف را بنویسید" '+(checked?"disabled":"")+'>';
  else if(spelling?.type==="reconstruct")challenge='<p class="imla-instruction">Reconstruct the complete word. Tap the letters or type the word.</p><div class="imla-tiles" role="group" aria-label="Word letters">'+spelling.tiles.map(tile=>'<button type="button" draggable="true" class="imla-tile" aria-label="'+(tile.ch===" "?"Space":esc(tile.ch))+'" data-imla-tile="'+esc(tile.ch)+'">'+(tile.ch===" "?"␣":esc(tile.ch))+'</button>').join("")+'</div><label for="learningAnswer">Complete word</label><input id="learningAnswer" class="learning-answer" dir="rtl" lang="fa" autocomplete="off" placeholder="واژه را کامل کنید" '+(checked?"disabled":"")+'>';
  else if(spelling?.type==="sentence")challenge='<p class="imla-instruction">Complete this source-attested example sentence with the vocabulary word.</p><div class="imla-sentence" dir="rtl" lang="fa">'+esc(spelling.sentence)+'</div><label for="learningAnswer">Missing word</label><input id="learningAnswer" class="learning-answer" dir="rtl" lang="fa" autocomplete="off" placeholder="واژه را بنویسید" '+(checked?"disabled":"")+'>';
  else challenge='<label for="learningAnswer">'+(mode==="meaning-recall"?(meaningLanguage==="en"?"English meaning":"المعنى بالعربية"):reverseMode?"Persian word / واژهٔ فارسی":"Your Persian answer / پاسخ شما")+'</label><input id="learningAnswer" class="learning-answer" dir="'+direction+'" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="'+placeholder+'" '+(checked?"disabled":"")+'>';
  root.innerHTML='<div class="panel learning-question" data-current-legacy-id="'+esc(current.id)+'" data-current-canonical-id="'+esc(canonicalItemId(current.id,null,current))+'" data-learning-term="'+attributes.term+'" data-learning-chapter="'+attributes.chapter+'" data-learning-difficulty="'+esc(attributes.difficulty)+'" data-has-sound-family="'+attributes.hasSoundFamily+'" data-sound-families="'+esc(attributes.soundFamilies.join(" "))+'" data-has-visual-family="'+attributes.hasVisualFamily+'" data-visual-families="'+esc(attributes.visualFamilies.join(" "))+'" data-is-memorized="'+attributes.memorized+'"><div class="learning-progress-line"><span>Question '+(index+1)+' of '+queue.length+'</span><span>Term 0'+current.bk+' · Chapter '+esc(current.ch)+'</span><span>'+esc(state)+'</span></div><div id="learningReadiness" class="learning-readiness" role="status" data-status="'+esc(confidence.status)+'" aria-label="Recall confidence: '+esc(readinessLabels[confidence.status]||"Building")+', '+confidence.confidence+' percent. '+esc(confidence.reasons.join(" "))+'" title="'+esc(confidence.reasons.join(" "))+'"><span>Recall confidence</span><strong data-readiness-label>'+esc(readinessLabels[confidence.status]||"Building")+'</strong><span data-readiness-score>'+confidence.confidence+'%</span></div>'+'<div class="learning-recommendation" role="group" aria-label="Suggested next exercise"><div><b>Suggested next practice</b><p>'+esc(recommendation?.reason||"Keep practising this item.")+'</p></div>'+(recommendation?'<button type="button" id="learningTryRecommended" disabled title="Answer this question before switching to the suggestion" data-recommended-mode="'+esc(recommendation.modeId)+'">Try '+esc(recommendationLabels[recommendation.modeId]||recommendation.modeId)+'</button>':"")+'</div><h3 class="learning-meaning" '+(mode==="meaning-recall"?'dir="rtl" lang="fa"':reverseMode?(meaningLanguage==="ar"?'dir="rtl" lang="ar"':'dir="ltr" lang="en"'):"")+'>'+esc(meaning)+'</h3>'+(context?'<p class="mut" dir="rtl" lang="fa"><b>بافت:</b> '+esc(context)+'</p>':"")+(mode==="skip-gram"?'<div class="fa learning-mask" dir="rtl" lang="fa">'+esc(shown)+'</div>':"")+(spelling?'<div class="imla-family"><b>'+esc(spelling.group.label)+'</b><span>'+esc(spelling.group.kind==="same-sound"?"Same sound · choose by meaning and spelling":spelling.group.kind==="near-sound"?"Near-sound contrast · dialect may vary":"Visual letter-family · watch the dots and shape")+'</span></div>':"")+challenge+'<div class="learning-actionbar"><button class="pri" id="learningCheck" '+(checked?"disabled":"")+'>Check answer</button><button id="learningHint" '+(checked?"disabled":"")+'>Hint · '+hints+'</button><button id="learningNext" '+(!checked?"disabled":"")+'>Next →</button><button type="button" id="learningVocabCard">Vocabulary card</button><button type="button" id="learningMarkMemorized">☆ Mark memorized</button></div><div id="learningFeedback" aria-live="polite"></div></div>';
  const answer=$("#learningAnswer");if(answer){answer.focus();answer.addEventListener("keydown",e=>{if(e.key==="Enter"&&!checked)check()});}
  if(sequenceMode){const used=[];const refresh=()=>root.querySelectorAll("[data-sequence-tile]").forEach(button=>button.disabled=used.includes(Number(button.dataset.sequenceTile)));root.querySelectorAll("[data-sequence-tile]").forEach(button=>button.onclick=()=>{if(checked||used.includes(Number(button.dataset.sequenceTile)))return;used.push(Number(button.dataset.sequenceTile));answer.value+=prompt.tiles[Number(button.dataset.sequenceTile)].ch;refresh();answer.focus()});$("#sequenceUndo").onclick=()=>{if(checked)return;used.pop();answer.value=used.map(id=>prompt.tiles[id].ch).join("");refresh();answer.focus()};$("#sequenceClear").onclick=()=>{if(checked)return;used.length=0;answer.value="";refresh();answer.focus()}}
  root.querySelectorAll("[data-imla-choice]").forEach(button=>button.onclick=()=>{if(checked)return;$("#learningAnswer").value=button.dataset.imlaChoice;root.querySelectorAll("[data-imla-choice]").forEach(other=>other.setAttribute("aria-pressed",String(other===button)))});
  root.querySelectorAll("[data-imla-tile]").forEach(button=>{
   button.addEventListener("click",()=>{if(checked||!answer)return;answer.value=spelling?.type==="missing"?button.dataset.imlaTile:answer.value+button.dataset.imlaTile;answer.focus()});
   button.addEventListener("dragstart",event=>{event.dataTransfer.setData("text/plain",button.dataset.imlaTile);event.dataTransfer.effectAllowed="copy"});
  });
  if(answer&&spelling){answer.addEventListener("dragover",event=>event.preventDefault());answer.addEventListener("drop",event=>{event.preventDefault();if(!checked){const value=event.dataTransfer.getData("text/plain");answer.value=spelling.type==="missing"?value:answer.value+value;answer.focus()}})}
  $("#learningCheck").onclick=check;$("#learningNext").onclick=next;$("#learningHint").onclick=hint;
  // Recommendations are explicit suggestions; never switch the learner’s mode automatically.
  const recommendedButton=$("#learningTryRecommended");
  if(recommendedButton)recommendedButton.onclick=async()=>{
   const nextMode=recommendedButton.dataset.recommendedMode;
   try{
    if((nextMode.startsWith("meaning-recall-")||nextMode.startsWith("reverse-meaning-"))&&!window.LEARNING_SCHOOL_SEMANTICS_READY)await window.ensureLearningSemantics();
    if(nextMode.startsWith("meaning-recall-")){mode="meaning-recall";meaningLanguage=nextMode.slice("meaning-recall-".length)}else if(nextMode.startsWith("reverse-meaning-")){mode="reverse-meaning";meaningLanguage=nextMode.slice("reverse-meaning-".length)}else mode=nextMode;
    focusedLegacyId=current.id;queueFilter="all";showMistakes=false;makeQueue();render();
   }catch(error){const feedback=$("#learningFeedback");if(feedback)feedback.innerHTML='<div class="learning-feedback incorrect" role="alert">The suggested exercise could not be opened. Please try again.</div>'}
  };
  const memorizedButton=$("#learningMarkMemorized");
  if(memorizedButton){
   const marked=isMemorized(current);
   memorizedButton.textContent=marked?"✓ Memorized · Remove":"☆ Mark memorized";
   memorizedButton.setAttribute("aria-pressed",String(marked));
   memorizedButton.onclick=()=>{
    const next=!isMemorized(current);setMemorized(current,next);
    memorizedButton.textContent=next?"✓ Memorized · Remove":"☆ Mark memorized";
    memorizedButton.setAttribute("aria-pressed",String(next));
   };
  }
  $("#learningVocabCard").onclick=async()=>{
   const button=$("#learningVocabCard");
   try{
    if(typeof window.ensureLearningSemantics==="function"&&!window.LEARNING_SCHOOL_SEMANTICS_READY)await window.ensureLearningSemantics();
    window.openSharedVocabularyCard?.(current.id,button,current);
   }catch(error){
    const feedback=$("#learningFeedback");
    if(feedback)feedback.innerHTML='<div class="learning-feedback incorrect" role="alert">The vocabulary card could not be opened. Please try again.</div>';
   }
  };
 }
 function check(){
  if(checked||!current)return;
  const response=$("#learningAnswer")?.value||"",result=modes[mode].validate(current,response,prompt);
  checked=true;record(result);updateReadiness(current);
  const trySuggested=$("#learningTryRecommended");if(trySuggested)trySuggested.disabled=false;
  $("#learningAnswer").disabled=true;$("#learningCheck").disabled=true;$("#learningHint").disabled=true;$("#learningNext").disabled=false;
  const semanticMarkup=()=>{
   const sem=current.sem||{},loaded=!!window.LEARNING_SCHOOL_SEMANTICS_READY;
   const arabic=sem.arMeaning||(loaded?"No reviewed Arabic meaning is recorded for this item.":"Arabic meaning has not been loaded yet.");
   return '<div class="semantic-feedback learning-semantic-feedback" id="learningSemanticDetails"><p dir="rtl" lang="fa"><b>فارسی:</b> '+esc(sem.faMeaning||current.fa)+'</p><p dir="ltr" lang="en"><b>English:</b> '+esc(sem.enMeaning||current.en||"")+'</p><p dir="rtl" lang="ar"><b>العربية:</b> '+esc(arabic)+'</p>'+(current.tr?'<p dir="ltr" lang="en"><b>Transliteration:</b> '+esc(current.tr)+'</p>':"")+'</div>'+(!loaded&&typeof window.ensureLearningSemantics==="function"?'<button type="button" id="learningLoadSemantics">Load verified trilingual meanings</button>':"");
  };
  const details=semanticMarkup()+(mode==="imla-school"?'<div class="semantic-feedback"><p dir="ltr" lang="en"><b>Letter family:</b> <bdi dir="rtl" lang="fa">'+esc(prompt.group.label)+'</bdi> — '+esc(prompt.group.note)+'</p>'+(prompt.example?'<p dir="ltr" lang="en"><b>Source example:</b> <bdi dir="rtl" lang="fa">'+esc(prompt.example)+'</bdi></p>':"")+'<p dir="ltr" lang="en"><b>Why:</b> Persian homophones cannot be reliably distinguished by sound alone; the word meaning and established spelling identify the correct form.</p></div>':"");
  const sourceValues=[...(Array.isArray(current.sources)?current.sources:[]),current.source].map(value=>typeof value==="string"?value:(value&&typeof value==="object"?(value.source||value.id||value.code||""):"")).filter(Boolean);
  const sourceRefs=[...new Set(sourceValues.map(String))];
  const provenance='<div class="learning-provenance"><b>Source provenance</b><p>Term 0'+esc(current.bk)+' · Dars '+esc(current.ch)+' · '+esc(sourceRefs.join(" · ")||"Source reference not recorded in this index")+'</p>'+(current.xf?'<p dir="rtl" lang="fa"><b>Source example:</b> '+esc(current.xf)+'</p>':"")+(current.xt?'<p dir="ltr" lang="en"><b>Transliteration:</b> '+esc(current.xt)+'</p>':"")+(current.xe?'<p dir="ltr" lang="en"><b>Translation:</b> '+esc(current.xe)+'</p>':"")+'</div>';
  const diagnostics=(result.errorDetails||[]).slice(0,4).map(x=>x.position+': '+(x.expected||"∅")+' → '+(x.actual||"∅")).join(" · ");
  $("#learningFeedback").innerHTML='<div class="learning-feedback '+(result.correct?"correct":"incorrect")+'"><b>'+(result.correct?"آفرین! Correct":"Not quite · Let’s learn it")+'</b><div class="fa" lang="fa" dir="rtl">'+esc(current.fa)+'</div>'+details+provenance+(result.correct?'<p>Good retrieval. Your next review interval is '+reviewFor(current).intervalDays+' day(s).</p>':'<p>Review the answer, then continue. Error pattern: '+esc((result.errorTypes||[]).join(", ")||"not classified")+'</p>'+(diagnostics?'<p>Letter-level feedback: '+esc(diagnostics)+'</p>':""))+'<p><button type="button" id="learningFeedbackCard">Open vocabulary card</button></p></div>';
  const loadSemantics=$("#learningLoadSemantics");
  if(loadSemantics)loadSemantics.onclick=async()=>{
   loadSemantics.disabled=true;loadSemantics.textContent="Loading verified meanings…";
   try{await window.ensureLearningSemantics();const node=$("#learningSemanticDetails");if(node)node.outerHTML=semanticMarkup();loadSemantics.remove();}
   catch(error){loadSemantics.disabled=false;loadSemantics.textContent="Could not load meanings · Retry";}
  };
  const feedbackCard=$("#learningFeedbackCard");if(feedbackCard)feedbackCard.onclick=()=>window.openSharedVocabularyCard?.(current.id,feedbackCard,current);
 }
 function hint(){if(checked||!current)return;const text=modes[mode].hint(current,prompt,hints);hints++;const el=$("#learningFeedback");el.innerHTML='<div class="mut learning-hint" dir="auto">'+esc(text)+'</div>';const b=$("#learningHint");b.textContent="Hint · "+hints}
 function next(){if(focusedLegacyId||queueFilter!=="all"){focusedLegacyId=null;makeQueue();exercise();return}index++;if(index>=queue.length)index=0;loadCurrent();exercise()}
 function dictationSpeak(){
  const item=dictationSession?.[dictationIndex]?.row;if(!item)return;
  if(!("speechSynthesis" in window)||typeof window.SpeechSynthesisUtterance!=="function"){const status=$("#dictationVoiceStatus");if(status)status.textContent="Audio is not supported in this browser. Continue with the answer sheet, or use a browser with speech synthesis.";return}
  window.speechSynthesis.cancel();
  const utterance=new SpeechSynthesisUtterance(String(item.fa));
  utterance.lang="fa-IR";
  const voice=window.VocabDictation.findPersianVoice(window.speechSynthesis.getVoices());
  if(voice)utterance.voice=voice;
  utterance.rate=.78;
  const status=$("#dictationVoiceStatus");if(status)status.textContent=voice?"Speaking with Persian voice: "+voice.name:"No Persian voice detected; asking the browser for a fa-IR voice. Install a Persian voice for best results.";
  window.speechSynthesis.speak(utterance);
 }
 function startDictation(){
  buildIdentity();
  const rows=window.VocabLearningManifest.selectPracticeRows(items(),identitySnapshot?.aliasIndex,term).filter(matchesGlobalFilters);
  const selected=window.VocabDictation.select(rows,dictationLength);
  if(!selected.length){const root=$("#learningExercise");if(root)root.innerHTML='<div class="panel" role="alert">No eligible words with the target sound families were found in this selection.</div>';return}
  dictationSession=selected;dictationIndex=0;dictationMarks={};renderDictation();dictationSpeak();
 }
 function renderDictation(){
  const root=$("#learningExercise");if(!root)return;
  if(!dictationSession){
   root.innerHTML='<div class="panel"><h3>Notebook-first audio dictation · املای شنیداری</h3><p>Listen to one word, write it in your notebook, then move on. The spelling stays hidden until you finish the round.</p><div class="row"><label for="dictationLength">Words in this round</label><select id="dictationLength"><option value="10">10 words</option><option value="15">15 words</option><option value="20">20 words</option></select><button type="button" class="pri" id="dictationStart">Start dictation</button></div><p class="mut">Words are weighted toward multiple same-sound spelling families: س/ص/ث، ز/ذ/ض/ظ، ت/ط، ح/ه. ق/غ is included as a dialect-sensitive near-sound contrast.</p><button type="button" id="dictationBack">Back to learning methods</button></div>';
   $("#dictationLength").value=String(dictationLength);
   $("#dictationLength").onchange=e=>{dictationLength=Number(e.target.value)||10};
   $("#dictationStart").onclick=startDictation;
   $("#dictationBack").onclick=()=>{mode="imla";makeQueue();render()};
   return;
  }
  if(dictationIndex>=dictationSession.length){
   const rows=dictationSession.map((entry,i)=>{const status=dictationMarks[i]||"unmarked";return '<article class="panel dictation-answer"><div class="row"><b>'+(i+1)+'.</b><strong class="fa" lang="fa" dir="rtl">'+esc(entry.row.fa)+'</strong><span class="mut">'+esc(entry.row.en||entry.row.sem?.enMeaning||"")+'</span></div><div class="row"><button type="button" data-dictation-mark="'+i+'" data-value="correct" class="'+(status==="correct"?"pri":"")+'" aria-pressed="'+(status==="correct")+'">✓ I got it right</button><button type="button" data-dictation-mark="'+i+'" data-value="review" class="'+(status==="review"?"pri":"")+'" aria-pressed="'+(status==="review")+'">↻ Needs review</button></div><small class="mut">Sound families: '+esc(entry.analysis.families.map(x=>x.label).join(" · "))+'</small></article>'}).join("");
   const done=Object.values(dictationMarks).filter(x=>x==="correct").length,review=Object.values(dictationMarks).filter(x=>x==="review").length;
   root.innerHTML='<div class="panel"><h3>Answer sheet · برگهٔ پاسخ</h3><p>Compare each word with your notebook. Mark your own result; these are self-assessments, not machine-graded spelling scores.</p><div class="mut">'+done+' marked correct · '+review+' need review · '+(dictationSession.length-done-review)+' not yet marked</div><div class="dictation-answer-list">'+rows+'</div><div class="row"><button type="button" class="pri" id="dictationSave">Save self-assessment</button><button type="button" id="dictationAgain">New random round</button><button type="button" id="dictationBack">Back to learning methods</button></div><p class="mut" id="dictationSaved" aria-live="polite"></p></div>';
   root.querySelectorAll("[data-dictation-mark]").forEach(button=>button.onclick=()=>{dictationMarks[button.dataset.dictationMark]=button.dataset.value;renderDictation()});
   $("#dictationSave").onclick=()=>{try{const key="vocab_dictation_self_assessment_v1",history=JSON.parse(localStorage.getItem(key)||"[]");history.push({savedAt:new Date().toISOString(),items:dictationSession.map((entry,i)=>({word:entry.row.fa,itemId:entry.row.id,status:dictationMarks[i]||"unmarked",families:entry.analysis.families.map(x=>x.id)}))});localStorage.setItem(key,JSON.stringify(history.slice(-200)));$("#dictationSaved").textContent="Your self-assessment has been saved on this device."}catch(_){$("#dictationSaved").textContent="Could not save on this device. You can still review the answer sheet."}};
   $("#dictationAgain").onclick=()=>{dictationSession=null;renderDictation()};
   $("#dictationBack").onclick=()=>{dictationSession=null;mode="imla";makeQueue();render()};
   return;
  }
  root.innerHTML='<div class="panel learning-question"><div class="learning-progress-line"><span>Dictation '+(dictationIndex+1)+' of '+dictationSession.length+'</span><span>Write this word in your notebook</span></div><h3>Listen carefully · با دقت گوش کنید</h3><p class="mut">The written word is hidden. Replay as often as you need, then continue when you have written it.</p><div class="row"><button type="button" class="pri" id="dictationSpeak">▶ Speak word</button><button type="button" id="dictationReplay">↻ Replay</button><button type="button" id="dictationNext">'+(dictationIndex===dictationSession.length-1?"Finish and reveal answers":"Next word →")+'</button></div><p class="mut" id="dictationVoiceStatus" aria-live="polite"></p><button type="button" id="dictationCancel">End round</button></div>';
  const speak=()=>{dictationSpeak();const voice=window.VocabDictation.findPersianVoice(window.speechSynthesis?.getVoices?.()||[]);$("#dictationVoiceStatus").textContent=voice?"Persian voice: "+voice.name:"No Persian voice was detected. Your browser may use its default voice; install a Persian voice for best results."};
  $("#dictationSpeak").onclick=speak;$("#dictationReplay").onclick=speak;
  $("#dictationNext").onclick=()=>{if(dictationIndex<dictationSession.length-1){dictationIndex++;renderDictation();dictationSpeak()}else{window.speechSynthesis?.cancel?.();dictationIndex=dictationSession.length;renderDictation()}};
  $("#dictationCancel").onclick=()=>{window.speechSynthesis?.cancel?.();dictationSession=null;mode="imla";makeQueue();render()};
 }
 function render(){
  const root=$("#v");root.innerHTML=shell();
  const back=$("[data-learning-back]");if(back)back.onclick=()=>{window.speechSynthesis?.cancel?.();dictationSession=null;location.hash="#/"};
  $("#learningTerm").value=term;$("#learningQueue").value=queueFilter;$("#learningDifficulty").value=difficultyFilter;$("#learningSpelling").value=spellingFilter;$("#learningMemorizedFilter").value=memorizedFilter;
  updateFilterSummary();
  const languageSelect=$("#learningMeaningLanguage");if(languageSelect){languageSelect.value=meaningLanguage;languageSelect.onchange=e=>{meaningLanguage=e.target.value;focusedLegacyId=null;makeQueue();render()}}
  const applyGlobalFilters=()=>{focusedLegacyId=null;if(mode==="dictation"){dictationSession=null;window.speechSynthesis?.cancel?.()}makeQueue();render()};$("#learningTerm").onchange=e=>{term=e.target.value;applyGlobalFilters()};$("#learningDifficulty").onchange=e=>{difficultyFilter=e.target.value;applyGlobalFilters()};$("#learningSpelling").onchange=e=>{spellingFilter=e.target.value;applyGlobalFilters()};$("#learningMemorizedFilter").onchange=e=>{memorizedFilter=e.target.value;applyGlobalFilters()};
  const sessionInput=$("#learningSessionGroup"),sessionStart=$("#startLearningSession"),sessionEnd=$("#endLearningSession"),activeSession=window.VocabMemorizedWords.activeSession();
  if(sessionInput&&activeSession)sessionInput.value=activeSession.name;
  if(sessionStart){if(activeSession)sessionStart.textContent="Change group";sessionStart.onclick=()=>{const session=window.VocabMemorizedWords.startSession(sessionInput?.value||"");const status=$("#learningSessionStatus");if(!session){if(status)status.textContent="Enter a group name (up to 80 characters) to start this study session.";sessionInput?.focus();return}render()}}
  if(sessionEnd){sessionEnd.disabled=!activeSession;sessionEnd.onclick=()=>{window.VocabMemorizedWords.endSession();render()}}
  if(activeSession){const status=$("#learningSessionStatus");if(status)status.textContent="Active group: "+activeSession.name+" · newly memorized words inherit this group."}
  $("#learningQueue").onchange=e=>{queueFilter=e.target.value;focusedLegacyId=null;showMistakes=false;makeQueue();render()};
  root.querySelectorAll("[data-mode]").forEach(b=>b.onclick=async()=>{
   const nextMode=b.dataset.mode;
   if(["meaning-recall","reverse-meaning"].includes(nextMode)&&typeof window.ensureLearningSemantics==="function"&&!window.LEARNING_SCHOOL_SEMANTICS_READY){
    const root=$("#learningExercise");
    if(root)root.innerHTML='<div class="panel" role="status">Loading verified trilingual meanings…</div>';
    try{await window.ensureLearningSemantics()}catch(error){
     if(root)root.innerHTML='<div class="panel" role="alert">Meanings could not be loaded. Please try again. <small>'+esc(error.message||error)+'</small></div>';
     return;
    }
   }
   if(["meaning-recall","reverse-meaning"].includes(nextMode)){reviewMapBuilt=false;}
   mode=nextMode;focusedLegacyId=null;makeQueue();render();
  });
  root.querySelectorAll("[data-imla-filter]").forEach(button=>button.onclick=()=>{
   modes["imla-school"].setFilter(button.dataset.imlaFilter);
   focusedLegacyId=null;makeQueue();render();
  });
  $("#learningNotebook").onclick=()=>{showMistakes=true;showMemorized=false;exercise()};
  $("#learningMemorized").onclick=()=>{location.hash="#/memorized"};
  const dictationButton=$("#learningDictation");if(dictationButton)dictationButton.onclick=()=>{mode="dictation";dictationSession=null;render()};
  if(mode==="dictation")renderDictation();else exercise();
  if(mode!=="dictation"&&!window.__learningSchoolFirstExerciseMarked&&current&&window.performance&&window.performance.mark){window.__learningSchoolFirstExerciseMarked=true;window.performance.mark("vocab-learning-school-first-exercise")}
 }
 window.openMemorizedWordsPage=()=>{showMemorized=true;showMistakes=false;renderMemorizedList()};
 window.learningSchool=()=>{window.ensureSharedVocabularyModal?.();if(mode==="dictation"){mode="imla";dictationSession=null}makeQueue();render()};
})();
