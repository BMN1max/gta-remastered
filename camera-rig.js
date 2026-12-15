/* GTA Remastered — third-person camera rig (pure JS, unit-tested).
   Spherical over-the-shoulder camera around a chest-height pivot: distance from a selectable profile,
   pitch as elevation angle, adjustable height and shoulder side, collision against building footprints AND
   circular obstacles (vehicles, trees, props), snap-in / ease-out recovery, speed FOV, and subtle optional shake. */
import { angDiff } from './movement.js';
import { FOOT_PROFILES, VEHICLE_PROFILES, defaultSettings } from './camera-settings.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function createRig() {
  return { yaw: 0, pitch: 0.16, x: 0, y: 3, z: -8, fov: 62, clear: 1, transition: 0, lookX: 0, lookY: 1.5, lookZ: 0, init: false, clock: 0 };
}

/* First hit (0..1) of segment p0->p1 with any circle {x,z,r}. Circles that already contain p0 are ignored. */
export function rayCircles(x0, z0, x1, z1, circles) {
  const dx = x1 - x0, dz = z1 - z0, a = dx * dx + dz * dz; let best = null;
  if (a < 1e-9) return null;
  for (const c of circles) {
    const fx = x0 - c.x, fz = z0 - c.z;
    if (fx * fx + fz * fz < c.r * c.r) continue;
    const b = 2 * (fx * dx + fz * dz), k = fx * fx + fz * fz - c.r * c.r, disc = b * b - 4 * a * k;
    if (disc < 0) continue;
    const t = (-b - Math.sqrt(disc)) / (2 * a);
    if (t >= 0 && t <= 1 && (best === null || t < best)) best = t;
  }
  return best;
}

/* Where the camera sits relative to the pivot for a given yaw/pitch/distance (steady state, no collision). */
export function cameraOffset(dist, yaw, pitch) {
  const e = clamp(pitch, -0.2, 1.2), h = dist * Math.cos(e);
  return [-Math.sin(yaw) * h, dist * Math.sin(e), -Math.cos(yaw) * h];
}

/* target {x,y,z}; o { dt, vehicle, speed, vehicleYaw, manualInput, sprinting, charHeight, settings,
   raycast(x0,z0,x1,z1)->t|null, circles:[{x,z,r}] } */
export function stepRig(rig, t, o) {
  const dt = o.dt, veh = !!o.vehicle, speed = Math.abs(o.speed || 0), S = o.settings || defaultSettings(false);
  const prof = (veh ? VEHICLE_PROFILES : FOOT_PROFILES)[S.distance] || FOOT_PROFILES.standard;
  rig.clock += dt;
  if (veh && o.vehicleYaw !== undefined && !o.manualInput) {
    rig.yaw += angDiff(rig.yaw, o.vehicleYaw) * (1 - Math.exp(-(1.2 + Math.min(1, speed / 12) * 1.6) * dt));
  }
  const charH = o.charHeight || 1.8, pivotBase = veh ? 1.25 : charH * 0.81;     // chest/neck line, scales with the person
  const pivotY = t.y + pivotBase + S.height * 0.5;
  const ray = (x0, z0, x1, z1) => {
    const a = o.raycast ? o.raycast(x0, z0, x1, z1) : null, b = o.circles?.length ? rayCircles(x0, z0, x1, z1, o.circles) : null;
    return a === null ? b : b === null ? a : Math.min(a, b);
  };
  // shoulder offset (screen right = +). Cast 0.3 m PAST the offset and keep that margin, so the pivot never ends on a wall line.
  let px = t.x, pz = t.z;
  if (!veh && S.shoulder) {
    const L = Math.abs(S.shoulder), sgn = Math.sign(S.shoulder), rx = Math.cos(rig.yaw) * sgn, rz = -Math.sin(rig.yaw) * sgn, ext = L + 0.3;
    const hit = ray(t.x, t.z, t.x + rx * ext, t.z + rz * ext);
    const allowed = hit == null ? L : clamp(hit * ext - 0.3, 0, L);
    px = t.x + rx * allowed; pz = t.z + rz * allowed;
  }
  const dist = prof.dist + (veh ? Math.min(speed, 34) * 0.06 : 0);          // vehicle camera pulls back with speed
  const [ox, oy, oz] = cameraOffset(dist, rig.yaw, rig.pitch);
  let clear = 1;
  const hit = ray(px, pz, px + ox, pz + oz);
  if (hit != null) clear = Math.max(0.1, (hit * Math.hypot(ox, oz) - 0.45) / Math.hypot(ox, oz));
  rig.clear = clear < rig.clear ? clear : rig.clear + (clear - rig.clear) * (1 - Math.exp(-3 * dt));   // snap in, ease out

  const dxs = px + ox * rig.clear, dzs = pz + oz * rig.clear;
  const dys = Math.max(0.5, pivotY + oy * (0.4 + 0.6 * rig.clear) + S.height);
  const k = rig.transition > 0 ? 3.2 : veh ? 7 : 11;
  rig.transition = Math.max(0, rig.transition - dt);
  const a = rig.init ? 1 - Math.exp(-k * dt) : 1;
  let sx = (dxs - rig.x) * a, sy = (dys - rig.y) * a, sz = (dzs - rig.z) * a;
  const gap = Math.hypot(dxs - rig.x, dzs - rig.z);
  if (rig.init && rig.transition > 0 && gap > 150) { sx = dxs - rig.x; sy = dys - rig.y; sz = dzs - rig.z; }   // very far switch: clean cut
  else if (rig.transition > 0) { const cap = 55 * dt, len = Math.hypot(sx, sy, sz); if (len > cap) { const q = cap / len; sx *= q; sy *= q; sz *= q; } }
  rig.init = true;
  rig.x += sx; rig.y += sy; rig.z += sz;

  // final safety: damping may lag behind a fast turn; never leave the camera on the far side of a wall or prop
  // stop 0.2 m short of the obstacle, or halfway to it when it is very close (never a fixed fraction of the whole ray)
  const h2 = ray(px, pz, rig.x, rig.z);
  if (h2 != null) { const len = Math.hypot(rig.x - px, rig.z - pz) || 1, s = Math.max(h2 * 0.5, (h2 * len - 0.2) / len); rig.x = px + (rig.x - px) * s; rig.z = pz + (rig.z - pz) * s; }

  // subtle shake (off at 0): footfalls while sprinting, road/engine rumble at speed
  const amp = S.shake * (veh ? Math.min(speed, 34) / 34 * 0.02 : o.sprinting ? 0.008 : 0.002);
  const sh = [Math.sin(rig.clock * 13.1) + 0.5 * Math.sin(rig.clock * 27.7), Math.sin(rig.clock * 11.3 + 1) + 0.5 * Math.sin(rig.clock * 23.9 + 2)];
  rig.shakeX = sh[0] * amp; rig.shakeY = sh[1] * amp;

  const fovT = prof.fov + (veh ? Math.min(speed, 34) / 34 * 8 : Math.min(speed, 7.6) / 7.6 * 3);
  rig.fov += (fovT - rig.fov) * (1 - Math.exp(-3 * dt));
  rig.pivotX = px; rig.pivotZ = pz;                       // exposed for tests and debugging
  rig.lookX = t.x; rig.lookY = pivotY; rig.lookZ = t.z;
  return rig;
}

/* Projects a standing person (feet y=0, head y=height) through a camera at `cam` looking at `look`.
   Returns the share of the screen height the person fills and the NDC y of head and feet (|y|<=1 is on screen). */
export function frameCharacter(cam, look, fovDeg, height, personXZ = [look[0], look[2]]) {
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = v => { const l = Math.hypot(...v) || 1; return [v[0] / l, v[1] / l, v[2] / l]; };
  const f = norm(sub(look, cam)), r = norm(cross(f, [0, 1, 0])), u = cross(r, f), tn = Math.tan(fovDeg * Math.PI / 360);
  const ndcY = y => { const d = sub([personXZ[0], y, personXZ[1]], cam); return dot(d, u) / (dot(d, f) * tn); };
  const head = ndcY(height), feet = ndcY(0);
  return { fraction: (head - feet) / 2, headNdc: head, feetNdc: feet };
}
