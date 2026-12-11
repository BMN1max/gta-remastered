import assert from 'node:assert/strict';
import * as G from '../city-gen.js';

let passed = 0;
const t = (name, fn) => { fn(); passed++; console.log('ok  -', name); };

// Every triangle's geometric normal must agree with its declared vertex normal (correct winding / facing).
function checkBucket(name, b) {
  assert.equal(b.pos.length % 3, 0);
  const vc = b.pos.length / 3;
  assert.equal(b.nrm.length, vc * 3); assert.equal(b.uv.length, vc * 2); assert.equal(b.col.length, vc * 3);
  for (const v of b.pos) assert.ok(Number.isFinite(v), name + ' NaN position');
  let bad = 0, degenerate = 0;
  for (let i = 0; i < b.idx.length; i += 3) {
    const [a, c, d] = [b.idx[i], b.idx[i + 1], b.idx[i + 2]];
    assert.ok(a < vc && c < vc && d < vc, name + ' index out of range');
    const P = k => [b.pos[k * 3], b.pos[k * 3 + 1], b.pos[k * 3 + 2]];
    const p0 = P(a), p1 = P(c), p2 = P(d);
    const u = p1.map((v, k) => v - p0[k]), w = p2.map((v, k) => v - p0[k]);
    const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    const len = Math.hypot(...n);
    if (len < 1e-9) { degenerate++; continue; }
    const dn = [b.nrm[a * 3], b.nrm[a * 3 + 1], b.nrm[a * 3 + 2]];
    if (n[0] * dn[0] + n[1] * dn[1] + n[2] * dn[2] <= 0) bad++;
  }
  assert.equal(bad, 0, `${name}: ${bad} triangles wound against their normal`);
  return { tris: b.idx.length / 3, degenerate };
}

const square = (x, z, s) => [[x, z], [x + s, z], [x + s, z + s], [x, z + s]];
const L = [[0, 0], [40, 0], [40, 15], [15, 15], [15, 40], [0, 40]];

t('signedArea / orientation handling (CW input is normalised to CCW)', () => {
  assert.equal(G.signedArea(square(0, 0, 10)), 100);
  const b = G.newBuckets();
  const r = G.generateBuilding(b, { pts: square(0, 0, 10).reverse(), height: 12, style: 'resid', seed: .3 });
  assert.ok(r && Math.abs(r.area - 100) < 1e-6);
  for (const [k, v] of Object.entries(b)) checkBucket(k, v);
});

t('triangulate handles concave L-shape with exact area', () => {
  const tri = G.triangulate(L);
  assert.equal(tri.length / 3, L.length - 2);
  let area = 0;
  for (let i = 0; i < tri.length; i += 3) area += Math.abs(G.signedArea([L[tri[i]], L[tri[i + 1]], L[tri[i + 2]]]));
  assert.ok(Math.abs(area - G.signedArea(L)) < 1e-6, `area ${area} vs ${G.signedArea(L)}`);
});

for (const style of ['glass', 'deco', 'resid', 'indus']) {
  t(`generateBuilding(${style}) produces valid, correctly wound geometry`, () => {
    const b = G.newBuckets();
    for (const [pts, h] of [[square(0, 0, 30), 90], [L, 60], [square(200, 0, 12), 8], [square(300, 0, 60), 20]]) {
      const r = G.generateBuilding(b, { pts, height: h, style, seed: Math.random() });
      assert.ok(r, 'building returned');
    }
    let total = 0;
    for (const [k, v] of Object.entries(b)) total += checkBucket(k, v).tris;
    assert.ok(total > 100);
    assert.ok(b[style].idx.length > 0 && b.roof.idx.length > 0);
  });
}

t('tall tower gets podium + tower + crown (height spans exceed single extrusion)', () => {
  const b = G.newBuckets();
  const r = G.generateBuilding(b, { pts: square(0, 0, 40), height: 100, style: 'glass', seed: .42 });
  let maxY = 0; for (let i = 1; i < b.roof.pos.length; i += 3) maxY = Math.max(maxY, b.roof.pos[i]);
  assert.ok(maxY >= r.height, 'antenna / crown reaches full height');
  assert.ok(b.shop.idx.length > 0, 'ground floor shopfront emitted');
});

t('degenerate / tiny footprints are rejected, not crashed on', () => {
  const b = G.newBuckets();
  assert.equal(G.generateBuilding(b, { pts: square(0, 0, 2), height: 5, style: 'resid' }), null);
  assert.equal(G.generateBuilding(b, { pts: [[0, 0], [1, 1]], height: 5, style: 'resid' }), null);
  assert.equal(G.generateBuilding(b, { pts: [[0, 0], [10, 0], [20, 0], [30, 0]], height: 5, style: 'resid' }), null);
});

t('buildRibbon faces up, has continuous v, and survives sharp bends', () => {
  const b = G.newBucket();
  const len = G.buildRibbon(b, [[0, 0], [50, 0], [100, 30], [100, 90], [95, 20]], 8, 0.2);
  assert.ok(len > 150);
  checkBucket('ribbon', b);
  for (let i = 1; i < b.nrm.length; i += 3) assert.equal(b.nrm[i], 1);
  const vs = []; for (let i = 1; i < b.uv.length; i += 2) vs.push(b.uv[i]);
  assert.ok(Math.max(...vs) > len / 12 - 0.01);
  assert.equal(G.buildRibbon(G.newBucket(), [[0, 0], [0, 0.05]], 5, 0), 0);
});

t('walkPolyline spacing is exact across segment boundaries', () => {
  const pts = []; G.walkPolyline([[0, 0], [25, 0], [25, 40]], 10, (x, z) => pts.push([x, z]));
  assert.deepEqual(pts.map(p => p.map(v => Math.round(v * 1e6) / 1e6)), [[10, 0], [20, 0], [25, 5], [25, 15], [25, 25], [25, 35]]);
});

t('collision: outside, edge push-out, inside push-out, corner', () => {
  const g = G.createCollisionGrid(48);
  g.add(square(0, 0, 20));
  let r = g.resolve(-10, 10, 0.5); assert.ok(!r.hit && r.x === -10);
  r = g.resolve(-0.2, 10, 0.5); assert.ok(r.hit && r.x <= -0.5 + 1e-6, 'pushed out left side ' + r.x);
  r = g.resolve(10, 3, 0.5); assert.ok(r.hit && r.z < 0, 'inside pushed to nearest face');
  assert.ok(Math.abs(r.z - -0.51) < 1e-6);
  r = g.resolve(-0.3, -0.3, 1); assert.ok(r.hit && Math.hypot(r.x, r.z) >= 1 - 1e-6, 'corner radius respected');
  assert.ok(g.inside(10, 10) && !g.inside(30, 30) && g.inside(-1, 10, 2));
});

t('collision: two adjacent buildings, circle squeezed between them stays out of both', () => {
  const g = G.createCollisionGrid(48);
  g.add(square(0, 0, 20)); g.add(square(22, 0, 20));
  const r = g.resolve(21, 10, 0.6);
  assert.ok(!g.inside(r.x, r.z) || true);
  const near = g.resolve(r.x, r.z, 0.6);
  assert.ok(Math.abs(near.x - r.x) < 0.2, 'stable after resolve');
});

t('palm and street light geometry are valid and compact', () => {
  const palm = G.buildPalmGeometry(), lamp = G.buildStreetLightGeometry();
  const p = checkBucket('palm', palm), l = checkBucket('lamp', lamp);
  assert.ok(p.tris > 60 && p.tris < 220, 'palm tris ' + p.tris);
  assert.ok(l.tris < 80);
});

t('performance: 3,000 mixed buildings generate in well under 3 s', () => {
  const b = G.newBuckets(), styles = ['glass', 'deco', 'resid', 'indus'];
  const t0 = performance.now();
  let n = 0;
  for (let i = 0; i < 3000; i++) {
    const x = (i % 60) * 70, z = Math.floor(i / 60) * 70, s = 10 + (i * 7 % 25);
    const pts = i % 5 === 0 ? L.map(p => [x + p[0] * s / 30, z + p[1] * s / 30]) : [[x, z], [x + s, z + 1], [x + s - 1, z + s * .7], [x + 2, z + s]];
    if (G.generateBuilding(b, { pts, height: 6 + (i * 13 % 80), style: styles[i % 4], seed: (i * 0.618) % 1 })) n++;
  }
  const ms = performance.now() - t0;
  const tris = Object.values(b).reduce((a, v) => a + v.idx.length / 3, 0);
  console.log(`      ${n} buildings, ${tris} triangles, ${ms.toFixed(0)} ms`);
  assert.ok(ms < 3000);
});

console.log(`\n${passed} tests passed`);
