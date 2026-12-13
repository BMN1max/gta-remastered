#!/usr/bin/env node
/* Build the GTA Remastered animation packs from the Quaternius Universal Animation Library (CC0).
   usage: node tools/build-anim-library.mjs "<.../Unreal-Godot/UAL1_Standard.glb>" "<.../UAL1_Standard_RM.glb>" [outDir]
   - UAL1_Standard.glb   (root motion off) supplies the clips
   - UAL1_Standard_RM.glb (root motion baked) is read ONLY to measure authored ground speed (m/s) per locomotion clip
   Output: assets/animations/manifest.json + one .pack per load group. Original source files are never modified. */
import fs from 'node:fs';
import path from 'node:path';
import { loadGlb, skeletonOf } from './gltf-lite.mjs';
import { encodeClip, FORMAT_VERSION } from '../anim-pack.js';

/* Category + pack plan. `ship:false` clips are inventoried but not packed (reason recorded). */
export const PLAN = {
  Idle_Loop: ['idle', 'core'], Idle_Talking_Loop: ['idle', 'social'], Idle_Torch_Loop: ['idle', 'social'],
  Walk_Loop: ['walk_run', 'core'], Jog_Fwd_Loop: ['walk_run', 'core'], Walk_Formal_Loop: ['walk_run', 'social'],
  Sprint_Loop: ['sprint', 'core'],
  Jump_Start: ['jump_land', 'core'], Jump_Loop: ['jump_land', 'core'], Jump_Land: ['jump_land', 'core'], Roll: ['jump_land', 'reactions'],
  Crouch_Idle_Loop: ['crouch_stealth', 'core'], Crouch_Fwd_Loop: ['crouch_stealth', 'core'],
  Punch_Jab: ['combat', 'combat'], Punch_Cross: ['combat', 'combat'], Sword_Idle: ['combat', 'combat'], Sword_Attack: ['combat', 'combat'],
  Pistol_Idle_Loop: ['combat', 'combat'], Pistol_Aim_Down: ['combat', 'combat'], Pistol_Aim_Neutral: ['combat', 'combat'], Pistol_Aim_Up: ['combat', 'combat'], Pistol_Shoot: ['combat', 'combat'], Pistol_Reload: ['combat', 'combat'],
  Hit_Chest: ['reactions', 'reactions'], Hit_Head: ['reactions', 'reactions'],
  Death01: ['fall_death', 'reactions'],
  Sitting_Enter: ['sitting', 'social'], Sitting_Idle_Loop: ['sitting', 'social'], Sitting_Talking_Loop: ['sitting', 'social'], Sitting_Exit: ['sitting', 'social'],
  Interact: ['interaction', 'interact'], PickUp_Table: ['interaction', 'interact'], Push_Loop: ['interaction', 'interact'], Fixing_Kneeling: ['interaction', 'interact'], Driving_Loop: ['interaction', 'core'],
  Swim_Idle_Loop: ['swimming', 'swim'], Swim_Fwd_Loop: ['swimming', 'swim'],
  Dance_Loop: ['other', 'social'],
  A_TPose: ['other', null, 'reference pose, not an animation (single static pose)'],
  Spell_Simple_Enter: ['other', null, 'fantasy spell-casting; no use in a crime game'], Spell_Simple_Idle_Loop: ['other', null, 'fantasy spell-casting; no use in a crime game'],
  Spell_Simple_Shoot: ['other', null, 'fantasy spell-casting; no use in a crime game'], Spell_Simple_Exit: ['other', null, 'fantasy spell-casting; no use in a crime game']
};
const GROUNDED = new Set(['idle', 'walk_run', 'sprint', 'crouch_stealth']);   // feet planted: ground-contact correction applies
const LOOPS = /_Loop$|^Sword_Idle$/;
const SPEED_CLIPS = ['Walk_Loop', 'Walk_Formal_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Crouch_Fwd_Loop', 'Swim_Fwd_Loop'];

export function build(stdPath, rmPath, outDir) {
  const g = loadGlb(stdPath), sk = skeletonOf(g.json), B = sk.length, idx = new Map(g.json.skins[0].joints.map((n, i) => [n, i]));
  const pelvis = sk.findIndex(b => b.name === 'pelvis');
  const clips = g.json.animations.map(a => {
    const bones = Array.from({ length: B }, (_, b) => ({ constant: true, q: new Float32Array(sk[b].q) }));
    let keys = 0, pelvisT = null;
    for (const c of a.channels) {
      const s = a.samplers[c.sampler], t = g.accessor(s.input), v = g.accessor(s.output), b = idx.get(c.target.node);
      keys = Math.max(keys, t.length);
      if (c.target.path === 'rotation') {
        const q = Float32Array.from(v);
        for (let f = 1; f < t.length; f++) { const d = q[f * 4] * q[f * 4 - 4] + q[f * 4 + 1] * q[f * 4 - 3] + q[f * 4 + 2] * q[f * 4 - 2] + q[f * 4 + 3] * q[f * 4 - 1]; if (d < 0) for (let k = 0; k < 4; k++) q[f * 4 + k] = -q[f * 4 + k]; }
        let constant = true; for (let i = 4; i < q.length && constant; i++) if (Math.abs(q[i] - q[i % 4]) > 1e-5) constant = false;
        bones[b] = constant ? { constant: true, q: q.slice(0, 4) } : { constant: false, q };
      } else if (c.target.path === 'translation' && b === pelvis) pelvisT = Float32Array.from(v);
    }
    return { name: a.name, keys, bones, pelvisT };
  });
  // authored ground speed from the root-motion variant
  const speeds = {};
  if (rmPath) {
    const r = loadGlb(rmPath), rsk = skeletonOf(r.json), ridx = new Map(r.json.skins[0].joints.map((n, i) => [n, i]));
    const rootBone = rsk.findIndex(b => b.name === 'root');
    for (const a of r.json.animations) {
      if (!SPEED_CLIPS.includes(a.name)) continue;
      for (const c of a.channels) {
        if (c.target.path !== 'translation' || ridx.get(c.target.node) !== rootBone) continue;
        const t = r.accessor(a.samplers[c.sampler].input), v = r.accessor(a.samplers[c.sampler].output), n = t.length - 1;
        const dist = Math.hypot(v[n * 3] - v[0], v[n * 3 + 1] - v[1], v[n * 3 + 2] - v[2]);
        speeds[a.name] = +(dist / (t[n] - t[0])).toFixed(3);
      }
    }
  }
  fs.mkdirSync(outDir, { recursive: true });
  const packs = {}, manifest = {
    version: FORMAT_VERSION, fps: 30, source: { name: 'Quaternius Universal Animation Library [Standard]', licence: 'CC0 1.0', url: 'https://quaternius.com', file: path.basename(stdPath) },
    skeleton: sk.map(b => ({ name: b.name, parent: b.parent, t: b.t.map(Math.fround), q: b.q.map(Math.fround) })), clips: {}, rejected: {}, packs: {}
  };
  for (const c of clips) {
    const plan = PLAN[c.name];
    if (!plan) throw new Error('clip not in plan (new animation in source?): ' + c.name);
    const [category, pack, why] = plan;
    if (!pack) { manifest.rejected[c.name] = why; continue; }
    const bytes = encodeClip(c, B);
    const p = (packs[pack] ||= { chunks: [], size: 0, clips: [] });
    manifest.clips[c.name] = { category, pack, keys: c.keys, duration: +((c.keys - 1) / 30).toFixed(4), loop: LOOPS.test(c.name), grounded: GROUNDED.has(category), offset: p.size, bytes: bytes.length, ...(speeds[c.name] ? { speed: speeds[c.name] } : {}) };
    p.chunks.push(bytes); p.size += bytes.length; p.clips.push(c.name);
  }
  for (const [name, p] of Object.entries(packs)) {
    const file = `${name}.pack`; fs.writeFileSync(path.join(outDir, file), Buffer.concat(p.chunks));
    manifest.packs[name] = { file, bytes: p.size, clips: p.clips };
  }
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest));
  return { manifest, speeds, total: clips.length };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [std, rm, out = 'assets/animations'] = process.argv.slice(2);
  if (!std) { console.error('usage: build-anim-library.mjs <UAL1_Standard.glb> [UAL1_Standard_RM.glb] [outDir]'); process.exit(2); }
  const r = build(std, rm, out), m = r.manifest;
  console.log(`source clips: ${r.total}; packed: ${Object.keys(m.clips).length}; rejected: ${Object.keys(m.rejected).length}`);
  for (const [n, p] of Object.entries(m.packs)) console.log(`  ${n}.pack  ${(p.bytes / 1024).toFixed(1)} KB  ${p.clips.length} clips`);
  console.log('measured authored speeds (m/s):', r.speeds);
}
