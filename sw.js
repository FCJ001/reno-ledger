// Only the generic app and sealed originals are cacheable. Never store cloud requests.
const scope=self.registration.scope, cacheName='reno-ledger-shell-v1'
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()))
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()))
async function page(cache,url,mode){
 const res=await fetch(url,{cache:mode,credentials:'omit',redirect:'error'})
 if(res.ok&&res.headers.get('content-type')?.includes('text/html')){
  const copy=res.clone()
  await cache.put(scope,copy).catch(()=>{})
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
  if(!await cache.match(scope))await page(cache,url.href,'force-cache')
 })().catch(()=>{}))
})
self.addEventListener('fetch',event=>{
 const req=event.request
 if(req.method!=='GET'||!req.url.startsWith(scope))return
 const path=req.url.slice(scope.length).split(/[?#]/)[0]
 if(req.mode==='navigate'&&(path===''||path==='index.html')){
  const cache=caches.open(cacheName)
  const saved=cache.then(c=>c.match(scope))
  const fresh=cache.then(c=>page(c,req.url.split('#')[0],'no-cache'))
  event.waitUntil(fresh.then(()=>{},()=>{}))
  // Reload or follow an explicit version link to request a fresh copy.
  const explicit=req.cache==='reload'||req.cache==='no-cache'||new URL(req.url).searchParams.has('v')
  event.respondWith((async()=>{
   const cached=await saved
   if(!cached)return fresh
   if(!explicit)return cached
   return Promise.race([fresh.then(r=>r.ok?r:cached,()=>cached),new Promise(r=>setTimeout(()=>r(cached),1000))])
  })().catch(()=>fetch(req)))
 }else if(/^sealed\/(img|small)-[0-9]+\.bin$/.test(path)){
  event.respondWith((async()=>{
   const cache=await caches.open(cacheName), old=await cache.match(req)
   if(old)return old
   const res=await fetch(req)
   if(res.ok&&res.status===200)await cache.put(req,res.clone()).catch(()=>{})
   return res
  })().catch(()=>fetch(req)))
 }
})
