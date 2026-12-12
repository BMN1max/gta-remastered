#!/usr/bin/env node
/* Asset intake gate: node tools/inspect-glb.mjs file.glb [...]
   Reads the GLB header only (no WebGL needed) and reports what the asset actually contains,
   its embedded licence/source metadata (Sketchfab writes it into asset.extras), and whether it fits
   the game's mobile budgets. Exit code 1 if any file fails a hard check. */
import fs from 'node:fs';
import path from 'node:path';

const BUDGET = { character: { tris: 60000, textures: 8 }, vehicle: { tris: 80000, textures: 12 }, prop: { tris: 60000, textures: 6 } };

export function readGlb(file) {
  const fd = fs.openSync(file, 'r'), head = Buffer.alloc(20);
  fs.readSync(fd, head, 0, 20, 0);
  if (head.toString('latin1', 0, 4) !== 'glTF') throw new Error('not a binary glTF');
  const jsonLen = head.readUInt32LE(12), buf = Buffer.alloc(jsonLen);
  fs.readSync(fd, buf, 0, jsonLen, 20); fs.closeSync(fd);
  return JSON.parse(buf.toString('utf8'));
}

export function summarize(file, kind = 'prop') {
  const j = readGlb(file), ex = j.asset?.extras || {};
  const tris = (j.meshes || []).flatMap(m => m.primitives).reduce((a, p) => a + (p.indices != null ? j.accessors[p.indices].count / 3 : 0), 0);
  const pos = (j.meshes || []).flatMap(m => m.primitives).map(p => j.accessors[p.attributes.POSITION]).filter(a => a?.min);
  const size = [0, 1, 2].map(i => +(Math.max(...pos.map(a => a.max[i])) - Math.min(...pos.map(a => a.min[i]))).toFixed(2));
  const lic = ex.license || 'UNKNOWN', problems = [], warnings = [];
  if (/NC/.test(lic)) problems.push('licence is NON-COMMERCIAL');
  if (/UNKNOWN/.test(lic)) problems.push('no licence metadata');
  const b = BUDGET[kind];
  if (tris > b.tris) problems.push(`${Math.round(tris)} triangles exceeds ${kind} mobile budget ${b.tris}`);
  if ((j.textures || []).length > b.textures) warnings.push(`${j.textures.length} textures (budget ${b.textures})`);
  if (kind === 'character') {
    if (!(j.skins || []).length) problems.push('no skeleton (static mesh, cannot be animated)');
    if (!(j.animations || []).length) warnings.push('no animation clips');
  }
  if ((j.extensionsUsed || []).includes('KHR_materials_unlit')) warnings.push('KHR_materials_unlit: ignores scene lighting');
  return {
    file: path.basename(file), MB: +(fs.statSync(file).size / 1048576).toFixed(1), title: ex.title, author: ex.author, licence: lic, source: ex.source,
    nodes: (j.nodes || []).length, meshes: (j.meshes || []).length, triangles: Math.round(tris), materials: (j.materials || []).length, textures: (j.textures || []).length,
    skins: (j.skins || []).length, joints: (j.skins || []).reduce((a, s) => a + s.joints.length, 0), animations: (j.animations || []).length, boundsMetres: size, problems, warnings
  };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const args = process.argv.slice(2); let bad = 0;
  for (const a of args) {
    const [f, kind] = a.split(':');
    const s = summarize(f, kind || 'prop'); console.log(JSON.stringify(s, null, 1));
    if (s.problems.length) bad++;
  }
  process.exit(bad ? 1 : 0);
}
