const CACHE='gta-remastered-leonida-v10';
const DATA_PREFIX='/fbritoferreira/gta6/0ca313cea7669f199317cad818b9499f43aa8b26/public/data/';
const SHELL=['/','/index.html','/style.css','/game.js','/leonida-world.js','/geom.js','/movement.js','/camera-rig.js','/roster.js','/characters-view.js','/anim-pack.js','/anim-retarget.js','/anim-library.js','/hud.js','/settings.js','/orientation.js','/world-heightfield.js','/world-streamer.js','/world-terrain.js','/loading-gallery.js','/loading-gallery.css','/assets/loading-fallback.svg','/assets/animations/manifest.json','/assets/animations/core.pack','/arch.js','/city-gen.js','/textures.js','/atmosphere.js','/manifest.webmanifest'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method==='GET'&&u.origin==='https://tevy.dev'&&u.pathname.startsWith('/models/')){
  e.respondWith(caches.open(CACHE).then(async cache=>{
   const cached=await cache.match(e.request);
   if(cached)return cached;
   const response=await fetch(e.request);
   if(response.ok)await cache.put(e.request,response.clone());
   return response;
  }));
  return;
 }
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
 if(u.origin===location.origin&&e.request.method==='GET'){
  e.respondWith(caches.match(e.request).then(hit=>hit||fetch(e.request).then(r=>{
   if(r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));}
   return r;
  })));
 }
});
