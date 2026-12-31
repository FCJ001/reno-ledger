// Gallery revision S9R5-R10.
// Only the generic app and sealed images are cacheable. Never store cloud requests.
const scope=self.registration.scope, cacheName='reno-ledger-shell-v1', release='fb893673015c'
// The build stamps release with the page hash. Cache the app shell under a
// release-specific key so a deployment cannot keep serving an older page from
// cache just because the network is slow.
const shellKey=scope+'?shell='+release
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()))
self.addEventListener('activate',event=>event.waitUntil(Promise.all([
 self.clients.claim(),
 // Upgrade the offline shell without clearing previously viewed images
 // or interrupting an open edit on an older page.
 caches.open(cacheName).then(async c=>{
  return page(c,scope,'no-cache')
 }).catch(()=>{})
])))
async function page(cache,url,mode){
 const res=await fetch(url,{cache:mode,credentials:'omit',redirect:'error'})
 if(res.ok&&res.headers.get('content-type')?.includes('text/html')){
  // A CDN edge can serve a previous page just after the worker has updated.
  // Never relabel those bytes or discard the last working offline shell.
  const digest=await crypto.subtle.digest('SHA-256',await res.clone().arrayBuffer())
  const tag=Array.from(new Uint8Array(digest,0,6),x=>x.toString(16).padStart(2,'0')).join('')
  if(tag!==release){
   if(tag==='357ca384d77f')return (await cache.match(shellKey))||res
   return res
  }
  try{
   await cache.put(shellKey,res.clone())
   await cache.put(scope,res.clone())
   for(const req of await cache.keys()){
    if(req.url.startsWith(scope+'?shell=')&&req.url!==shellKey)await cache.delete(req)
   }
  }catch{}
 }
 return res
}
self.addEventListener('message',event=>{
 if(event.data!=='warm'||!event.source?.url.startsWith(scope))return
 const url=new URL(event.source.url)
 if(url.pathname!==new URL(scope).pathname)return
 // Do not cache the invite or use it in a network request.
 url.hash=''
 if(!/^\?v=[a-zA-Z0-9.-]{1,24}$/.test(url.search))url.search=''
 event.waitUntil((async()=>{
  const cache=await caches.open(cacheName)
  if(!await cache.match(shellKey))await page(cache,url.href,'force-cache')
 })().catch(()=>{}))
})
self.addEventListener('fetch',event=>{
 const req=event.request
 if(req.method!=='GET'||!req.url.startsWith(scope))return
 const path=req.url.slice(scope.length).split(/[?#]/)[0]
 if(req.mode==='navigate'&&(path===''||path==='index.html')){
  const cache=caches.open(cacheName)
  const saved=cache.then(c=>c.match(shellKey))
  const legacy=cache.then(c=>c.match(scope))
  const fresh=cache.then(c=>page(c,req.url.split('#')[0],'no-cache'))
  event.waitUntil(fresh.then(()=>{},()=>{}))
  // Also revalidate bookmarks and QR links without a version parameter.
  event.respondWith((async()=>{
   const cached=await saved
   if(cached)return Promise.race([fresh.then(r=>r.ok?r:cached,()=>cached),new Promise(r=>setTimeout(()=>r(cached),1800))])
   // No shell for this release yet: wait for the network rather than serving
   // an older release. The unversioned copy is only an offline fallback.
   const old=await legacy
   return fresh.then(r=>r.ok?r:old||r,()=>old||Promise.reject(Error('offline')))
  })().catch(()=>fetch(req)))
 }else if(/^sealed\/(img|small|lite)-[0-9]+(?:-[a-f0-9]{12})?\.bin$/.test(path)){
  // Serve the response stream immediately. A stuck body or a slow disk
  // must not hold up delivery, consume a slot indefinitely or start a
  // second fetch. Only complete encrypted responses may enter the cache.
  const key=scope+path
  const job=(async()=>{
   const cache=await caches.open(cacheName).catch(()=>null)
   if(cache&&!new URL(req.url).searchParams.has('fresh')){
    const hit=await cache.match(key).catch(()=>null)
    if(hit)return {response:hit}
   }
   const ac=new AbortController(), cancel=()=>ac.abort()
   const timer=setTimeout(cancel,18000)
   const finish=()=>{clearTimeout(timer);req.signal.removeEventListener('abort',cancel)}
   if(req.signal.aborted)cancel()
   else req.signal.addEventListener('abort',cancel)
   try{
    const response=await fetch(req,{signal:ac.signal})
    if(!cache||response.status!==200||response.headers.get('content-type')?.includes('text/html')){
     // Keep the network deadline when caching is unavailable.
     return {response}
    }
    const stored=cache.put(key,response.clone()).catch(()=>{}).finally(finish)
    return {response,stored}
   }catch(e){finish();throw e}
  })()
  event.waitUntil(job.then(r=>r.stored,()=>{}))
  event.respondWith(job.then(r=>r.response))
 }
})
