import assert from 'node:assert/strict';
import { validateScale } from '../tools/validate-scale.mjs';
const r = validateScale(); let passed = 0;
for (const x of r) { assert.ok(x.ok, `${x.name}: ${x.value} outside ${x.range}`); passed++; }
assert.ok(r.length >= 20, 'validator checks enough dimensions');
console.log(`${passed} scale checks pass`);
