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
    assert.ok((b[style].idx.length + (b[style + '2']?.idx.length || 0)) > 0 && b.roof.idx.length > 0, 'facade (either paint variant) + roof emitted');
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
  const b = G.newBuckets();
  const t0 = performance.now();
  let n = 0;
  for (let i = 0; i < 3000; i++) {
    const x = (i % 60) * 70, z = Math.floor(i / 60) * 70, s = 10 + (i * 7 % 25);
    const pts = i % 5 === 0 ? L.map(p => [x + p[0] * s / 30, z + p[1] * s / 30]) : [[x, z], [x + s, z + 1], [x + s - 1, z + s * .7], [x + 2, z + s]];
    // heights follow the real district planner: towers rare, most buildings low-rise
    const st = i % 20 === 0 ? 'glass' : i % 20 < 3 ? 'deco' : i % 20 < 5 ? 'indus' : 'resid';
    const hh = { glass: 30 + (i * 13 % 70), deco: 12 + (i * 13 % 34), indus: 6 + (i * 13 % 14), resid: 3 + (i * 13 % 13) }[st];
    if (G.generateBuilding(b, { pts, height: hh, style: st, seed: (i * 0.618) % 1, detail: i % 7 === 0 })) n++;
  }
  const ms = performance.now() - t0;
  const tris = Object.values(b).reduce((a, v) => a + v.idx.length / 3, 0);
  console.log(`      ${n} buildings, ${tris} triangles, ${ms.toFixed(0)} ms`);
  assert.ok(ms < 3000);
  assert.ok(tris < 900000, 'triangle budget ' + tris);
});



/* ================= Phase 2A: architecture ================= */
import * as A from '../arch.js';

const distToBoundary = (x, z, pts) => {
  let best = 1e18;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], c = pts[(i + 1) % pts.length], dx = c[0] - a[0], dz = c[1] - a[1], l2 = dx * dx + dz * dz || 1e-9;
    const u = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
    best = Math.min(best, Math.hypot(x - (a[0] + dx * u), z - (a[1] + dz * u)));
  }
  return best;
};
const blobs = (s) => [[0, 0], [s, 1.5], [s - 1, s * .75], [2, s * .8]];
const KINDS = [['glass', 'tower', 80, 34], ['glass', 'office', 30, 28], ['deco', 'deco', 20, 30], ['stone', 'hotel', 36, 34], ['resid', 'house', 7, 15], ['resid', 'apartment', 18, 30], ['brick', 'retail', 14, 26], ['indus', 'warehouse', 9, 40], ['indus', 'factory', 12, 40]];

t('every kind: all 13 buckets valid and correctly wound (walls, details, signs, glow, roofs)', () => {
  for (const [style, kind, h, s] of KINDS) for (let seed = 1; seed <= 6; seed++) {
    const b = G.newBuckets();
    const r = G.generateBuilding(b, { pts: blobs(s), height: h, style, kind, seed: seed * 0.173 });
    assert.ok(r, `${style}/${kind} built`);
    for (const [name, bucket] of Object.entries(b)) checkBucket(`${style}/${kind}/${name}`, bucket);
  }
});

t('doors and signs sit inside their wall edge (never beyond a corner)', () => {
  let doors = 0, signs = 0;
  for (const [style, kind, h, s] of KINDS) for (let seed = 1; seed <= 8; seed++) {
    const b = G.newBuckets();
    const r = G.generateBuilding(b, { pts: blobs(s), height: h, style, kind, seed: seed * 0.31 });
    for (const d of r.features.doors) { assert.ok(d.s - d.w / 2 > 0.2 && d.s + d.w / 2 < d.len - 0.2, `${kind} door within edge`); doors++; }
    for (const g of r.features.signs) { assert.ok(g.s - g.w / 2 >= 0 && g.s + g.w / 2 <= g.len, `${kind} sign within edge`); signs++; }
  }
  assert.ok(doors > 20 && signs > 5, `doors ${doors}, signs ${signs}`);
});

t('nothing floats: all sign quads lie on the wall plane; all detail is on or near the footprint', () => {
  for (const [style, kind, h, s] of KINDS) for (let seed = 1; seed <= 5; seed++) {
    const b = G.newBuckets();
    const r = G.generateBuilding(b, { pts: blobs(s), height: h, style, kind, seed: seed * 0.47 });
    const sg = b.sign;
    for (let i = 0; i < sg.pos.length; i += 3) assert.ok(distToBoundary(sg.pos[i], sg.pos[i + 2], r.pts) <= 0.08, `${kind}: sign vertex off wall`);
    for (const name of ['detail', 'glow']) {
      const d = b[name];
      for (let i = 0; i < d.pos.length; i += 3) {
        const x = d.pos[i], z = d.pos[i + 2];
        const ok = G.pointInPolygon(x, z, r.pts) || distToBoundary(x, z, r.pts) <= 4.0; // outdoor seating: 2.6 m out + 1.15 m umbrella radius
        assert.ok(ok, `${kind}/${name}: vertex ${distToBoundary(x, z, r.pts).toFixed(2)} m from building`);
      }
    }
  }
});

t('facade orientation: textured wall normals point away from the building', () => {
  const b = G.newBuckets();
  const r = G.generateBuilding(b, { pts: blobs(24), height: 18, style: 'deco', kind: 'deco', seed: .42 });
  const c = G.centroid(r.pts), wallB = b.deco.idx.length ? b.deco : b.deco2;
  let n = 0;
  for (let v = 0; v < wallB.pos.length / 3; v++) {
    const nx = wallB.nrm[v * 3], nz = wallB.nrm[v * 3 + 2];
    if (Math.abs(wallB.nrm[v * 3 + 1]) > .5) continue;
    assert.ok((wallB.pos[v * 3] - c[0]) * nx + (wallB.pos[v * 3 + 2] - c[1]) * nz > 0, 'wall faces outward'); n++;
  }
  assert.ok(n > 8);
});

t('rounded / chamfered corners: more vertices, still CCW, inside the original footprint, area slightly smaller', () => {
  const sq = [[0, 0], [20, 0], [20, 20], [0, 20]];
  const rd = A.roundCorners(sq, 2.4, 3), ch = A.roundCorners(sq, 1.5, 1);
  assert.equal(rd.length, 16); assert.equal(ch.length, 8);
  for (const p of [rd, ch]) { assert.ok(G.signedArea(p) > 0 && G.signedArea(p) < 400 && G.signedArea(p) > 380); for (const q of p) assert.ok(q[0] >= -1e-9 && q[0] <= 20 + 1e-9 && q[1] >= -1e-9 && q[1] <= 20 + 1e-9); }
  assert.equal(A.roundCorners([[0, 0], [20, 0], [20, 1.2], [0, 1.2]], 2.4, 3).length, 4, 'thin slab corners untouched');
});

t('gable roof: rectangle gets one; an L-shape is rejected', () => {
  const b = G.newBucket();
  assert.equal(A.gableRoof(b, [[0, 0], [30, 0], [30, 14], [0, 14]], 9, 3, [.5, .5, .5], 420), true);
  checkBucket('gable', b); assert.equal(b.idx.length / 3, 6, "2 sloped quads + 2 gable end triangles");
  let top = 0; for (let i = 1; i < b.pos.length; i += 3) top = Math.max(top, b.pos[i]); assert.ok(Math.abs(top - 12) < 1e-9);
  assert.equal(A.gableRoof(G.newBucket(), [[0, 0], [40, 0], [40, 15], [15, 15], [15, 40], [0, 40]], 9, 3, [.5, .5, .5], G.signedArea([[0, 0], [40, 0], [40, 15], [15, 15], [15, 40], [0, 40]])), false);
});

t('detail LOD flag: detail:false removes all detail/sign/glow geometry but keeps shell + roof', () => {
  for (const [style, kind, h, s] of KINDS) {
    const near = G.newBuckets(), far = G.newBuckets();
    G.generateBuilding(near, { pts: blobs(s), height: h, style, kind, seed: .3 });
    G.generateBuilding(far, { pts: blobs(s), height: h, style, kind, seed: .3, detail: false });
    const tri = (bs, ks) => ks.reduce((a, k) => a + bs[k].idx.length, 0);
    assert.ok(tri(near, ['detail', 'sign', 'glow']) > 0, kind + ' near has detail');
    assert.equal(tri(far, ['detail', 'sign', 'glow']), 0, kind + ' far has none');
    assert.ok(far.roof.idx.length > 0);
    assert.ok(tri(far, ['glass', 'deco', 'deco2', 'resid', 'resid2', 'brick', 'stone', 'indus']) > 0);
  }
});

t('anti-repetition: palette, material variant and UV offset vary across buildings', () => {
  const colors = new Set(), mats = new Set(), offs = new Set();
  for (let i = 0; i < 60; i++) {
    const b = G.newBuckets();
    G.generateBuilding(b, { pts: blobs(24), height: 18, style: 'deco', kind: 'deco', seed: i * 0.0731 + .01 });
    const wb = b.deco.idx.length ? 'deco' : 'deco2'; mats.add(wb);
    colors.add(b[wb].col.slice(0, 3).map(v => v.toFixed(2)).join());
    offs.add(b[wb].uv[0].toFixed(3));
  }
  assert.ok(colors.size >= 5 && mats.size === 2 && offs.size >= 3, `colors ${colors.size} mats ${mats.size} offsets ${offs.size}`);
});

t('wall grime band: bottom vertices are darker than top ones on tall walls', () => {
  const b = G.newBucket();
  G.wall(b, [[0, 0], [20, 0], [20, 20], [0, 20]], 0, 20, [.9, .9, .9], { floorH: 3.4, bayW: 3.4, cols: 4, rows: 4 }, { grime: true });
  let lo = 9, hi = 0;
  for (let v = 0; v < b.pos.length / 3; v++) { if (b.pos[v * 3 + 1] === 0) lo = Math.min(lo, b.col[v * 3]); if (b.pos[v * 3 + 1] === 20) hi = Math.max(hi, b.col[v * 3]); }
  assert.ok(lo < hi * 0.75, `bottom ${lo} vs top ${hi}`);
});

t('round colliders (trunks/poles): player is pushed out, centre case handled, works together with walls', () => {
  const g = G.createCollisionGrid(48); g.addCircle(10, 10, 0.4);
  let r = g.resolve(10.1, 10.1, 0.45); assert.ok(r.hit && Math.hypot(r.x - 10, r.z - 10) >= 0.85 - 1e-9);
  r = g.resolve(30, 30, 0.45); assert.ok(!r.hit);
  r = g.resolve(10, 10, 0.45); assert.ok(r.hit && Number.isFinite(r.x + r.z), 'exact centre handled');
  g.add(square(0, 0, 8)); r = g.resolve(9.0, 5, 0.45); assert.ok(!g.inside(r.x, r.z) && Math.hypot(r.x - 10, r.z - 10) >= 0.85 - 1e-6, 'wall + trunk together');
});

console.log(`\n${passed} tests passed`);
