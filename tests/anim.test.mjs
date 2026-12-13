import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { encodeClip, decodeClip } from '../anim-pack.js';
import { retargetClip, restWorld, qmul, qinv, qang, qnorm, qrot, pose, footMin, skeletonsMatch } from '../anim-retarget.js';
import { createPackStore, createAnimationLibrary, skeletonFromObject } from '../anim-library.js';

const dir = path.resolve(import.meta.dirname, '../assets/animations');
const man = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
const packBytes = Object.fromEntries(Object.entries(man.packs).map(([n, p]) => [n, fs.readFileSync(path.join(dir, p.file))]));
let passed = 0; const t = async (name, fn) => { await fn(); passed++; console.log('ok  -', name); };
const decode = n => { const m = man.clips[n]; return decodeClip(new Uint8Array(packBytes[m.pack]).subarray(m.offset, m.offset + m.bytes), man.skeleton.length, m.keys); };
const skel = () => man.skeleton.map(b => ({ ...b, t: [...b.t], q: [...b.q] }));

await t('pack format round-trips: quantisation error < 5e-5, constants stay constant, pelvis floats exact', () => {
  const keys = 5, rnd = () => qnorm([Math.random() - .5, Math.random() - .5, Math.random() - .5, Math.random() - .5]);
  const anim = new Float32Array(keys * 4); for (let k = 0; k < keys; k++) anim.set(rnd(), k * 4);
  const clip = { keys, bones: [{ constant: true, q: new Float32Array(rnd()) }, { constant: false, q: anim }], pelvisT: new Float32Array([...Array(keys * 3).keys()].map(i => i * 0.137)) };
  const back = decodeClip(encodeClip(clip, 2), 2, keys);
  assert.ok(back.bones[0].constant && !back.bones[1].constant);
  for (let i = 0; i < 4; i++) assert.ok(Math.abs(back.bones[0].q[i] - clip.bones[0].q[i]) < 5e-5);
  for (let i = 0; i < anim.length; i++) assert.ok(Math.abs(back.bones[1].q[i] - anim[i]) < 5e-5);
  assert.deepEqual([...back.pelvisT], [...clip.pelvisT]);
  assert.throws(() => decodeClip(new Uint8Array(10), 2, keys), /corrupt|Offset/i);
  const good = encodeClip(clip, 2); assert.throws(() => decodeClip(good.subarray(0, good.length - 2), 2, keys));
});

await t('manifest accounts for every source animation: 43 = 38 packed + 5 rejected (with reasons)', () => {
  assert.equal(Object.keys(man.clips).length, 38); assert.equal(Object.keys(man.rejected).length, 5);
  for (const r of Object.values(man.rejected)) assert.ok(r.length > 10);
  assert.ok('A_TPose' in man.rejected);
  assert.equal(man.source.licence, 'CC0 1.0'); assert.equal(man.skeleton.length, 65); assert.equal(man.fps, 30);
});

await t('all 12 requested categories are present (or deliberately empty) and every packed clip has one', () => {
  const want = ['idle', 'walk_run', 'sprint', 'jump_land', 'crouch_stealth', 'combat', 'reactions', 'fall_death', 'sitting', 'interaction', 'swimming', 'other'];
  const have = new Set(Object.values(man.clips).map(c => c.category));
  for (const c of have) assert.ok(want.includes(c), 'unexpected category ' + c);
  for (const c of want) assert.ok(have.has(c), 'category with no clips: ' + c);
});

await t('every packed clip decodes: finite, unit quaternions, duration = (keys-1)/30, offsets tile the pack exactly', () => {
  const used = {};
  for (const [name, m] of Object.entries(man.clips)) {
    const c = decode(name); assert.equal(c.keys, m.keys); assert.ok(Math.abs(m.duration - (m.keys - 1) / 30) < 1e-3, name);
    for (const b of c.bones) { for (let i = 0; i < b.q.length; i += 4) { assert.ok(b.q.slice(i, i + 4).every(Number.isFinite)); assert.ok(Math.abs(Math.hypot(b.q[i], b.q[i + 1], b.q[i + 2], b.q[i + 3]) - 1) < 1e-4, name + ' not unit'); } }
    if (c.pelvisT) assert.ok(c.pelvisT.every(Number.isFinite));
    (used[m.pack] ||= []).push([m.offset, m.bytes]);
  }
  for (const [p, spans] of Object.entries(used)) { spans.sort((a, b) => a[0] - b[0]); let o = 0; for (const [off, len] of spans) { assert.equal(off, o, `${p} gap/overlap`); o += len; } assert.equal(o, man.packs[p].bytes); assert.equal(packBytes[p].length, man.packs[p].bytes); }
});

await t('size budget: core pack < 150 KB, all packs < 600 KB, source was ~15.9 MB', () => {
  assert.ok(man.packs.core.bytes < 150 * 1024); const total = Object.values(man.packs).reduce((a, p) => a + p.bytes, 0); assert.ok(total < 600 * 1024, 'total ' + total);
});

await t('locomotion clips carry measured authored speeds (walk < jog < sprint)', () => {
  assert.ok(man.clips.Walk_Loop.speed < man.clips.Jog_Fwd_Loop.speed && man.clips.Jog_Fwd_Loop.speed < man.clips.Sprint_Loop.speed);
});

await t('retarget onto the SAME skeleton is the identity (world rotations preserved to < 0.01°)', () => {
  const s = skel(), c = decode('Walk_Loop'), r = retargetClip(c, s, s);
  for (let f = 0; f < c.keys; f += 5) { const a = pose(s, c, f), b = pose(s, r, f); a.W.forEach((w, i) => assert.ok(qang(w, b.W[i]) < 1.7e-4, `bone ${s[i].name} frame ${f}`)); }
});

// A target with different rest rotations AND bone lengths, like Marcus/Rosa vs UAL.
const variant = (seed) => {
  const s = skel(); let k = seed;
  const rnd = () => (k = (k * 16807) % 2147483647) / 2147483647 - 0.5;
  s.forEach((b, i) => { if (i === 0) return; const a = rnd() * 0.5, ax = [rnd(), rnd(), rnd()], l = Math.hypot(...ax) || 1, sn = Math.sin(a / 2); b.q = qnorm(qmul([ax[0] / l * sn, ax[1] / l * sn, ax[2] / l * sn, Math.cos(a / 2)], b.q)); b.t = b.t.map(v => v * (0.75 + (rnd() + 0.5) * 0.4)); });
  return s;
};
await t('retarget invariant: world-space swing relative to rest is identical on skeletons with different rests/lengths', () => {
  for (const seed of [3, 11, 29]) {
    const s = skel(), v = variant(seed), rs = restWorld(s), rv = restWorld(v);
    for (const name of ['Walk_Loop', 'Sprint_Loop', 'Punch_Cross', 'Sitting_Enter', 'Swim_Fwd_Loop']) {
      const c = decode(name), r = retargetClip(c, s, v);
      for (let f = 0; f < c.keys; f += 7) { const a = pose(s, c, f), b = pose(v, r, f); a.W.forEach((w, i) => { const da = qmul(w, qinv(rs.W[i])), db = qmul(b.W[i], qinv(rv.W[i])); assert.ok(qang(da, db) < 1e-3, `seed ${seed} ${name} bone ${s[i].name}`); }); }
    }
  }
});

await t('mismatched skeletons are rejected, never silently retargeted', () => {
  const s = skel(), bad = skel(); bad[10].name = 'hand_L_wrong'; assert.equal(skeletonsMatch(s, bad), false);
  assert.throws(() => retargetClip(decode('Idle_Loop'), s, bad), /skeleton mismatch/);
  const fewer = s.slice(0, 40); assert.throws(() => retargetClip(decode('Idle_Loop'), s, fewer), /skeleton mismatch/);
});

await t('ground-contact fix: taller/longer-legged target keeps foot clearance within 0.5 cm of the source on locomotion clips', () => {
  const s = skel(), v = s.map(b => ({ ...b, t: b.t.map(x => x * (['thigh_l', 'thigh_r', 'calf_l', 'calf_r', 'pelvis'].includes(b.name) ? 1.12 : 1)) }));
  for (const n of ['Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Crouch_Fwd_Loop']) {
    const c = decode(n), src = footMin(s, c), raw = footMin(v, retargetClip(c, s, v)), fix = footMin(v, retargetClip(c, s, v, { groundFix: true }));
    assert.ok(Math.abs(fix - src) < 0.005, `${n}: fixed ${fix} vs source ${src}`);
    assert.ok(Math.abs(fix - src) <= Math.abs(raw - src) + 1e-9, `${n}: fix must not make it worse`);
  }
});

await t('pelvis translation scales with hip height so stride/bob match a bigger character', () => {
  const s = skel(), v = s.map(b => ({ ...b, t: b.name === 'pelvis' ? [b.t[0], b.t[1], b.t[2] * 1.1] : b.t }));
  const c = decode('Jog_Fwd_Loop'), r = retargetClip(c, s, v, { hipRatio: 1.1 }), pi = s.findIndex(b => b.name === 'pelvis');
  const bob = x => { let lo = 1e9, hi = -1e9; for (let f = 0; f < c.keys; f++) { lo = Math.min(lo, x.pelvisT[f * 3 + 2]); hi = Math.max(hi, x.pelvisT[f * 3 + 2]); } return hi - lo; };
  assert.ok(Math.abs(bob(r) / bob(c) - 1.1) < 1e-3); assert.ok(Math.abs(r.pelvisT[2] - (v[pi].t[2] + (c.pelvisT[2] - s[pi].t[2]) * 1.1)) < 1e-5);
});

/* ---------- loading strategy ---------- */
const fakeFetch = (log, failOnce = new Set()) => async url => {
  log.push(url);
  const name = url.split('/').pop();
  if (failOnce.has(name)) { failOnce.delete(name); return { ok: false, status: 503 }; }
  if (name === 'manifest.json') return { ok: true, json: async () => man };
  const file = Object.values(man.packs).find(p => p.file === name); const b = fs.readFileSync(path.join(dir, name));
  return { ok: true, arrayBuffer: async () => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength), status: 200, file };
};
await t('loading: only the manifest + core are fetched at start; other packs wait until requested', async () => {
  const log = [], st = createPackStore({ fetchImpl: fakeFetch(log) }); await st.init(); await st.loadPack('core');
  assert.deepEqual(log, ['assets/animations/manifest.json', 'assets/animations/core.pack']); assert.deepEqual(st.resident, ['core']); assert.ok(st.residentBytes < 150 * 1024);
});
await t('loading: concurrent requests for the same pack share ONE fetch; repeats are cached', async () => {
  const log = [], st = createPackStore({ fetchImpl: fakeFetch(log) });
  await Promise.all([st.loadPack('combat'), st.loadPack('combat'), st.loadPack('combat')]); await st.loadPack('combat');
  assert.equal(log.filter(u => u.endsWith('combat.pack')).length, 1);
});
await t('loading: LRU eviction keeps core pinned and respects maxResident; evicted packs notify the cache', async () => {
  const log = [], evicted = [], st = createPackStore({ fetchImpl: fakeFetch(log), maxResident: 2, onEvict: (p, clips) => evicted.push([p, clips.length]) });
  await st.loadPack('core'); for (const p of ['combat', 'social', 'swim']) await st.loadPack(p);
  assert.ok(st.has('core')); assert.equal(st.resident.length, 3); assert.ok(!st.has('combat') && st.has('social') && st.has('swim')); assert.deepEqual(evicted, [['combat', 10]]);
  await st.loadPack('social'); await st.loadPack('interact'); assert.ok(!st.has('swim') && st.has('social'), 'touching a pack refreshes its recency');
  assert.throws(() => st.source('Punch_Jab'), /not loaded/);
});
await t('loading: failed fetch is reported and NOT cached, retry succeeds; size mismatch is detected', async () => {
  const log = [], st = createPackStore({ fetchImpl: fakeFetch(log, new Set(['swim.pack'])) });
  await assert.rejects(st.loadPack('swim'), /HTTP 503/); assert.ok(!st.has('swim')); await st.loadPack('swim'); assert.ok(st.has('swim'));
  const bad = createPackStore({ fetchImpl: async u => u.endsWith('manifest.json') ? { ok: true, json: async () => man } : { ok: true, arrayBuffer: async () => new ArrayBuffer(10) } });
  await assert.rejects(bad.loadPack('core'), /size/); await assert.rejects(bad.loadPack('nope'), /unknown animation pack/);
});

/* ---------- three.js glue with stubs ---------- */
class Track { constructor(name, times, values) { this.name = name; this.times = times; this.values = values; } }
const THREE = { QuaternionKeyframeTrack: Track, VectorKeyframeTrack: Track, AnimationClip: class { constructor(n, d, tr) { this.name = n; this.duration = d; this.tracks = tr; } } };
const makeRig = (mutate) => {
  const nodes = new Map(); const root = { getObjectByName: n => nodes.get(n), children: [] };
  man.skeleton.forEach((b, i) => { const o = { name: b.name, position: { x: b.t[0], y: b.t[1], z: b.t[2] }, quaternion: { x: b.q[0], y: b.q[1], z: b.q[2], w: b.q[3] }, parent: null }; nodes.set(b.name, o); });
  man.skeleton.forEach((b, i) => { nodes.get(b.name).parent = b.parent < 0 ? { name: 'Armature' } : nodes.get(man.skeleton[b.parent].name); });
  mutate?.(nodes); return root;
};
await t('library: registers a matching character, builds a retargeted AnimationClip once, caches it, drops it on eviction', async () => {
  const log = [], lib = createAnimationLibrary(THREE, { fetchImpl: fakeFetch(log), maxResident: 1 }); await lib.ready;
  assert.deepEqual(lib.registerCharacter('marcus', makeRig()), { ok: true });
  assert.equal(lib.getClip('marcus', 'Walk_Loop'), null, 'null until its pack is resident');
  await lib.ensurePack('core'); const c = lib.getClip('marcus', 'Walk_Loop');
  assert.equal(c.name, 'Walk_Loop'); assert.ok(Math.abs(c.duration - 1.3333) < 1e-3); assert.equal(c.tracks.length, 66);
  assert.ok(c.tracks.some(x => x.name === 'pelvis.position') && c.tracks.some(x => x.name === 'thigh_l.quaternion'));
  assert.ok(c.tracks.every(x => x.times.length * (x.name.endsWith('position') ? 3 : 4) === x.values.length));
  assert.ok(c.tracks.some(x => x.times.length === 2), 'constant tracks compressed to 2 keys');
  assert.equal(lib.getClip('marcus', 'Walk_Loop'), c, 'cached instance');
  await lib.ensureCategory('combat'); await lib.ensureCategory('swimming');                  // maxResident=1 -> combat evicted
  assert.equal(lib.getClip('marcus', 'Punch_Jab'), null, 'evicted clip is not served stale');
  assert.ok(lib.getClip('marcus', 'Walk_Loop'), 'pinned core clips survive');
});
await t('library: refuses characters whose skeleton does not match, with a reason', async () => {
  const lib = createAnimationLibrary(THREE, { fetchImpl: fakeFetch([]) }); await lib.ready;
  assert.match(lib.registerCharacter('x', makeRig(n => n.delete('hand_l'))).reason, /missing bone 'hand_l'/);
  assert.match(lib.registerCharacter('y', makeRig(n => { n.get('hand_l').parent = { name: 'wrong' }; })).reason, /parent/);
  assert.equal(lib.getClip('x', 'Idle_Loop'), null);
});
await t('library: an unavailable manifest degrades gracefully (ready=false, no throw)', async () => {
  const lib = createAnimationLibrary(THREE, { fetchImpl: async () => ({ ok: false, status: 404 }) }); assert.equal(await lib.ready, false);
});

console.log(`\n${passed} tests passed`);
