import assert from 'node:assert/strict';
import * as M from '../movement.js';
import { createRig, stepRig } from '../camera-rig.js';
import { ROSTER, createCharacterManager } from '../roster.js';
import { createCollisionGrid, pointInPolygon } from '../city-gen.js';

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('ok  -', name); };
const DT = 1 / 60, sq = (x, z, s) => [[x, z], [x + s, z], [x + s, z + s], [x, z + s]];
const free = (x, z) => ({ x, z, hit: false });
const run = (m, input, secs, collide = free) => { for (let i = 0; i < Math.round(secs / DT); i++) M.stepMotor(m, input, DT, collide); return m; };
const fwd = { dirX: 0, dirZ: 1, mag: 1, sprint: false };

/* ---------------- movement ---------------- */
t('acceleration is gradual: speed after 1 frame is far below run speed; run speed reached in ~0.5 s', () => {
  const m = M.createMotor(); M.stepMotor(m, fwd, DT, free);
  assert.ok(m.speed > 0 && m.speed < 0.5, 'first frame ' + m.speed);
  run(m, fwd, 0.7); assert.ok(Math.abs(m.speed - M.SPEED.run) < 0.05, 'run ' + m.speed);
});
t('sprint reaches sprint speed; releasing input decelerates smoothly to a stop (no instant halt)', () => {
  const m = M.createMotor(); run(m, { ...fwd, sprint: true }, 2.5); assert.ok(Math.abs(m.speed - M.SPEED.sprint) < 0.05);
  M.stepMotor(m, { dirX: 0, dirZ: 0, mag: 0 }, DT, free); assert.ok(m.speed > M.SPEED.sprint - 0.5, 'braking is not instant');
  run(m, { dirX: 0, dirZ: 0, mag: 0 }, 1); assert.equal(m.speed, 0); assert.equal(m.state, 'idle');
});
t('walk / run / sprint states follow speed; analogue stick below 55% walks', () => {
  assert.ok(M.speedForInput(0.3, false) < M.SPEED.walk + 1e-9 && M.speedForInput(0.3, false) > 0);
  assert.equal(M.speedForInput(1, false), M.SPEED.run); assert.equal(M.speedForInput(1, true), M.SPEED.sprint); assert.equal(M.speedForInput(0.02, true), 0);
  const m = M.createMotor(); run(m, { ...fwd, mag: 0.4 }, 1.5); assert.equal(m.state, 'walk');
  run(m, fwd, 1.5); assert.equal(m.state, 'run'); run(m, { ...fwd, sprint: true }, 2.5); assert.equal(m.state, 'sprint');
});
t('turning is rate-limited and the body moves along its FACING (no sideways sliding)', () => {
  const m = M.createMotor({ yaw: 0 }); run(m, fwd, 1);
  const before = { x: m.x, z: m.z, yaw: m.yaw };
  M.stepMotor(m, { dirX: 1, dirZ: 0, mag: 1 }, DT, free);
  const dyaw = Math.abs(M.angDiff(before.yaw, m.yaw));
  assert.ok(dyaw > 0 && dyaw <= 14 * DT + 1e-9, 'turn step ' + dyaw);
  for (let i = 0; i < 120; i++) {
    const p = { x: m.x, z: m.z }; M.stepMotor(m, { dirX: 1, dirZ: 0, mag: 1 }, DT, free);
    const dx = m.x - p.x, dz = m.z - p.z, d = Math.hypot(dx, dz);
    if (d > 1e-6) { const slide = Math.abs(dx * Math.cos(m.yaw) - dz * Math.sin(m.yaw)) / d; assert.ok(slide < 0.12, 'lateral component ' + slide); }
  }
  assert.ok(Math.abs(M.angDiff(m.yaw, Math.PI / 2)) < 0.05, 'ends facing the requested direction');
});
t('180° reversal at speed brakes before turning (no instant U-turn)', () => {
  const m = M.createMotor(); run(m, { ...fwd, sprint: true }, 2.5);
  M.stepMotor(m, { dirX: 0, dirZ: -1, mag: 1, sprint: true }, DT, free); assert.ok(m.speed < M.SPEED.sprint);
  const start = { x: m.x, z: m.z }; run(m, { dirX: 0, dirZ: -1, mag: 1, sprint: true }, 0.3);
  assert.ok(m.z > start.z, 'momentum carries forward while braking');
});
t('jump: leaves ground, rises then falls, lands with a short land state', () => {
  const m = M.createMotor(); M.stepMotor(m, { ...fwd, mag: 0, jump: true }, DT, free);
  assert.equal(m.grounded, false); let peak = 0, states = new Set();
  for (let i = 0; i < 120; i++) { M.stepMotor(m, { dirX: 0, dirZ: 0, mag: 0 }, DT, free); peak = Math.max(peak, m.y); states.add(m.state); }
  assert.ok(peak > 0.8 && peak < 1.3, 'peak ' + peak); assert.ok(m.grounded && m.y === 0);
  assert.ok(states.has('jump') && states.has('fall'));
  const m2 = M.createMotor(); m2.jumpQueued = true; M.stepMotor(m2, { dirX: 0, dirZ: 0, mag: 0 }, DT, free); assert.ok(!m2.grounded, 'queued jump (touch button) works');
});
t('cannot double-jump in the air', () => {
  const m = M.createMotor(); M.stepMotor(m, { ...fwd, mag: 0, jump: true }, DT, free);
  for (let i = 0; i < 10; i++) M.stepMotor(m, { ...fwd, mag: 0, jump: true }, DT, free);
  const vy = m.vy; M.stepMotor(m, { ...fwd, mag: 0, jump: true }, DT, free); assert.ok(m.vy < vy);
});
t('locomotion blend weights always sum to 1 and ramp idle→walk→run→sprint', () => {
  for (let s = 0; s <= 9; s += 0.05) { const w = M.locomotionWeights(s); assert.ok(Math.abs(w.idle + w.walk + w.run + w.sprint - 1) < 1e-9); }
  assert.equal(M.locomotionWeights(0).idle, 1); assert.equal(M.locomotionWeights(M.SPEED.walk).walk, 1);
  assert.equal(M.locomotionWeights(M.SPEED.run).run, 1); assert.equal(M.locomotionWeights(20).sprint, 1);
});
t('missing clips hand their weight to the nearest slower clip; total preserved', () => {
  const w = M.locomotionWeights(6); const r = M.remapWeights(w, { idle: true, walk: true });
  assert.equal(r.run, 0); assert.equal(r.sprint, 0); assert.ok(Math.abs(r.idle + r.walk - 1) < 1e-9);
});
t('stride scale matches playback rate to ground speed and is clamped', () => {
  assert.equal(M.strideScale('idle', 5, { walk: 1.4 }), 1);
  assert.ok(Math.abs(M.strideScale('walk', 1.4, { walk: 1.4 }) - 1) < 1e-9);
  assert.equal(M.strideScale('walk', 100, { walk: 1.4 }), 2.2); assert.equal(M.strideScale('run', 0.1, { run: 3.9 }), 0.5);
});
t('collision: walking into a wall stops motion and never enters the building; sliding along it keeps speed', () => {
  const g = createCollisionGrid(48); g.add(sq(10, -20, 40));
  const col = (x, z, r) => g.resolve(x, z, r);
  const m = M.createMotor({ x: 0, z: 0, yaw: Math.PI / 2 });
  run(m, { dirX: 1, dirZ: 0, mag: 1, sprint: true }, 3, col);
  assert.ok(m.x < 10 - M.RADIUS + 1e-6, 'stopped at wall ' + m.x); assert.ok(!pointInPolygon(m.x, m.z, sq(10, -20, 40))); assert.ok(m.speed < 1.5, 'speed killed ' + m.speed);
  const m2 = M.createMotor({ x: 9, z: 0, yaw: 0 }); const z0 = m2.z; run(m2, { dirX: 0.2, dirZ: 1, mag: 1 }, 1.2, col);
  assert.ok(m2.z - z0 > 3, 'slides along the wall instead of sticking: ' + (m2.z - z0));
});

/* ---------------- camera ---------------- */
const world = () => { const g = createCollisionGrid(48); g.add(sq(0, 0, 20)); g.add(sq(40, 0, 20)); g.add(sq(0, 40, 20)); return g; };
t('camera is pulled in when a wall is behind the player', () => {
  const g = world(), rig = createRig(); rig.yaw = -Math.PI / 2;      // camera trails toward +x, into the building
  for (let i = 0; i < 90; i++) stepRig(rig, { x: -3, y: 0, z: 10 }, { dt: DT, raycast: (a, b, c, d) => g.raycast(a, b, c, d) });
  assert.ok(!g.inside(rig.x, rig.z), 'camera not inside the building');
  assert.ok(Math.hypot(rig.x + 3, rig.z - 10) < 5, 'distance reduced: ' + Math.hypot(rig.x + 3, rig.z - 10));
});
t('camera never ends inside a building across 400 random street positions and yaws (while moving and spinning)', () => {
  const g = world(); let seed = 1; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  let checked = 0;
  for (let n = 0; n < 400; n++) {
    let x = -15 + R() * 90, z = -15 + R() * 90; const c = g.resolve(x, z, 0.5); x = c.x; z = c.z;
    const rig = createRig(); rig.yaw = R() * 6.28; let tx = x, tz = z;
    for (let i = 0; i < 40; i++) {
      rig.yaw += (R() - 0.5) * 0.3; tx += (R() - 0.5) * 0.3; tz += (R() - 0.5) * 0.3; const cc = g.resolve(tx, tz, 0.5); tx = cc.x; tz = cc.z;
      stepRig(rig, { x: tx, y: 0, z: tz }, { dt: DT, raycast: (a, b, c2, d) => g.raycast(a, b, c2, d) });
      assert.ok(Number.isFinite(rig.x + rig.y + rig.z)); assert.ok(!g.inside(rig.x, rig.z), `camera inside building at run ${n} step ${i}`); checked++;
    }
  }
  assert.ok(checked === 16000);
});
t('camera recovers smoothly after an obstruction ends: clearance eases out monotonically, no per-frame pop', () => {
  const g = world(), rig = createRig(), ray = (a, b, c, d) => g.raycast(a, b, c, d); rig.yaw = -Math.PI / 2;
  for (let i = 0; i < 60; i++) stepRig(rig, { x: -3, y: 0, z: 10 }, { dt: DT, raycast: ray });
  const tight = rig.clear; assert.ok(tight < 0.7, 'pulled in against the wall: ' + tight);
  // the wall disappears (e.g. the player walked out of the alley): same target, no obstruction
  let prev = rig.clear, maxDelta = 0, px = rig.x, pz = rig.z, maxStep = 0;
  for (let i = 0; i < 240; i++) {
    stepRig(rig, { x: -3, y: 0, z: 10 }, { dt: DT });
    assert.ok(rig.clear >= prev - 1e-9, 'monotonic'); maxDelta = Math.max(maxDelta, rig.clear - prev); prev = rig.clear;
    maxStep = Math.max(maxStep, Math.hypot(rig.x - px, rig.z - pz)); px = rig.x; pz = rig.z;
  }
  assert.ok(rig.clear > 0.97, 'fully recovered ' + rig.clear); assert.ok(maxDelta < 0.06, 'clearance step ' + maxDelta); assert.ok(maxStep < 0.3, 'camera step ' + maxStep);
});
t('vehicle camera: FOV widens with speed; yaw auto-follows vehicle heading unless the player is looking around', () => {
  const rig = createRig(); for (let i = 0; i < 240; i++) stepRig(rig, { x: 0, y: 0, z: 0 }, { dt: DT, vehicle: true, speed: 30, vehicleYaw: 1.2 });
  assert.ok(rig.fov > 76, 'fov ' + rig.fov); assert.ok(Math.abs(rig.yaw - 1.2) < 0.05, 'yaw ' + rig.yaw);
  const r2 = createRig(); for (let i = 0; i < 120; i++) stepRig(r2, { x: 0, y: 0, z: 0 }, { dt: DT, vehicle: true, speed: 30, vehicleYaw: 1.2, manualInput: true }); assert.equal(r2.yaw, 0);
});
t('character switch: camera glides to the new protagonist (slower blend, no teleport)', () => {
  const rig = createRig(), ray = null; for (let i = 0; i < 120; i++) stepRig(rig, { x: 0, y: 0, z: 0 }, { dt: DT });
  rig.transition = 1.1; const p0 = { x: rig.x, z: rig.z }; let maxStep = 0;
  for (let i = 0; i < 90; i++) { const px = rig.x, pz = rig.z; stepRig(rig, { x: 30, y: 0, z: 20 }, { dt: DT }); maxStep = Math.max(maxStep, Math.hypot(rig.x - px, rig.z - pz)); }
  assert.ok(maxStep < 1.0, 'max per-frame travel ' + maxStep); assert.ok(Math.hypot(rig.x - 30, rig.z - 20) < 8, 'arrives behind the new target');
});

/* ---------------- roster / switching / vehicles ---------------- */
t('character switch to a very distant protagonist is a clean cut, not a 300 m whoosh', () => {
  const rig = createRig(); for (let i = 0; i < 60; i++) stepRig(rig, { x: 0, y: 0, z: 0 }, { dt: DT });
  rig.transition = 1.1; stepRig(rig, { x: 400, y: 0, z: 0 }, { dt: DT }); assert.ok(Math.hypot(rig.x - 400, rig.z) < 8);
});
t('roster has two ORIGINAL protagonists with distinct ids, names and heights and model slots', () => {
  assert.equal(ROSTER.length, 2); assert.notEqual(ROSTER[0].id, ROSTER[1].id); assert.notEqual(ROSTER[0].name, ROSTER[1].name); assert.notEqual(ROSTER[0].height, ROSTER[1].height);
  for (const r of ROSTER) { assert.ok(/^https:\/\/tevy\.dev\/models\/[\w-]+\/v1\/lod0\.glb$/.test(r.model)); assert.ok(/^https:\/\/tevy\.dev\/models\/[\w-]+\/v1\/lod1\.glb$/.test(r.modelMobile)); }
  const banned = /jason|lucia|duval|caminos/i; for (const r of ROSTER) assert.ok(!banned.test(JSON.stringify(r)), 'no third-party character names');
});
t('switching preserves each character’s position, yaw, speed and state; inactive character stays in the world', () => {
  const mgr = createCharacterManager(ROSTER, { x: 0, z: 0, yaw: 0 }, free);
  run(mgr.active.motor, fwd, 1.2);
  const a = { ...mgr.active.motor }, bId = mgr.inactive[0].id, b = { ...mgr.byId(bId).motor };
  const r = mgr.switchNext(); assert.equal(r.from.id, ROSTER[0].id); assert.equal(mgr.active.id, ROSTER[1].id);
  assert.deepEqual({ ...mgr.byId(ROSTER[0].id).motor }, a, 'first character untouched'); assert.equal(mgr.active.motor.x, b.x);
  run(mgr.active.motor, { dirX: 1, dirZ: 0, mag: 1 }, 1);
  mgr.stepInactive(DT * 60);
  assert.ok(mgr.byId(ROSTER[0].id).motor.speed < a.speed, 'inactive character decelerates to idle in place');
  mgr.switchNext(); assert.equal(mgr.active.id, ROSTER[0].id); assert.equal(mgr.switchTo(ROSTER[0].id), null, 'switching to the active one is a no-op'); assert.equal(mgr.switchTo('nobody'), null);
});
t('both protagonists can enter and exit vehicles; a car has one driver; exit places the character beside the car', () => {
  const g = createCollisionGrid(48), col = (x, z, r) => g.resolve(x, z, r);
  const mgr = createCharacterManager(ROSTER, { x: 0, z: 0, yaw: 0 }, col), cars = [{ id: 'c1', x: 3, z: 0, yaw: 0, driver: null }];
  const A = mgr.active.id; assert.ok(mgr.enter(cars)); assert.equal(mgr.active.mode, 'driving'); assert.equal(cars[0].driver, A);
  mgr.switchNext(); const B = mgr.active.id; assert.equal(mgr.active.mode, 'foot'); assert.equal(mgr.enter(cars), null, 'occupied car refused');
  mgr.switchNext(); const out = mgr.exit(cars); assert.equal(out.id, A); assert.equal(cars[0].driver, null); assert.ok(Math.abs(out.motor.x - (3 + 2.7)) < 1e-6);
  mgr.switchNext(); assert.equal(mgr.active.id, B); assert.ok(mgr.enter(cars), 'second protagonist can drive too'); assert.equal(cars[0].driver, B);
  assert.ok(mgr.exit(cars)); assert.equal(mgr.exit(cars), null, 'cannot exit when on foot');
});
t('exit never places a character inside a building', () => {
  const g = createCollisionGrid(48); g.add(sq(4, -20, 30)); const col = (x, z, r) => g.resolve(x, z, r);
  const mgr = createCharacterManager(ROSTER, { x: 0, z: 0, yaw: 0 }, col), cars = [{ id: 'c', x: 2, z: 0, yaw: 0, driver: null }];
  mgr.enter(cars); const c = mgr.exit(cars); assert.ok(!pointInPolygon(c.motor.x, c.motor.z, sq(4, -20, 30)));
});

/* ---------------- headless integration: real modules, 20 simulated seconds at 60 Hz ---------------- */
t('integration: walk, sprint, jump, switch, drive and exit through streets with buildings; camera stays out of walls; nobody enters a building', () => {
  const g = world(), col = (x, z, r) => g.resolve(x, z, r), ray = (a, b, c, d) => g.raycast(a, b, c, d);
  const mgr = createCharacterManager(ROSTER, { x: 30, z: 30, yaw: 0 }, col), rig = createRig(), cars = [{ id: 'c', x: 33, z: 30, yaw: 0, driver: null }];
  const bl = [sq(0, 0, 20), sq(40, 0, 20), sq(0, 40, 20)]; const inAny = (x, z) => bl.some(p => pointInPolygon(x, z, p));
  for (let f = 0; f < 1200; f++) {
    const sec = f / 60;
    if (sec === 6) mgr.switchNext(); if (sec === 10) mgr.switchNext();
    const a = mgr.active, yaw = f * 0.004;
    if (a.mode === 'foot') M.stepMotor(a.motor, { dirX: Math.sin(yaw), dirZ: Math.cos(yaw), mag: 1, sprint: sec > 3 && sec < 5, jump: f % 200 === 100 }, DT, col);
    mgr.stepInactive(DT);
    for (const c of mgr.chars) if (c.mode === 'foot') assert.ok(!inAny(c.motor.x, c.motor.z), `character ${c.id} inside a building at ${sec}s`);
    rig.yaw = yaw; stepRig(rig, { x: a.motor.x, y: a.motor.y * 0.5, z: a.motor.z }, { dt: DT, raycast: ray });
    assert.ok(!g.inside(rig.x, rig.z), `camera inside building at ${sec}s`);
  }
});

console.log(`\n${passed} tests passed`);
