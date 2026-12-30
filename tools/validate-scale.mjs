#!/usr/bin/env node
/* World scale validator: checks the REAL constants the game builds with against realistic metre ranges.
   usage: node tools/validate-scale.mjs   (exit 1 on any violation; also run by tests/scale.test.mjs)
   One unit = one metre. Add new dimensions to the checks below when new systems are added. */
import { WORLD, HUMAN, inRange } from '../character-scale.js';
import { ROAD } from '../leonida-world.js';
import { STYLE } from '../city-gen.js';
import { sedanBounds, WHEEL } from '../vehicle-spec.js';
import { ROSTER } from '../roster.js';
import { FOOT_PROFILES } from '../camera-settings.js';
import fs from 'node:fs';
import path from 'node:path';

export function validateScale() {
  const out = [], check = (name, value, range, unit = 'm') => out.push({ name, value: +value.toFixed(3), range, unit, ok: inRange(value, range) });
  for (const [k, r] of Object.entries(ROAD)) {
    const lanes = Math.max(1, Math.round(r.w / 3.4));
    if (k !== 'minor') check(`road ${k}: width per lane (${lanes} lanes)`, r.w / lanes, WORLD.laneWidth);
    if (r.walk) check(`road ${k}: sidewalk width`, r.walk, [WORLD.sidewalkMin, 6]);
  }
  check('road minor: width (single track)', ROAD.minor.w, [3.0, 7.0]);
  for (const [k, s] of Object.entries(STYLE)) check(`building ${k}: ${k === 'indus' ? 'bay clear height' : 'floor height'}`, s.floorH, k === 'indus' ? WORLD.industrialBayHeight : WORLD.floorHeight);
  const arch = fs.readFileSync(path.resolve(import.meta.dirname, '../arch.js'), 'utf8');
  const door = arch.match(/eBox\(b, f, s, 0, 0, w, ([\d.]+), \.08, door\)/);
  check('entrance door leaf height', door ? +door[1] : NaN, WORLD.doorHeight);
  const b = sedanBounds(), C = WORLD.car;
  check('sedan length', b.length, C.length); check('sedan width', b.width, C.width); check('sedan height', b.height, C.height); check('sedan wheel radius', WHEEL.radius, C.wheelRadius);
  check('sedan ground clearance', b.groundClearance, [0.12, 0.30]);
  for (const c of ROSTER) check(`character ${c.id} height`, c.height, HUMAN.heightTypical);
  check('person vs sedan roof (sedan roof below a 1.84 m adult head)', b.height, [1.3, 1.84]);
  check('close camera distance (>= 2.5 m so the head is never cropped)', FOOT_PROFILES.close.dist, [2.5, 4]);
  return out;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const r = validateScale(); let bad = 0;
  for (const x of r) { console.log(`${x.ok ? 'ok  ' : 'FAIL'} ${x.name}: ${x.value} ${x.unit}  (allowed ${x.range[0]}-${x.range[1]})`); if (!x.ok) bad++; }
  console.log(bad ? `\n${bad} scale violation(s)` : `\nall ${r.length} scale checks pass`); process.exit(bad ? 1 : 0);
}
