(function(root){
 "use strict";
 const KEY="vocab_memorized_words_v1",SESSION_KEY="vocab_memorized_active_session_v1",LIMIT=10000;
 function createStore(storage,key=KEY){
  const read=()=>{try{const rows=JSON.parse(storage.getItem(key)||"[]");return Array.isArray(rows)?rows.filter(row=>row&&typeof row.itemId==="string"&&row.itemId):[]}catch(_){return[]}};
  const write=rows=>{try{storage.setItem(key,JSON.stringify(rows.slice(-LIMIT)));return true}catch(_){return false}};
  const readSession=()=>{try{const value=JSON.parse(storage.getItem(SESSION_KEY)||"null");return value&&typeof value.name==="string"&&value.name.trim()?value:null}catch(_){return null}};
  function activeSession(){return readSession()}
  function startSession(name){
   const label=String(name||"").trim().replace(/\s+/g," ").slice(0,80);
   if(!label)return false;
   const session={name:label,startedAt:new Date().toISOString()};
   try{storage.setItem(SESSION_KEY,JSON.stringify(session));return session}catch(_){return false}
  }
  function endSession(){try{storage.removeItem(SESSION_KEY);return true}catch(_){return false}}
  function list(){return read().slice().sort((a,b)=>Date.parse(b.markedAt||0)-Date.parse(a.markedAt||0))}
  function has(itemId){return read().some(row=>row.itemId===String(itemId))}
  function groups(){
   const grouped=new Map();
   for(const row of read()){const name=String(row.groupName||"").trim();if(!name)continue;const value=grouped.get(name)||{name,count:0,firstMarkedAt:row.markedAt||"",lastMarkedAt:row.markedAt||""};value.count++;if(Date.parse(row.markedAt||0)<Date.parse(value.firstMarkedAt||0))value.firstMarkedAt=row.markedAt||value.firstMarkedAt;if(Date.parse(row.markedAt||0)>Date.parse(value.lastMarkedAt||0))value.lastMarkedAt=row.markedAt||value.lastMarkedAt;grouped.set(name,value)}
   return [...grouped.values()].sort((a,b)=>a.name.localeCompare(b.name));
  }
  function mark(record){
   if(!record||typeof record.itemId!=="string"||!record.itemId.trim())return false;
   const rows=read(),now=new Date().toISOString(),prior=rows.find(row=>row.itemId===record.itemId),session=readSession();
   const groupName=prior?.groupName||String(record.groupName||"").trim()||(!prior?session?.name:"")||"";
   const next={...(prior||{}),...record,itemId:record.itemId,markedAt:prior?.markedAt||now,groupName,groupStartedAt:prior?.groupStartedAt||record.groupStartedAt||(!prior?session?.startedAt:"")||""};
   const filtered=rows.filter(row=>row.itemId!==record.itemId);filtered.push(next);return write(filtered);
  }
  function assignGroup(itemId,groupName,metadata){
   const rows=read();let row=rows.find(value=>value.itemId===String(itemId));
   if(!row){if(!metadata)return false;row={...metadata,itemId:String(itemId),markedAt:""};rows.push(row)}
   row.groupName=String(groupName||"").trim().replace(/\s+/g," ").slice(0,80);row.groupAssignedAt=new Date().toISOString();return write(rows);
  }
  function renameGroup(oldName,newName){
   const from=String(oldName||"").trim(),to=String(newName||"").trim().replace(/\s+/g," ").slice(0,80);if(!from||!to)return false;
   const rows=read();let changed=false;for(const row of rows)if(String(row.groupName||"").trim()===from){row.groupName=to;row.groupAssignedAt=new Date().toISOString();changed=true}return changed&&write(rows);
  }
  function unmark(itemId){const rows=read(),next=rows.filter(row=>row.itemId!==String(itemId));return next.length!==rows.length&&write(next)}
  return Object.freeze({list,has,mark,unmark,groups,activeSession,startSession,endSession,assignGroup,renameGroup});
 }
 const api={createStore};
 if(root&&root.localStorage){const store=createStore(root.localStorage);Object.assign(api,store)}
 root.VocabMemorizedWords=Object.freeze(api);
 if(typeof module==="object"&&module.exports)module.exports=Object.freeze(api);
})(typeof window!=="undefined"?window:globalThis);
