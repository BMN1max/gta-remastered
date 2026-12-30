/* GTA Remastered — character locomotion (pure JS, unit-tested).
   Velocity-based: the body accelerates along the direction it FACES and turns at a limited rate,
   so there is no sideways "mannequin sliding". Animation weights are derived from real speed. */

export const SPEED = { walk: 1.9, run: 4.4, sprint: 7.6 };
export const ACCEL = 12, DECEL = 16, GRAVITY = 17, JUMP_V = 5.6, RADIUS = 0.45;
const TAU = Math.PI * 2;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
export const angDiff = (a, b) => { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; if (d < -Math.PI) d += TAU; return d; };

/* Analogue stick magnitude -> target speed. Keyboard (mag 1) = run, Shift/full stick = sprint. */
export function speedForInput(mag, sprint) {
  if (mag < 0.08) return 0;
  if (sprint) return SPEED.sprint;
  if (mag < 0.55) return lerp(0.8, SPEED.walk, mag / 0.55);
  return SPEED.run;
}

export function createMotor({ x = 0, z = 0, yaw = 0 } = {}) {
  return { x, y: 0, z, yaw, speed: 0, vy: 0, grounded: true, state: 'idle', turn: 0, hit: false, jumpQueued: false, landTimer: 0 };
}

/* input: { dirX, dirZ (unit world direction), mag 0..1, sprint, jump }.
   collide(x, z, r) -> { x, z, hit }. */
export function stepMotor(m, input, dt, collide, ground = null) {
  const has = input.mag > 0.08;
  const desired = has ? Math.atan2(input.dirX, input.dirZ) : m.yaw;
  const err = angDiff(m.yaw, desired);
  const maxTurn = lerp(14, 5.5, clamp(m.speed / SPEED.sprint, 0, 1)) * (m.grounded ? 1 : 0.35);
  const dyaw = has ? clamp(err, -maxTurn * dt, maxTurn * dt) : 0;
  m.yaw = (m.yaw + dyaw + Math.PI * 3) % TAU - Math.PI;
  m.turn = dt > 0 ? dyaw / dt : 0;

  const align = has ? Math.max(0, Math.cos(err)) : 0;
  let target = has ? speedForInput(input.mag, input.sprint) * (0.25 + 0.75 * align) : 0;
  if (has && Math.abs(err) > 2.2 && m.speed > 3) target = 0;         // sharp reversal: brake before turning around
  const accel = ACCEL * (1 - 0.5 * clamp(m.speed / SPEED.sprint, 0, 1)) * (m.grounded ? 1 : 0.2);
  const decel = DECEL * (m.grounded ? 1 : 0.1);
  m.speed = target > m.speed ? Math.min(target, m.speed + accel * dt) : Math.max(target, m.speed - decel * dt);

  const nx = m.x + Math.sin(m.yaw) * m.speed * dt, nz = m.z + Math.cos(m.yaw) * m.speed * dt;
  m.hit = false;
  if (m.speed > 0 && collide) {
    const c = collide(nx, nz, RADIUS);
    const actual = Math.hypot(c.x - m.x, c.z - m.z) / Math.max(dt, 1e-6);
    m.x = c.x; m.z = c.z;
    if (c.hit) { m.hit = true; m.speed = Math.min(m.speed, Math.max(actual, m.speed * 0.6)); }
  } else { m.x = nx; m.z = nz; }

  // Ground height under the feet (bridge decks and ramps; 0 elsewhere). Smoothly followed while walking, a fall if the edge is left.
  const gnd = ground ? ground(m.x, m.z, m.y) : 0;
  if (m.grounded) {
    const d = gnd - m.y;
    if (d < -1.2) { m.grounded = false; m.vy = 0; }
    else m.y += clamp(d, -9 * dt, 9 * dt);
  }
  if ((input.jump || m.jumpQueued) && m.grounded) { m.vy = JUMP_V; m.grounded = false; }
  m.jumpQueued = false;
  if (!m.grounded) {
    m.vy -= GRAVITY * dt; m.y += m.vy * dt;
    if (m.y <= gnd && m.vy <= 0) { m.y = gnd; m.vy = 0; m.grounded = true; m.landTimer = 0.18; }
  }
  if (m.landTimer > 0) m.landTimer -= dt;

  m.state = !m.grounded ? (m.vy > 0 ? 'jump' : 'fall')
    : m.landTimer > 0 ? 'land'
    : m.speed < 0.15 ? (has && Math.abs(m.turn) > 1.5 ? 'turn' : 'idle')
    : m.speed < 3.2 ? 'walk' : m.speed < 6 ? 'run' : 'sprint';
  return m;
}

/* Blend weights for the locomotion clips (always sums to 1). */
export function locomotionWeights(speed) {
  const w = { idle: 0, walk: 0, run: 0, sprint: 0 }, W = SPEED.walk, R = SPEED.run, S = SPEED.sprint;
  if (speed <= 0) w.idle = 1;
  else if (speed < W) { w.walk = speed / W; w.idle = 1 - w.walk; }
  else if (speed < R) { w.run = (speed - W) / (R - W); w.walk = 1 - w.run; }
  else if (speed < S) { w.sprint = (speed - R) / (S - R); w.run = 1 - w.sprint; }
  else w.sprint = 1;
  return w;
}

/* If a model lacks a clip, hand its weight to the nearest slower clip (sprint -> run -> walk -> idle). */
export function remapWeights(w, avail) {
  const o = { ...w };
  if (!avail.sprint) { o.run += o.sprint; o.sprint = 0; }
  if (!avail.run) { o.walk += o.run; o.run = 0; }
  if (!avail.walk) { o.idle += o.walk; o.walk = 0; }
  return o;
}

/* Playback-rate scaling so feet match ground speed (limits foot sliding). clipSpeeds = authored m/s per clip. */
export function strideScale(clip, speed, clipSpeeds, maxScale = 2.2) {
  const ref = clipSpeeds?.[clip];
  if (!ref || clip === 'idle') return 1;
  return clamp(speed / ref, 0.5, maxScale);
}
