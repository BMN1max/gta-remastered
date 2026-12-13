/* GTA Remastered — playable roster and character manager (pure JS, unit-tested).
   Two ORIGINAL protagonists. Names, backstory and designs are our own; no third-party character
   likenesses or extracted game assets are used. Model slots point at assets/characters/<id>/<id>.glb
   (see ASSETS.md for the authoring/licensing pipeline). */
import { createMotor, stepMotor } from './movement.js';

export const ROSTER = [
  {
    id: 'eli', name: 'Eli Navarro', height: 1.82,
    model: 'https://tevy.dev/models/casual-walker/v1/lod0.glb',
    modelMobile: 'https://tevy.dev/models/casual-walker/v1/lod1.glb',
    // Authored locomotion speeds (m/s) of the clips inside the GLB; used to scale playback and avoid foot sliding.
    clipSpeeds: { walk: 1.4, run: 3.9, sprint: 6.4 }
  },
  {
    id: 'mara', name: 'Mara Quinn', height: 1.7,
    model: 'https://tevy.dev/models/hiker/v1/lod0.glb',
    modelMobile: 'https://tevy.dev/models/hiker/v1/lod1.glb',
    clipSpeeds: { walk: 1.35, run: 3.7, sprint: 6.0 }
  }
];

/* Interim rigged stand-in (CC0 per its source; licence to be re-verified before release).
   Used only when a character's own GLB is absent. Both characters share it until real models exist. */
export const STAND_IN_MODEL = 'https://tevy.dev/models/casual-walker/v1/lod0.glb';

const rightOf = yaw => [Math.cos(yaw), -Math.sin(yaw)];

export function createCharacterManager(roster, spawn, collide) {
  const offsets = [[0, 0], [2.6, -1.4]];
  const chars = roster.map((r, i) => {
    let x = spawn.x + (offsets[i]?.[0] || i * 2), z = spawn.z + (offsets[i]?.[1] || 0);
    if (collide) { const c = collide(x, z, 0.6); x = c.x; z = c.z; }
    return { ...r, mode: 'foot', vehicleId: null, motor: createMotor({ x, z, yaw: spawn.yaw || 0 }) };
  });
  let activeIdx = 0;
  const mgr = {
    chars,
    get active() { return chars[activeIdx]; },
    get inactive() { return chars.filter((_, i) => i !== activeIdx); },
    byId: id => chars.find(c => c.id === id),
    /* Switch control. Position, yaw, speed, vehicle seat all live on the character, so nothing is lost. */
    switchTo(idOrIndex) {
      const idx = typeof idOrIndex === 'number' ? idOrIndex : chars.findIndex(c => c.id === idOrIndex);
      if (idx < 0 || idx >= chars.length || idx === activeIdx) return null;
      const from = chars[activeIdx]; activeIdx = idx;
      return { from, to: chars[idx] };
    },
    switchNext() { return mgr.switchTo((activeIdx + 1) % chars.length); },
    /* Active character gets into the nearest free vehicle within `reach` metres. */
    enter(vehicles, reach = 5) {
      const a = mgr.active; if (a.mode !== 'foot') return null;
      let best = null, bd = reach;
      for (const v of vehicles) { if (v.driver) continue; const d = Math.hypot(v.x - a.motor.x, v.z - a.motor.z); if (d < bd) { bd = d; best = v; } }
      if (!best) return null;
      a.mode = 'driving'; a.vehicleId = best.id; best.driver = a.id;
      return best;
    },
    exit(vehicles, collide2 = collide) {
      const a = mgr.active; if (a.mode !== 'driving') return null;
      const v = vehicles.find(q => q.id === a.vehicleId); if (!v) return null;
      const [rx, rz] = rightOf(v.yaw);
      let x = v.x + rx * 2.7, z = v.z + rz * 2.7;
      if (collide2) { const c = collide2(x, z, 0.6); x = c.x; z = c.z; }
      Object.assign(a.motor, { x, z, y: 0, yaw: v.yaw, speed: 0, vy: 0, grounded: true });
      a.mode = 'foot'; a.vehicleId = null; v.driver = null;
      return a;
    },
    /* Inactive on-foot characters stand idle in the world; this keeps gravity/collision valid. */
    stepInactive(dt) {
      for (let i = 0; i < chars.length; i++) {
        if (i === activeIdx || chars[i].mode !== 'foot') continue;
        stepMotor(chars[i].motor, { dirX: 0, dirZ: 0, mag: 0, sprint: false }, dt, collide);
      }
    }
  };
  return mgr;
}
