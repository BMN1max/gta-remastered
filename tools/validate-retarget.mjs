#!/usr/bin/env node
/* Measures retarget quality with forward kinematics on the real character rigs.
   usage: node tools/validate-retarget.mjs <manifest dir> <character.glb> [<character.glb> ...]
   Metrics per locomotion clip: lowest ankle height above its rest height during the cycle (foot sink/float, cm),
   and ankle sweep range (stride) in the pelvis frame. Compares retargeted result against the source skeleton. */
import fs from 'node:fs';
import path from 'node:path';
import { loadGlb, skeletonOf } from './gltf-lite.mjs';
import { decodeClip } from '../anim-pack.js';
import { retargetClip, restWorld, pose, footMin, skeletonsMatch } from '../anim-retarget.js';

export function footMetrics(skel, clip) {
  const names = skel.map(b => b.name), a = [names.indexOf('foot_l'), names.indexOf('foot_r')], pel = names.indexOf('pelvis');
  let lo = 1e9, hi = -1e9;
  for (let f = 0; f < clip.keys; f++) { const { P } = pose(skel, clip, f); for (const i of a) { const rel = P[i][2] - P[pel][2]; lo = Math.min(lo, rel); hi = Math.max(hi, rel); } }
  return { footMinCm: +(footMin(skel, clip) * 100).toFixed(1), sweepM: +(hi - lo).toFixed(3) };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const [dir, ...chars] = process.argv.slice(2), man = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const src = man.skeleton.map(b => ({ ...b })), packs = {};
  const clipOf = name => { const m = man.clips[name]; packs[m.pack] ||= fs.readFileSync(path.join(dir, man.packs[m.pack].file)); return decodeClip(packs[m.pack].subarray(m.offset, m.offset + m.bytes), src.length, m.keys); };
  const targets = [['SOURCE (UAL)', src], ...chars.map(c => [path.basename(c, '.glb'), skeletonOf(loadGlb(c).json)])];
  for (const [label, skel] of targets) {
    console.log(`\n== ${label}  match=${skeletonsMatch(src, skel)}  hip height ${restWorld(skel).P[skel.findIndex(b => b.name === 'pelvis')][1].toFixed(3)} m`);
    for (const n of ['Idle_Loop', 'Walk_Loop', 'Jog_Fwd_Loop', 'Sprint_Loop', 'Crouch_Fwd_Loop', 'Jump_Loop', 'Sitting_Idle_Loop']) {
      const c = clipOf(n), src0 = label.startsWith('SOURCE'), g = man.clips[n].grounded;
      const raw = src0 ? c : retargetClip(c, src, skel), fix = src0 ? c : retargetClip(c, src, skel, { groundFix: g });
      const m0 = footMetrics(skel, raw), m1 = footMetrics(skel, fix), spd = man.clips[n].speed;
      console.log(`  ${n.padEnd(18)} foot min ${String(m0.footMinCm).padStart(5)} cm${src0 ? '' : ` -> ${String(m1.footMinCm).padStart(5)} cm after ground fix${g ? '' : ' (not applied: airborne/seated)'}`}   sweep ${m0.sweepM} m   ${spd ? 'authored ' + spd + ' m/s' : ''}`);
    }
  }
}
