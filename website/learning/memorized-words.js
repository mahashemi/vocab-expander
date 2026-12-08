(function(root){
 "use strict";
 const KEY="vocab_memorized_words_v1",LIMIT=10000;
 function createStore(storage,key=KEY){
  const read=()=>{try{const rows=JSON.parse(storage.getItem(key)||"[]");return Array.isArray(rows)?rows.filter(row=>row&&typeof row.itemId==="string"&&row.itemId):[]}catch(_){return[]}};
  const write=rows=>{try{storage.setItem(key,JSON.stringify(rows.slice(-LIMIT)));return true}catch(_){return false}};
  function list(){return read().slice().sort((a,b)=>Date.parse(b.markedAt||0)-Date.parse(a.markedAt||0))}
  function has(itemId){return read().some(row=>row.itemId===String(itemId))}
  function mark(record){
   if(!record||typeof record.itemId!=="string"||!record.itemId.trim())return false;
   const rows=read(),now=new Date().toISOString(),prior=rows.find(row=>row.itemId===record.itemId);
   const next={...(prior||{}),...record,itemId:record.itemId,markedAt:prior?.markedAt||now};
   const filtered=rows.filter(row=>row.itemId!==record.itemId);filtered.push(next);return write(filtered);
  }
  function unmark(itemId){const rows=read(),next=rows.filter(row=>row.itemId!==String(itemId));return next.length!==rows.length&&write(next)}
  return Object.freeze({list,has,mark,unmark});
 }
 const api={createStore};
 if(root&&root.localStorage){const store=createStore(root.localStorage);Object.assign(api,store)}
 root.VocabMemorizedWords=Object.freeze(api);
 if(typeof module==="object"&&module.exports)module.exports=Object.freeze(api);
})(typeof window!=="undefined"?window:globalThis);
