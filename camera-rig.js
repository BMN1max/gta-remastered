/* GTA Remastered — third-person camera rig (pure JS, unit-tested).
   Over-the-shoulder on foot, behind-and-above in vehicles, collision against building footprints,
   smooth damping, speed-based FOV, and a slower blend after a character switch. */
import { angDiff } from './movement.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export function createRig() {
  return { yaw: 0, pitch: 0.18, x: 0, y: 3, z: -8, fov: 68, clear: 1, transition: 0, lookX: 0, lookY: 1.5, lookZ: 0, distance: 6.4, height: 2.65, init: false };
}

/* target {x,y,z}; o { dt, vehicle, speed, vehicleYaw, manualInput, raycast(x0,z0,x1,z1)->t|null } */
export function stepRig(rig, t, o) {
  const dt = o.dt, veh = !!o.vehicle, speed = Math.abs(o.speed || 0);
  if (veh && o.vehicleYaw !== undefined && !o.manualInput) {
    rig.yaw += angDiff(rig.yaw, o.vehicleYaw) * (1 - Math.exp(-(1.2 + Math.min(1, speed / 12) * 1.6) * dt));
  }
  const pivotY = t.y + (veh ? 1.25 : 1.55);
  // over-the-shoulder offset (screen right), reduced if it would poke into a wall
  let px = t.x, pz = t.z;
  if (!veh) {
    const sh = 0.45, rx = Math.cos(rig.yaw), rz = -Math.sin(rig.yaw);
    const hit = o.raycast ? o.raycast(t.x, t.z, t.x + rx * sh, t.z + rz * sh) : null;
    const k = hit == null ? 1 : Math.max(0, hit * 0.8);
    px = t.x + rx * sh * k; pz = t.z + rz * sh * k;
  }
  const dist = (veh ? 9.2 + Math.min(speed, 34) * 0.04 : (rig.distance || 6.4));
  const height = (veh ? 3.3 : (rig.height || 2.65)) + rig.pitch * 5;
  const dx = -Math.sin(rig.yaw) * dist, dz = -Math.cos(rig.yaw) * dist;

  let clear = 1;
  if (o.raycast) {
    const hit = o.raycast(px, pz, px + dx, pz + dz);
    if (hit != null) clear = Math.max(0.12, (hit * dist - 0.6) / dist);
  }
  rig.clear = clear < rig.clear ? clear : rig.clear + (clear - rig.clear) * (1 - Math.exp(-3 * dt));   // snap in, ease out

  const dxs = px + dx * rig.clear, dzs = pz + dz * rig.clear, dys = pivotY + height * (0.55 + 0.45 * rig.clear);
  const k = rig.transition > 0 ? 3.2 : veh ? 7 : 9;
  rig.transition = Math.max(0, rig.transition - dt);
  const a = rig.init ? 1 - Math.exp(-k * dt) : 1;
  rig.init = true;
  let sx = (dxs - rig.x) * a, sy = (dys - rig.y) * a, sz = (dzs - rig.z) * a;
  const gap = Math.hypot(dxs - rig.x, dzs - rig.z);
  if (rig.init && rig.transition > 0 && gap > 150) { sx = dxs - rig.x; sy = dys - rig.y; sz = dzs - rig.z; }       // very far switch: clean cut
  else if (rig.transition > 0) {                                                                                      // switch glide: capped travel speed
    const cap = 55 * dt, len = Math.hypot(sx, sy, sz);
    if (len > cap) { const q = cap / len; sx *= q; sy *= q; sz *= q; }
  }
  rig.x += sx; rig.y += sy; rig.z += sz;

  // final safety: damping may lag behind a fast turn, so never leave the camera on the far side of a wall
  if (o.raycast) {
    const hit = o.raycast(px, pz, rig.x, rig.z);
    if (hit != null) { const s = Math.max(0.05, hit - 0.06); rig.x = px + (rig.x - px) * s; rig.z = pz + (rig.z - pz) * s; }
  }
  const fovT = 68 + (veh ? Math.min(speed, 34) / 34 * 12 : Math.min(speed, 7.6) / 7.6 * 5);
  rig.fov += (fovT - rig.fov) * (1 - Math.exp(-3 * dt));
  rig.lookX = t.x; rig.lookY = pivotY; rig.lookZ = t.z;
  return rig;
}
