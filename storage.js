const host = 'https://reno-ledger-sync-k8m45q.twinklinggeode512.chatgpt.site'

const enc = new TextEncoder(), dec = new TextDecoder()
export const hex = b => Array.from(new Uint8Array(b),n=>n.toString(16).padStart(2,'0')).join('')
const digest = t => crypto.subtle.digest('SHA-256',enc.encode(t))
async function request(url,settings,timeout=20000){
 const ac=new AbortController(), timer=setTimeout(()=>ac.abort(), timeout)
 try{
   const resp=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',...settings,signal:ac.signal})
   if(!resp.ok){const e=new Error('HTTP '+resp.status);e.status=resp.status;throw e}
   return await resp.arrayBuffer()
 }finally{clearTimeout(timer)}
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
 async function api(op,body=''){
  const buffer=new Blob([proof,body],{type:'text/plain'})
  const timeout=op.startsWith('upload/')||op.startsWith('file/')?100000:18000
  return request(host+'/v1/'+op,{method:'POST',body:buffer,cache:'no-store',redirect:'error'},timeout)
 }
 async function staticData(name){
   return unlock(name,await request('./sealed/'+name+'.bin',{cache:'force-cache'},35000))
 }
 async function read(revision){
  const buf=new Uint8Array(await api('read/'+revision))
  if(!buf.length)return null
  const nl=buf.indexOf(10),version=dec.decode(buf.slice(0,nl))
  if(version==='none')return {version,state:null}
  if(!/^[0-9a-f]{32}$/.test(version))throw Error('version')
  const content=await unlock('state',buf.slice(nl+1))
  return {version,state:JSON.parse(dec.decode(content))}
 }
 async function save(revision,state){
  const bytes=enc.encode(JSON.stringify(state))
  if(bytes.byteLength>2050000)throw Error('capacity')
  const body=await lock('state',bytes)
  const version=dec.decode(await api('save/'+revision,body))
  if(!/^[0-9a-f]{32}$/.test(version))throw Error('write')
  return version
 }
 async function upload(blob){
  const ref=hex(crypto.getRandomValues(new Uint8Array(16)))
  await api('upload/'+ref,await lock(ref,await blob.arrayBuffer()))
  return ref
 }
 const file=async ref=>unlock(ref,await api('file/'+ref))
 return {initial:async()=>JSON.parse(dec.decode(await staticData('base'))),read,save,upload,file,staticData}
}
