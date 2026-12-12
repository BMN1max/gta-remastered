const CACHE='gtvi-remastered-leonida-v16';
const CACHE_PREFIX='gtvi-remastered-leonida-';
const DATA_PREFIX='/fbritoferreira/gta6/0ca313cea7669f199317cad818b9499f43aa8b26/public/data/';
const SHELL=['/','/index.html','/style.css','/hud.css','/loading-gallery.css','/loading-gallery.js','/hud.js','/orientation.js','/game.js','/leonida-world.js','/geom.js','/movement.js','/camera-rig.js','/roster.js','/characters-view.js','/arch.js','/city-gen.js','/textures.js','/atmosphere.js','/world-streamer.js','/world-terrain.js','/world-heightfield.js','/manifest.webmanifest','/assets/loading-fallback.svg','/assets/gta-remastered-icon.svg','/assets/gta-remastered-icon-192.png'];
const CACHEABLE_EXTERNAL_HOSTS=new Set(['cdn.jsdelivr.net','tevy.dev']);

self.addEventListener('install',e=>e.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 await cache.addAll(SHELL);
 // Keep previously downloaded Leonida map data when rotating the app-shell cache.
 const keys=await caches.keys();
 for(const key of keys.filter(k=>k.startsWith(CACHE_PREFIX)&&k!==CACHE)){
  const previous=await caches.open(key);
  for(const request of await previous.keys()){
   const url=new URL(request.url);
   if(url.origin==='https://raw.githubusercontent.com'&&url.pathname.startsWith(DATA_PREFIX)){
    const response=await previous.match(request);
    if(response)await cache.put(request,response);
   }
  }
 }
 await self.skipWaiting();
})()));

self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k.startsWith(CACHE_PREFIX)&&k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));

self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method==='GET'&&u.origin==='https://raw.githubusercontent.com'&&u.pathname.startsWith(DATA_PREFIX)){
  e.respondWith(caches.open(CACHE).then(async cache=>{
   const cached=await cache.match(e.request);
   if(cached)return cached;
   const response=await fetch(e.request);
   if(response.ok)await cache.put(e.request,response.clone());
   return response;
  }));
  return;
 }
 if(e.request.method==='GET'&&CACHEABLE_EXTERNAL_HOSTS.has(u.hostname)){
  e.respondWith(caches.open(CACHE).then(async cache=>{
   const cached=await cache.match(e.request);
   if(cached)return cached;
   const response=await fetch(e.request);
   if(response.ok&&response.type!=='opaque')await cache.put(e.request,response.clone());
   return response;
  }));
  return;
 }
 if(u.origin===location.origin&&e.request.method==='GET'){
  e.respondWith(caches.open(CACHE).then(async cache=>{
   const cached=await cache.match(e.request);
   if(cached)return cached;
   const response=await fetch(e.request);
   if(response.ok)await cache.put(e.request,response.clone());
   return response;
  }));
 }
});
