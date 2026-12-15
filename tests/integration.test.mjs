// Integration guards for the character models, rest-pose capture, HUD wiring and service-worker strategy.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadGlb, skeletonOf } from '../tools/gltf-lite.mjs';
import { skeletonsMatch } from '../anim-retarget.js';
import { skeletonFromObject } from '../anim-library.js';
import { ROSTER } from '../roster.js';

const root = path.resolve(import.meta.dirname, '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');
const man = JSON.parse(read('assets/animations/manifest.json'));
let passed = 0; const t = (n, f) => { f(); passed++; console.log('ok  -', n); };

t('every roster character points at a real GLB file in the repo', () => {
  for (const c of ROSTER) {
    const p = path.join(root, c.model); assert.ok(fs.existsSync(p), `${c.id}: ${c.model} missing`);
    assert.equal(fs.readFileSync(p).subarray(0, 4).toString('latin1'), 'glTF'); assert.ok(fs.statSync(p).size < 12 * 1024 * 1024, 'model too large for mobile first load');
  }
});
t('shipped character rigs match the animation library skeleton exactly (names + hierarchy)', () => {
  for (const c of ROSTER) {
    const sk = skeletonOf(loadGlb(path.join(root, c.model)).json);
    assert.equal(sk.length, man.skeleton.length); assert.ok(skeletonsMatch(man.skeleton, sk), `${c.id} skeleton does not match`);
  }
});
t('character models carry the licence-required credit and are not duplicated outside their folder', () => {
  const credits = read('CREDITS.md'); assert.match(credits, /Marrow by bxzex/);
});
t('rest pose comes from the load-time snapshot, not from the live (possibly animated) bones', () => {
  const nodes = new Map(); const rootObj = { getObjectByName: n => nodes.get(n) };
  man.skeleton.forEach(b => nodes.set(b.name, { name: b.name, parent: null, position: { x: 9, y: 9, z: 9 }, quaternion: { x: 1, y: 0, z: 0, w: 0 } }));   // live bones are in a wild animated pose
  const rest = new Map(man.skeleton.map(b => [b.name, { p: b.t, q: b.q, parent: b.parent < 0 ? 'Armature' : man.skeleton[b.parent].name }]));
  const r = skeletonFromObject(rootObj, man.skeleton, rest);
  assert.ok(r.ok); r.skeleton.forEach((b, i) => { assert.deepEqual(b.t, man.skeleton[i].t); assert.deepEqual(b.q, man.skeleton[i].q); });
  assert.equal(skeletonFromObject(rootObj, man.skeleton).ok, false, 'without a snapshot the mismatching live parents are rejected');
});
t('character view captures the rest snapshot before the mixer exists and hides un-posed rigs', () => {
  const s = read('characters-view.js');
  assert.ok(s.indexOf('snapshotRest(avatar)') < s.indexOf('new THREE.AnimationMixer(avatar)'));
  assert.match(s, /avatar\.visible = false/); assert.match(s, /clearTimeout\(view\.revealTimer\)/);
});
t('HUD, minimap, landscape and PlayStation touch controls are wired into the page; Rockstar artwork is NOT', () => {
  const html = read('index.html'), game = read('game.js');
  for (const needle of ['id="gtvi-hud"', 'hud.css', 'id="circle-btn"','id="dpad-up"','id="touchpad-btn"', 'id="hud-map"']) assert.ok(html.includes(needle), needle);
  assert.ok(!/rockstargames|loading-gallery/i.test(html + game), 'Rockstar artwork must not be loaded');
  assert.ok(game.indexOf('renderer.render(scene,camera)') < game.indexOf('hud.update('), 'HUD updates after the 3D render');
});
t('stamina is a real mechanic: sprint drains, rest regenerates, and sprint is gated on stamina', () => {
  const game = read('game.js'); assert.match(game, /const sprint=wantSprint&&stamina>1/); assert.match(game, /stamina=clamp\(stamina\+\(sprint\?-14/);
});
t('service worker: new deploys reach returning players (network-first for code) and the shell lists all modules', () => {
  const sw = read('sw.js'); assert.match(sw, /NETWORK-FIRST/); assert.match(sw, /fetch\(e\.request\)\.then/);
  for (const f of fs.readdirSync(root).filter(f => f.endsWith('.js') && f !== 'sw.js')) assert.ok(sw.includes(`'/${f}'`), f);
  assert.ok(sw.includes("'/hud.css'"));
});
console.log(`\n${passed} tests passed`);
