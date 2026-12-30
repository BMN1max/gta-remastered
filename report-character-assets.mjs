#!/usr/bin/env node
/* Verified report of the character models the roster actually points at: existence, size, rig, textures, real dimensions.
   usage: node tools/report-character-assets.mjs   (reads GLB headers; does not render) */
import fs from 'node:fs';
import path from 'node:path';
import { loadGlb, skeletonOf } from './gltf-lite.mjs';
import { restWorld, skeletonsMatch } from '../anim-retarget.js';
import { ROSTER, STAND_IN_MODEL } from '../roster.js';
import { fitScale, validateHuman } from '../character-scale.js';

const root = path.resolve(import.meta.dirname, '..'), man = JSON.parse(fs.readFileSync(path.join(root, 'assets/animations/manifest.json'), 'utf8'));
let failed = 0;
for (const c of ROSTER) {
  const file = path.join(root, c.model);
  if (!fs.existsSync(file)) { console.log(`${c.id}: MISSING ${c.model}\n   -> the game falls back to the shared stand-in (${STAND_IN_MODEL}) and then to a placeholder mannequin`); failed++; continue; }
  const g = loadGlb(file), j = g.json, sk = skeletonOf(j), rw = restWorld(sk);
  const pos = j.meshes.flatMap(m => m.primitives).map(p => j.accessors[p.attributes.POSITION]);
  const minY = Math.min(...pos.map(a => a.min[1])), maxY = Math.max(...pos.map(a => a.max[1])), H = maxY - minY, pel = rw.P[sk.findIndex(b => b.name === 'pelvis')][1] - minY;
  const tris = j.meshes.flatMap(m => m.primitives).reduce((a, p) => a + (p.indices != null ? j.accessors[p.indices].count / 3 : 0), 0);
  const fit = fitScale(H, c.height), problems = validateHuman({ height: H, pelvisY: pel, footY: minY });
  console.log(`${c.id} (${c.name})`);
  console.log(`   file ${c.model}  ${(fs.statSync(file).size / 1048576).toFixed(1)} MB   triangles ${Math.round(tris)}   meshes ${j.meshes.length}   materials ${j.materials.length}   images ${(j.images || []).length}`);
  console.log(`   skeleton ${sk.length} joints, matches animation library: ${skeletonsMatch(man.skeleton, sk)}   embedded clips: ${(j.animations || []).map(a => `${a.name} (${a.channels.length} ch)`).join(', ') || 'none'}`);
  console.log(`   measured height ${H.toFixed(3)} m, hip ${pel.toFixed(2)} m (${(pel / H).toFixed(2)}), feet ${minY.toFixed(3)} m from ground; roster height ${c.height} m -> scale ${fit.scale.toFixed(3)} ${fit.ok ? '(ok)' : '(' + fit.warning + ')'}`);
  console.log(`   standard check: ${problems.length ? 'FAIL ' + problems.join('; ') : 'pass'}`);
  if (problems.length || !fit.ok) failed++;
}
console.log(failed ? `\n${failed} problem(s)` : '\nall roster models present and within the scale standard');
process.exit(failed ? 1 : 0);
