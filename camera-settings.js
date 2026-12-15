/* GTA Remastered — camera profiles and persisted camera settings (pure JS, unit-tested).
   Three selectable distances: close / standard / wide, separate profiles for on-foot and vehicles. */

export const DISTANCE_MODES = ['close', 'standard', 'wide'];
export const FOOT_PROFILES = {
  close: { dist: 3.0, fov: 60 },       // tight over-the-shoulder exploration
  standard: { dist: 4.0, fov: 62 },    // balanced default (was 6.4 m / 68° / +3.5 m high)
  wide: { dist: 5.6, fov: 66 }         // more surroundings
};
export const VEHICLE_PROFILES = {
  close: { dist: 6.6, fov: 62 }, standard: { dist: 8.2, fov: 66 }, wide: { dist: 10.6, fov: 70 }
};
export const LIMITS = { height: [-0.4, 0.8], shoulder: [-0.9, 0.9], shake: [0, 1] };
export const STORAGE_KEY = 'gtvi.camera.v1';

const clamp = (v, [a, b]) => Math.max(a, Math.min(b, v));
/* Mobile gets the tighter profile by default so the character is readable on a phone screen. */
export const defaultSettings = (mobile = false) => ({ distance: mobile ? 'close' : 'standard', height: 0, shoulder: 0.55, shake: 0.5 });

/* Accepts anything (corrupt JSON, old versions, hostile values) and always returns valid settings. */
export function sanitize(input, mobile = false) {
  const d = defaultSettings(mobile), s = input && typeof input === 'object' ? input : {};
  const num = (v, def, lim) => (typeof v === 'number' && Number.isFinite(v) ? clamp(v, lim) : def);
  return {
    distance: DISTANCE_MODES.includes(s.distance) ? s.distance : d.distance,
    height: num(s.height, d.height, LIMITS.height), shoulder: num(s.shoulder, d.shoulder, LIMITS.shoulder), shake: num(s.shake, d.shake, LIMITS.shake)
  };
}

export function loadSettings(storage, mobile = false) {
  try { const raw = storage?.getItem(STORAGE_KEY); return sanitize(raw ? JSON.parse(raw) : null, mobile); } catch { return defaultSettings(mobile); }
}
export function saveSettings(storage, settings) {
  if (!storage) return false;
  try { storage.setItem(STORAGE_KEY, JSON.stringify(sanitize(settings))); return true; } catch { return false; }   // private mode / quota: keep working in memory
}
export const nextDistance = d => DISTANCE_MODES[(DISTANCE_MODES.indexOf(d) + 1) % DISTANCE_MODES.length];
