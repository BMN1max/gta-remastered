/* GTA Remastered — world scale standard. ONE unit = ONE METRE everywhere (models, physics, world, camera).
   Every character, NPC, vehicle, door and lane must fit these ranges; tools/validate-scale.mjs and the tests enforce them. */

export const HUMAN = {
  heightAdult: [1.60, 1.95],          // hard limits for any adult
  heightTypical: [1.65, 1.90],        // allowed range for playable characters
  hipFraction: [0.49, 0.57],          // pelvis height / body height
  armSpanFraction: [0.90, 1.08],      // fingertip span / height (T-pose, hand joints ~ 0.92)
  eyeFraction: 0.936,                 // eye height / body height
  radius: 0.45                        // collision radius used by movement.js
};

export const WORLD = {
  laneWidth: [2.7, 3.8], sidewalkMin: 1.5, floorHeight: [2.6, 4.6], industrialBayHeight: [4.0, 9.0],   // warehouse/factory clear height
  doorHeight: [2.0, 2.45], doorWidth: [0.8, 2.2],
  car: { length: [4.0, 5.3], width: [1.7, 2.15], height: [1.3, 1.65], wheelRadius: [0.28, 0.40] },
  streetLight: [5.5, 12], palm: [5, 18]
};

const within = (v, [a, b]) => v >= a && v <= b;
export const inRange = within;

/* Scale factor that makes a model stand `target` metres tall. Refuses to hide unit mistakes:
   anything beyond +/- tolerance is reported as a broken model, not silently scaled. */
export function fitScale(modelHeight, targetHeight, tolerance = 0.12) {
  if (!(modelHeight > 0.2)) return { scale: 1, ok: false, warning: `model height ${modelHeight} m is not a person` };
  const scale = targetHeight / modelHeight;
  const ok = Math.abs(scale - 1) <= tolerance;
  return { scale, ok, warning: ok ? null : `scale ${scale.toFixed(3)} is outside +/-${tolerance * 100}%: the model is probably authored in the wrong units (cm/inch) or is not a normal adult` };
}

/* Checks an adult rig's proportions. m = { height, pelvisY, armSpan? } in metres, feet at y=0. */
export function validateHuman(m) {
  const problems = [];
  if (!within(m.height, HUMAN.heightAdult)) problems.push(`height ${m.height.toFixed(2)} m outside adult range`);
  const hip = m.pelvisY / m.height;
  if (!within(hip, HUMAN.hipFraction)) problems.push(`hip/height ${hip.toFixed(3)} outside ${HUMAN.hipFraction}`);
  if (m.footY !== undefined && Math.abs(m.footY) > 0.03) problems.push(`feet ${m.footY.toFixed(3)} m from ground`);
  return problems;
}

/* Deterministic natural variation for NPCs: approx normal around 1.78 m (men) / 1.65 m (women), sd 0.07, clipped. */
export function npcHeight(seed, female) {
  const h = (a, b) => { const n = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return n - Math.floor(n); };
  const u = (h(seed, 1) + h(seed, 2) + h(seed, 3) + h(seed, 4)) / 4 - 0.5;           // ~bell shaped, sd ~0.14
  const mean = female ? 1.66 : 1.78;
  return Math.min(female ? 1.78 : 1.95, Math.max(female ? 1.52 : 1.62, mean + u * 0.5));
}

/* Eye/camera helpers so framing code never hard-codes a person. */
export const eyeHeight = h => h * HUMAN.eyeFraction;
export const chestHeight = h => h * 0.80;
