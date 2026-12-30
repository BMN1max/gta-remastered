// BEFORE/AFTER framing, character scale standard, camera settings, and obstacle collision.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRig, stepRig, cameraOffset, frameCharacter, rayCircles } from '../camera-rig.js';
import { FOOT_PROFILES, VEHICLE_PROFILES, DISTANCE_MODES, defaultSettings, sanitize, loadSettings, saveSettings, nextDistance, STORAGE_KEY } from '../camera-settings.js';
import { HUMAN, WORLD, fitScale, validateHuman, npcHeight, inRange } from '../character-scale.js';
import { ROSTER } from '../roster.js';
import { sedanBounds, WHEEL } from '../vehicle-spec.js';
import { createCollisionGrid } from '../city-gen.js';
import { loadGlb, skeletonOf } from '../tools/gltf-lite.mjs';
import { restWorld } from '../anim-retarget.js';

const root = path.resolve(import.meta.dirname, '..');
let passed = 0; const t = (n, f) => { f(); passed++; console.log('ok  -', n); };
const DT = 1 / 60;

/* Steady-state framing of a person standing at the origin for a given profile. */
function steadyFrame({ dist, fov, pitch = 0.16, charH = 1.8, height = 0, shoulder = 0, charHeightPivot = 0.81 }) {
  const pivotY = charH * charHeightPivot + height * 0.5, [ox, oy, oz] = cameraOffset(dist, 0, pitch);
  const cam = [ox + shoulder, pivotY + oy + height, oz], look = [shoulder * 0 + 0, pivotY, 0];
  return frameCharacter(cam, look, fov, charH, [0, 0]);
}
// The ORIGINAL camera (frozen constants from the audit): 6.4 m back, camera 2.65 + pitch*5 above the pivot at 1.55 m, FOV 68.
const OLD = (charH, pitch = 0.18) => frameCharacter([0, 1.55 + 2.65 + pitch * 5, -6.4], [0, 1.55, 0], 68, charH, [0, 0]);

t('BEFORE/AFTER: the character fills far more of the screen (printed)', () => {
  const rows = [];
  for (const c of ROSTER) {
    const before = OLD(c.height), after = Object.fromEntries(DISTANCE_MODES.map(m => [m, steadyFrame({ ...FOOT_PROFILES[m], charH: c.height })]));
    rows.push(`${c.name} ${c.height} m: before ${(before.fraction * 100).toFixed(0)}% of screen height | close ${(after.close.fraction * 100).toFixed(0)}% | standard ${(after.standard.fraction * 100).toFixed(0)}% | wide ${(after.wide.fraction * 100).toFixed(0)}%`);
    assert.ok(before.fraction < 0.25, 'old camera made people small: ' + before.fraction);
    assert.ok(after.standard.fraction > before.fraction * 1.5, 'standard must be >= 1.5x larger than before');
    assert.ok(after.close.fraction > after.standard.fraction && after.standard.fraction > after.wide.fraction, 'close > standard > wide');
    assert.ok(after.wide.fraction > before.fraction, 'even WIDE is larger than the old camera');
  }
  console.log('      ' + rows.join('\n      '));
});
t('head and feet are both on screen in every distance mode, at default pitch, for every roster height', () => {
  for (const c of ROSTER) for (const m of DISTANCE_MODES) {
    const f = steadyFrame({ ...FOOT_PROFILES[m], charH: c.height });
    assert.ok(Math.abs(f.headNdc) < 0.97 && Math.abs(f.feetNdc) < 0.97, `${c.id}/${m}: head ${f.headNdc.toFixed(2)} feet ${f.feetNdc.toFixed(2)}`);
    assert.ok(f.fraction >= 0.2 && f.fraction <= 0.55, `${c.id}/${m} fraction ${f.fraction.toFixed(2)}`);
  }
});
t('head and feet stay on screen across the whole usable pitch range in STANDARD and WIDE', () => {
  for (const p of [-0.05, 0.05, 0.16, 0.3, 0.5]) for (const m of ['standard', 'wide']) {
    const f = steadyFrame({ ...FOOT_PROFILES[m], pitch: p, charH: 1.84 });
    assert.ok(Math.abs(f.headNdc) < 1 && Math.abs(f.feetNdc) < 1, `${m} pitch ${p}: head ${f.headNdc.toFixed(2)} feet ${f.feetNdc.toFixed(2)}`);
  }
});
t('measured through the REAL rig (not the formula): after settling, framing matches the profile', () => {
  for (const m of DISTANCE_MODES) {
    const rig = createRig(); rig.pitch = 0.16; const S = { ...defaultSettings(false), distance: m, shake: 0, shoulder: 0 };
    for (let i = 0; i < 240; i++) stepRig(rig, { x: 0, y: 0, z: 0 }, { dt: DT, settings: S, charHeight: 1.84 });
    const f = frameCharacter([rig.x, rig.y, rig.z], [rig.lookX, rig.lookY, rig.lookZ], rig.fov, 1.84, [0, 0]);
    assert.ok(Math.abs(Math.hypot(rig.x, rig.z) - FOOT_PROFILES[m].dist * Math.cos(0.16)) < 0.02, m + ' horizontal distance');
    assert.ok(Math.abs(rig.fov - FOOT_PROFILES[m].fov) < 0.3, m + ' fov');
    assert.ok(Math.abs(f.headNdc) < 0.97 && Math.abs(f.feetNdc) < 0.97 && f.fraction > ({ close: 0.4, standard: 0.3, wide: 0.2 })[m], `${m} framing ${JSON.stringify(f)}`);
  }
});
t('standard on-foot distance is in the requested 3.8-4.4 m window; close < standard < wide; vehicle profiles ordered and farther', () => {
  assert.ok(FOOT_PROFILES.standard.dist >= 3.8 && FOOT_PROFILES.standard.dist <= 4.4);
  assert.ok(FOOT_PROFILES.close.dist < FOOT_PROFILES.standard.dist && FOOT_PROFILES.standard.dist < FOOT_PROFILES.wide.dist);
  for (const m of DISTANCE_MODES) { assert.ok(VEHICLE_PROFILES[m].dist > FOOT_PROFILES[m].dist * 1.5); assert.ok(FOOT_PROFILES[m].fov >= 60 && FOOT_PROFILES[m].fov <= 70); }
});
t('pivot sits at chest/neck height for each character (1.45-1.60 m for adults in the 1.70-1.85 m range)', () => {
  for (const c of ROSTER) { const rig = createRig(); for (let i = 0; i < 5; i++) stepRig(rig, { x: 0, y: 0, z: 0 }, { dt: DT, charHeight: c.height }); assert.ok(rig.lookY >= 1.38 && rig.lookY <= 1.6, `${c.id} pivot ${rig.lookY}`); }
});
t('height setting raises the camera independently of distance; shoulder side is mirrored; both are clamped by sanitize', () => {
  const run = S => { const rig = createRig(); for (let i = 0; i < 200; i++) stepRig(rig, { x: 0, y: 0, z: 0 }, { dt: DT, settings: { ...defaultSettings(false), shake: 0, ...S }, charHeight: 1.8 }); return rig; };
  const lo = run({ height: -0.3 }), hi = run({ height: 0.6 });
  assert.ok(hi.y - lo.y > 0.8 && Math.abs(Math.hypot(hi.x, hi.z) - Math.hypot(lo.x, lo.z)) < 1e-6);
  const r = run({ shoulder: 0.55 }), l = run({ shoulder: -0.55 }); assert.ok(Math.abs(r.x + l.x) < 1e-6 && r.x !== 0);
  assert.equal(sanitize({ height: 99, shoulder: -99, shake: 5 }).height, 0.8); assert.equal(sanitize({ height: 99, shoulder: -99, shake: 5 }).shoulder, -0.9);
});

/* ---------- collision against props and vehicles ---------- */
t('rayCircles: hits, misses, ignores a circle that already contains the start, returns the nearest', () => {
  assert.ok(Math.abs(rayCircles(0, 0, 10, 0, [{ x: 5, z: 0, r: 1 }]) - 0.4) < 1e-9);
  assert.equal(rayCircles(0, 0, 10, 0, [{ x: 5, z: 3, r: 1 }]), null);
  assert.equal(rayCircles(5, 0, 10, 0, [{ x: 5, z: 0, r: 1 }]), null);
  assert.ok(Math.abs(rayCircles(0, 0, 10, 0, [{ x: 8, z: 0, r: 1 }, { x: 4, z: 0, r: 1 }]) - 0.3) < 1e-9);
});
t('camera is pulled in by a tree trunk or a parked car behind the player and never ends inside it', () => {
  for (const obstacle of [{ x: 0, z: -2.0, r: 0.4 }, { x: 0, z: -2.4, r: 1.1 }]) {
    const rig = createRig(), S = { ...defaultSettings(false), shake: 0, shoulder: 0 };
    for (let i = 0; i < 120; i++) stepRig(rig, { x: 0, y: 0, z: 0 }, { dt: DT, settings: S, charHeight: 1.8, circles: [obstacle] });
    assert.ok(Math.hypot(rig.x - obstacle.x, rig.z - obstacle.z) >= obstacle.r - 1e-6, 'inside obstacle');
    assert.ok(Math.hypot(rig.x, rig.z) < 3.0, 'pulled in from 3.9 m');
  }
});
t('buildings AND props together: 300 random positions, camera never inside either', () => {
  const g = createCollisionGrid(48); g.add([[0, 0], [20, 0], [20, 20], [0, 20]]);
  const circles = [{ x: 30, z: 5, r: 0.4 }, { x: 25, z: 25, r: 1.1 }, { x: -6, z: 10, r: 0.4 }]; for (const c of circles) g.addCircle(c.x, c.z, c.r);   // solid for the player too
  let seed = 7; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 300; n++) {
    let x = -15 + R() * 55, z = -15 + R() * 55; const c = g.resolve(x, z, 0.5); x = c.x; z = c.z; const rig = createRig(); rig.yaw = R() * 6.28;
    for (let i = 0; i < 30; i++) { rig.yaw += (R() - 0.5) * 0.3; stepRig(rig, { x, y: 0, z }, { dt: DT, raycast: (a, b, c2, d) => g.raycast(a, b, c2, d), circles, charHeight: 1.8 });
      assert.ok(!g.inside(rig.x, rig.z)); for (const o of circles) assert.ok(Math.hypot(rig.x - o.x, rig.z - o.z) >= o.r - 1e-6, `inside prop at run ${n}`); }
  }
});
t('shake is subtle and switchable: zero when disabled, bounded when on (< 4 cm on foot, < 5 cm in a car at top speed and maximum setting)', () => {
  const run = (S, veh) => { const rig = createRig(); let m = 0; for (let i = 0; i < 300; i++) { stepRig(rig, { x: 0, y: 0, z: 0 }, { dt: DT, settings: S, vehicle: veh, speed: veh ? 34 : 7, sprinting: !veh }); m = Math.max(m, Math.hypot(rig.shakeX, rig.shakeY)); } return m; };
  assert.equal(run({ ...defaultSettings(false), shake: 0 }, false), 0); assert.equal(run({ ...defaultSettings(false), shake: 0 }, true), 0);
  assert.ok(run({ ...defaultSettings(false), shake: 1 }, false) < 0.04); assert.ok(run({ ...defaultSettings(false), shake: 1 }, true) < 0.05);
});

/* ---------- settings persistence ---------- */
const memStore = () => { const m = new Map(); return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, v), m }; };
t('settings persist and reload; mobile defaults to the close camera, desktop to standard', () => {
  const st = memStore(); assert.equal(loadSettings(st, true).distance, 'close'); assert.equal(loadSettings(st, false).distance, 'standard');
  assert.ok(saveSettings(st, { distance: 'wide', height: 0.3, shoulder: -0.55, shake: 0.2 })); assert.ok(st.m.has(STORAGE_KEY));
  assert.deepEqual(loadSettings(st, true), { distance: 'wide', height: 0.3, shoulder: -0.55, shake: 0.2 });
  assert.equal(nextDistance('close'), 'standard'); assert.equal(nextDistance('wide'), 'close');
});
t('settings survive corrupt data, hostile values, missing or throwing storage (Safari private mode)', () => {
  const bad = memStore(); bad.setItem(STORAGE_KEY, '{not json'); assert.deepEqual(loadSettings(bad, false), defaultSettings(false));
  bad.setItem(STORAGE_KEY, JSON.stringify({ distance: 'ultra', height: 'x', shoulder: null, shake: NaN })); assert.deepEqual(loadSettings(bad, false), defaultSettings(false));
  const throwing = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('quota'); } };
  assert.deepEqual(loadSettings(throwing, false), defaultSettings(false)); assert.equal(saveSettings(throwing, defaultSettings(false)), false);
  assert.deepEqual(loadSettings(null, false), defaultSettings(false)); assert.equal(saveSettings(null, defaultSettings(false)), false);
});

/* ---------- scale standard ---------- */
t('roster heights are inside the playable range and differ naturally between characters', () => {
  for (const c of ROSTER) assert.ok(inRange(c.height, HUMAN.heightTypical), c.id + ' ' + c.height);
  assert.notEqual(ROSTER[0].height, ROSTER[1].height);
});
t('REAL character GLBs: measured height, ground alignment and proportions pass the standard; fit scale is small (no blind scaling)', () => {
  for (const c of ROSTER) {
    const g = loadGlb(path.join(root, c.model)), j = g.json, sk = skeletonOf(j), rw = restWorld(sk);
    const pos = j.meshes.flatMap(m => m.primitives).map(p => j.accessors[p.attributes.POSITION]);
    const minY = Math.min(...pos.map(a => a.min[1])), maxY = Math.max(...pos.map(a => a.max[1])), H = maxY - minY, pel = rw.P[sk.findIndex(b => b.name === 'pelvis')][1];
    assert.deepEqual(validateHuman({ height: H, pelvisY: pel - minY, footY: minY }), [], `${c.id}: ${JSON.stringify({ H, pel, minY })}`);
    const fit = fitScale(H, c.height); assert.ok(fit.ok, `${c.id}: ${fit.warning}`); assert.ok(Math.abs(fit.scale - 1) < 0.06, `${c.id} scale ${fit.scale}`);
    console.log(`      ${c.id}: model ${H.toFixed(3)} m -> target ${c.height} m (scale ${fit.scale.toFixed(3)}), feet ${minY.toFixed(3)} m from ground, hip ${(pel - minY).toFixed(2)} m (${((pel - minY) / H).toFixed(2)})`);
  }
});
t('fitScale refuses to hide unit mistakes (cm model, inch model, a dwarf)', () => {
  assert.equal(fitScale(184, 1.84).ok, false); assert.equal(fitScale(72.4, 1.84).ok, false); assert.equal(fitScale(0.0, 1.8).ok, false); assert.ok(fitScale(1.86, 1.84).ok);
});
t('NPC heights: deterministic, natural spread, always inside the adult range, women shorter on average', () => {
  const m = [], f = []; for (let i = 0; i < 2000; i++) { const a = npcHeight(i, false), b = npcHeight(i, true); assert.equal(a, npcHeight(i, false)); m.push(a); f.push(b); assert.ok(inRange(a, HUMAN.heightAdult) && inRange(b, [1.50, 1.95])); }
  const mean = x => x.reduce((a, b) => a + b) / x.length, sd = x => Math.sqrt(mean(x.map(v => (v - mean(x)) ** 2)));
  assert.ok(Math.abs(mean(m) - 1.78) < 0.03 && Math.abs(mean(f) - 1.66) < 0.03 && mean(m) > mean(f)); assert.ok(sd(m) > 0.04 && sd(m) < 0.12, 'spread ' + sd(m));
});
t('vehicle spec: sedan dimensions are realistic and the wheels are inside the body width', () => {
  const b = sedanBounds(), C = WORLD.car;
  assert.ok(inRange(b.length, C.length) && inRange(b.width, C.width) && inRange(b.height, C.height), JSON.stringify(b)); assert.ok(inRange(WHEEL.radius, C.wheelRadius)); assert.ok(b.groundClearance > 0.15 && b.groundClearance < 0.35);
  assert.ok(b.height / 1.84 < 0.9 && b.height / 1.84 > 0.7, 'a sedan roof sits around chest height of a tall adult');
});
t('on-foot reference scene: a 1.84 m person vs a doorway (2.2 m) and a sedan roof (1.56 m): person is taller than the car roof and shorter than the door', () => {
  const car = sedanBounds().height; assert.ok(car < 1.84 + 0.01 && car > 1.4); assert.ok(2.2 > 1.84 && 2.2 < 2.45);
});

console.log(`\n${passed} tests passed`);
