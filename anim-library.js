/* GTA Remastered — animation library runtime (loading strategy + per-character retargeting).

   Memory strategy
     - only `core` (idle, walk, jog, sprint, jump, crouch, driving; ~117 KB) is loaded at start and is pinned;
     - other packs (combat, reactions, social/sitting, interact, swim) load on first request;
     - at most `maxResident` non-core packs stay in memory; the least-recently-used is evicted and the retargeted
       clips built from it are dropped too;
     - concurrent requests for one pack share a single fetch; a failed fetch is not cached (retry is possible);
     - clips are retargeted lazily, once per character, only when first asked for.

   createPackStore / retarget logic is pure and unit-tested; createAnimationLibrary adds the three.js glue. */
import { decodeClip } from './anim-pack.js';
import { retargetClip, skeletonsMatch } from './anim-retarget.js';

export function createPackStore({ baseUrl = 'assets/animations/', fetchImpl = (...a) => fetch(...a), maxResident = 3, onEvict = () => {} } = {}) {
  const raw = new Map(), inflight = new Map(), lru = [];     // raw: pack -> Uint8Array
  let manifest = null;
  const touch = n => { const i = lru.indexOf(n); if (i >= 0) lru.splice(i, 1); lru.push(n); };
  const store = {
    get manifest() { return manifest; },
    get resident() { return [...raw.keys()]; },
    get residentBytes() { let s = 0; for (const b of raw.values()) s += b.byteLength; return s; },
    async init() {
      if (manifest) return manifest;
      const r = await fetchImpl(baseUrl + 'manifest.json');
      if (!r.ok) throw new Error('animation manifest HTTP ' + r.status);
      manifest = await r.json(); return manifest;
    },
    has: pack => raw.has(pack),
    async loadPack(name) {
      const man = await store.init(), meta = man.packs[name];
      if (!meta) throw new Error('unknown animation pack: ' + name);
      if (raw.has(name)) { touch(name); return raw.get(name); }
      if (!inflight.has(name)) {
        inflight.set(name, (async () => {
          try {
            const r = await fetchImpl(baseUrl + meta.file);
            if (!r.ok) throw new Error(`pack ${name} HTTP ${r.status}`);
            const bytes = new Uint8Array(await r.arrayBuffer());
            if (bytes.byteLength !== meta.bytes) throw new Error(`pack ${name} size ${bytes.byteLength} != manifest ${meta.bytes}`);
            raw.set(name, bytes); touch(name);
            // evict least-recently-used non-core packs beyond the budget
            const evictable = () => lru.filter(n => n !== 'core' && raw.has(n));
            while (evictable().length > maxResident) { const v = evictable()[0]; raw.delete(v); lru.splice(lru.indexOf(v), 1); onEvict(v, man.packs[v].clips); }
            return bytes;
          } finally { inflight.delete(name); }
        })());
      }
      return inflight.get(name);
    },
    /* Decoded SOURCE clip (UAL skeleton space). The pack must be resident. */
    source(clipName) {
      const m = manifest?.clips[clipName]; if (!m) throw new Error('unknown clip: ' + clipName);
      const bytes = raw.get(m.pack); if (!bytes) throw new Error(`pack '${m.pack}' for clip ${clipName} is not loaded`);
      touch(m.pack);
      return decodeClip(bytes.subarray(m.offset, m.offset + m.bytes), manifest.skeleton.length, m.keys);
    }
  };
  return store;
}

/* Skeleton of a loaded character in the manifest's bone order, using the bones' REST transforms.
   Call before any animation is played on the character. */
export function skeletonFromObject(root, manifestSkeleton, rest = null) {
  const out = [];
  for (const b of manifestSkeleton) {
    const bone = root.getObjectByName(b.name);
    if (!bone) return { ok: false, reason: `missing bone '${b.name}'` };
    const pn = b.parent < 0 ? null : manifestSkeleton[b.parent].name;
    const r = rest?.get(b.name);                                   // synchronous snapshot taken at load time (preferred)
    const parentName = r ? r.parent : bone.parent?.name;
    if (pn && parentName !== pn) return { ok: false, reason: `bone '${b.name}' parent is '${parentName}', expected '${pn}'` };
    out.push(r ? { name: b.name, parent: b.parent, t: r.p, q: r.q }
      : { name: b.name, parent: b.parent, t: [bone.position.x, bone.position.y, bone.position.z], q: [bone.quaternion.x, bone.quaternion.y, bone.quaternion.z, bone.quaternion.w] });
  }
  return { ok: true, skeleton: out };
}

export function createAnimationLibrary(THREE, opts = {}) {
  const characters = new Map(), cache = new Map();            // cache: `${charId}|${clip}` -> AnimationClip
  const store = createPackStore({
    ...opts,
    onEvict: (pack, clipNames) => { for (const k of [...cache.keys()]) if (clipNames.includes(k.split('|')[1])) cache.delete(k); }
  });
  const lib = {
    store,
    ready: store.init().then(() => true, e => { console.warn('[animations] library unavailable:', e.message); return false; }),
    get manifest() { return store.manifest; },
    /* Returns { ok, reason }. */
    registerCharacter(id, root, rest = null) {
      const man = store.manifest; if (!man) return { ok: false, reason: 'manifest not loaded' };
      const r = skeletonFromObject(root, man.skeleton, rest);
      if (!r.ok) return r;
      characters.set(id, r.skeleton);
      return { ok: true };
    },
    ensurePack: name => store.loadPack(name),
    ensureCategory(category) {
      const packs = new Set(Object.values(store.manifest.clips).filter(c => c.category === category).map(c => c.pack));
      return Promise.all([...packs].map(p => store.loadPack(p)));
    },
    speedOf: clip => store.manifest.clips[clip]?.speed,
    /* three.js AnimationClip for this character, retargeted on first use. Null if unavailable. */
    getClip(id, clipName) {
      const key = id + '|' + clipName;
      if (cache.has(key)) return cache.get(key);
      const skel = characters.get(id), man = store.manifest, meta = man?.clips[clipName];
      if (!skel || !meta || !store.has(meta.pack)) return null;
      const rt = retargetClip(store.source(clipName), man.skeleton, skel, { groundFix: !!meta.grounded });
      const times = new Float32Array(rt.keys); for (let i = 0; i < rt.keys; i++) times[i] = i / man.fps;
      const end = new Float32Array([0, meta.duration]), tracks = [];
      skel.forEach((b, i) => {
        const t = rt.bones[i];
        tracks.push(t.constant ? new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, end, new Float32Array([...t.q, ...t.q]))
          : new THREE.QuaternionKeyframeTrack(`${b.name}.quaternion`, times, t.q));
      });
      if (rt.pelvisT) tracks.push(new THREE.VectorKeyframeTrack('pelvis.position', times, rt.pelvisT));
      const clip = new THREE.AnimationClip(clipName, meta.duration, tracks);
      cache.set(key, clip);
      return clip;
    }
  };
  return lib;
}
