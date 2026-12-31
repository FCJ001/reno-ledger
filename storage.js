const host = 'https://reno-ledger-sync-k8m45q.twinklinggeode512.chatgpt.site'
export const baseId='base-s9r5-r10'

const enc = new TextEncoder(), dec = new TextDecoder()
export const hex = b => Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('')
const digest = t => crypto.subtle.digest('SHA-256',enc.encode(t))
async function request(url,settings,timeout=20000,signal){
 const ac=new AbortController(), timer=setTimeout(()=>ac.abort(), timeout)
 const cancel=()=>ac.abort()
 if(signal?.aborted)cancel()
 else signal?.addEventListener('abort',cancel)
 try{
   const resp=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',...settings,signal:ac.signal})
   if(!resp.ok){const e=new Error('HTTP '+resp.status);e.status=resp.status;throw e}
   return await resp.arrayBuffer()
 }finally{clearTimeout(timer);signal?.removeEventListener('abort',cancel)}
}
// Keep the undo stack small on mobile. Snapshots share unchanged rows with their
// successor. The journal is separate and is never shortened by an undo or reset.
function packState(s){
 let base=s.data, photos=s.album
 const undo=s.changes.map(({prev,photos:before,...change})=>{
  const parts={...prev}
  for(const key of ['items','cabs','deals']){
   const rows=prev[key]
   const diff=[]
   rows.forEach((row,i)=>{if(JSON.stringify(row)!==JSON.stringify(base[key][i]))diff.push([i,row])})
   parts[key]=[rows.length,diff]
  }
  const result=[change,parts,JSON.stringify(before)===JSON.stringify(photos)?null:before]
  base=prev;photos=before
  return result
 })
 return {schema:2,data:s.data,album:s.album,undo,journal:s.journal}
}
function unpackState(s){
 if(s.schema!==2)return s
 if(!Array.isArray(s.undo)||s.undo.length>20||!s.journal)throw Error('invalid')
 let base=s.data,photos=s.album
 const changes=s.undo.map(([change,parts,before])=>{
  const prev={...parts}
  for(const key of ['items','cabs','deals']){
   const [length,diff]=parts[key]
   if(!Number.isInteger(length)||length>300||length<0||diff.length>length)throw Error('invalid')
   const rows=base[key].slice(0,length)
   for(const [i,row] of diff){
    if(!Number.isInteger(i)||i>=length||i<0)throw Error('invalid')
    rows[i]=row
   }
   if(rows.length!==length||rows.includes(undefined))throw Error('invalid')
   prev[key]=rows
  }
  base=prev;photos=before??photos
  return {...change,prev,photos}
 })
 return {data:s.data,album:s.album,changes,journal:s.journal}
}
export async function createStore(code){
 if(!/^[a-zA-Z0-9_-]{32}$/.test(code))throw Error('invite')
 // Separate the read/write proof from the browser-only encryption key.
 const proof=hex(await digest('ledger/v1/write/'+code))
 const key=await crypto.subtle.importKey('raw',await digest('ledger/v1/box/'+code),{name:'AES-GCM'},false,['encrypt','decrypt'])
 const unlock=async(name,bytes)=>{
  const b=new Uint8Array(bytes)
  return crypto.subtle.decrypt({name:'AES-GCM',iv:b.slice(0,12),additionalData:enc.encode(name)},key,b.slice(12))
 }
 const lock=async(name,bytes)=>{
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const body=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:enc.encode(name)},key,bytes)
  return new Blob([iv,body])
 }
 async function api(op,body='',signal){
  const buffer=new Blob([proof,body],{type:'text/plain'})
  const timeout=op.startsWith('upload/')||op.startsWith('file/')?65000:op.startsWith('read/')?7500:10000
  return request(host+'/v1/'+op,{method:'POST',body:buffer,cache:'no-store',redirect:'error'},timeout,signal)
 }
 async function staticData(name,refresh=false,signal,priority='auto'){
   if(typeof embedded!=='undefined'&&Object.hasOwn(embedded,name)){
    return unlock(name,Uint8Array.from(atob(embedded[name]),v=>v.charCodeAt(0)))
   }
   const url='./sealed/'+name+'.bin'
   const timeout=name.startsWith('book-')?180000:20000
   const load=async fresh=>unlock(name,await request(url+(fresh?'?fresh=1':''),{cache:fresh?'reload':'force-cache',priority},timeout,signal))
   try{return await load(refresh)}
   catch(e){
    // A cached HTML error page or truncated response cannot pass authentication.
    if(refresh||!/^(img|small|lite)-/.test(name)||e.name!=='OperationError')throw e
    return load(true)
   }
 }
 async function read(revision){
  const buf=new Uint8Array(await api('read/'+revision))
  if(!buf.length)return null
  const nl=buf.indexOf(10),version=dec.decode(buf.slice(0,nl))
  if(version==='none')return {version,state:null}
  if(!/^[0-9a-f]{32}$/.test(version))throw Error('version')
  const content=await unlock('state',buf.slice(nl+1))
  return {version,state:unpackState(JSON.parse(dec.decode(content)))}
 }
 async function save(revision,state){
  const bytes=enc.encode(JSON.stringify(packState(state)))
  if(bytes.byteLength>2050000)throw Error('capacity')
  const body=await lock('state',bytes)
  const version=dec.decode(await api('save/'+revision,body))
  if(!/^[0-9a-f]{32}$/.test(version))throw Error('write')
  return version
 }
 async function upload(blob){
  const ref=hex(crypto.getRandomValues(new Uint8Array(16)))
  const body=await lock(ref,await blob.arrayBuffer())
  await api('upload/'+ref,body)
  device(slot+'/'+ref,await body.arrayBuffer()).catch(()=>{})
  return ref
 }

 // Keep only ciphertext in the browser database. A local draft is tied to its cloud revision.
 const slot=hex(await digest('ledger/v1/device/'+code))
 let database, owner='', queue=Promise.resolve()
 function openDevice(){
  if(!database)database=new Promise((resolve,reject)=>{
   const req=indexedDB.open('reno-ledger-v1',1)
   const timer=setTimeout(()=>reject(Error('storage')),1400)
   req.onupgradeneeded=()=>req.result.createObjectStore('local')
   req.onerror=req.onblocked=()=>{clearTimeout(timer);reject(Error('storage'))}
   req.onsuccess=()=>{
    const db=req.result
    db.onversionchange=()=>{db.close();database=null}
    clearTimeout(timer);resolve(db)
   }
  })
  return database
 }
 async function device(key,value){
  const db=await openDevice()
  return new Promise((resolve,reject)=>{
   const tx=db.transaction('local',value?'readwrite':'readonly')
   const bag=tx.objectStore('local')
   let result,stale=false
   tx.oncomplete=()=>resolve(result)
   tx.onabort=()=>reject(Error(stale?'another-tab':'storage'))
   if(key!==slot&&value){bag.put(value,key);return}
   const req=bag.get(key)
   req.onsuccess=()=>{
    result=req.result
    if(!value)return
    if((result?.owner||'')!==owner){stale=true;tx.abort();return}
    bag.put(value,key)
   }
  })
 }
 async function previous(){
  const record=await device(slot)
  if(!record)return null
  const content=JSON.parse(dec.decode(await unlock('device',record.bytes)))
  owner=record.owner
  return content
 }
 function remember(snapshot){
  const write=async()=>{
   const bytes=await (await lock('device',enc.encode(JSON.stringify(snapshot)))).arrayBuffer()
   const next=snapshot.dirty?hex(crypto.getRandomValues(new Uint8Array(16))):''
   await device(slot,{owner:next,bytes})
   owner=next
  }
  const operation=queue.then(write)
  queue=operation.catch(()=>{})
  return operation
 }
 async function file(ref,signal){
  const key=slot+'/'+ref
  const copy=await device(key).catch(()=>null)
  if(copy)try{return await unlock(ref,copy)}catch{}
  const bytes=await api('file/'+ref,'',signal)
  const opened=await unlock(ref,bytes)
  device(key,bytes).catch(()=>{})
  return opened
 }
 return {initial:async()=>JSON.parse(dec.decode(await staticData(baseId))),previous,remember,read,save,upload,file,staticData}
}
