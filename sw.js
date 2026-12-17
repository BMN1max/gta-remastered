const CACHE='bmn-drive-simulator-v10';
const DATA_PREFIX='/fbritoferreira/gta6/0ca313cea7669f199317cad818b9499f43aa8b26/public/data/';
const SHELL=['/', '/index.html', '/style.css', '/hud.css', '/mobile-controls.css', '/loading-gallery.css', '/anim-library.js', '/audio-engine.js', '/anim-pack.js', '/anim-retarget.js', '/arch.js', '/atmosphere.js', '/camera-rig.js', '/camera-settings.js', '/character-scale.js', '/characters-view.js', '/city-gen.js', '/economy.js', '/game.js', '/geom.js', '/hud.js', '/leonida-world.js', '/loading-gallery.js', '/movement.js', '/orientation.js', '/roster.js', '/settings.js', '/textures.js', '/vehicle-spec.js', '/vehicle-dynamics.js', '/world-heightfield.js', '/world-streamer.js', '/world-terrain.js', '/manifest.webmanifest', '/assets/loading-cars.webp', '/assets/bmn-drive-icon.svg'];
// App code/markup/styles: NETWORK-FIRST so a new deploy reaches returning players immediately; the cache is the offline fallback.
// Big immutable-ish assets (animation packs, character GLBs, map slices): cache-first, filled lazily on first use.
const CODE=/\.(?:js|css|html|json|webmanifest)$|\/$/;
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url);
 if(e.request.method!=='GET')return;
 if(u.origin==='https://raw.githubusercontent.com'&&u.pathname.startsWith(DATA_PREFIX)){
  e.respondWith(caches.open(CACHE).then(async cache=>{
   const cached=await cache.match(e.request);
   if(cached)return cached;
   const response=await fetch(e.request);
   if(response.ok)await cache.put(e.request,response.clone());
   return response;
  }));
  return;
 }
 if(u.origin!==location.origin)return;
 const networkFirst=CODE.test(u.pathname)&&!u.pathname.startsWith('/assets/animations/');
 if(networkFirst){
  e.respondWith(fetch(e.request).then(r=>{if(r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));}return r;}).catch(()=>caches.match(e.request)));
  return;
 }
 e.respondWith(caches.match(e.request).then(hit=>hit||fetch(e.request).then(r=>{
  if(r.ok){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));}
  return r;
 })));
});
