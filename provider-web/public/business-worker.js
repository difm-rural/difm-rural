// Cache only a credential-free shell and its immutable Next assets. No signed-in
// HTML, RSC, API requests, customer records, or photo URLs enter Cache Storage.
const prefix='rc-business-shell-'
const shell='/my-business/offline'
const cacheName=prefix+new URL(self.location.href).searchParams.get('build')
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const page=await fetch(shell,{credentials:'omit',cache:'no-store'})
 const html=await page.clone().text()
 if(!page.ok||page.redirected||!html.includes('data-business-shell="anonymous"'))throw Error('Invalid diary shell')
 const cache=await caches.open(cacheName)
 const assets=[...new Set(Array.from(html.matchAll(/(?:src|href)="(\/_next\/static\/[^"]+)"/g),m=>m[1].replaceAll('&amp;','&')))]
 if(!assets.some(a=>a.includes('.js')))throw Error('Missing diary scripts')
 await cache.addAll(assets.map(url=>new Request(url,{credentials:'omit'})))
 await cache.put(shell,page)
 await self.skipWaiting()
})()))
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith(prefix)&&key!==cacheName)await caches.delete(key)
 await self.clients.claim()
})()))
self.addEventListener('fetch',event=>{
 const req=event.request,url=new URL(req.url)
 if(req.method!=='GET'||url.origin!==self.location.origin)return
 if(url.pathname.startsWith('/_next/static/')){
  event.respondWith(caches.open(cacheName).then(async cache=>(await cache.match(req))||fetch(req)))
 }else if(req.mode==='navigate'&&['/my-business',shell].includes(url.pathname)){
  event.respondWith(fetch(req).catch(async()=> (await caches.open(cacheName)).match(shell)))
 }
})
