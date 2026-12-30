import assert from 'node:assert/strict';
import { createLandMask } from '../land-mask.js';
import { buildNetwork, planBridges, findNodes, buildJunctions, buildBridge, createGroundIndex, cleanPolyline, MAX_GRADE } from '../road-network.js';
import { newBucket } from '../city-gen.js';

let passed = 0; const t = (n, f) => { f(); passed++; console.log('ok  -', n); };
const W = { minor: 5, street: 7, main: 10, highway: 15 };
const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function checkBucket(name, b) {
  const vc = b.pos.length / 3; assert.equal(b.nrm.length, vc * 3);
  for (const v of b.pos) assert.ok(Number.isFinite(v), name + ' NaN');
  for (let i = 0; i < b.idx.length; i += 3) {
    const [a, c, d] = [b.idx[i], b.idx[i + 1], b.idx[i + 2]]; assert.ok(a < vc && c < vc && d < vc);
    const P = k => [b.pos[k * 3], b.pos[k * 3 + 1], b.pos[k * 3 + 2]], p0 = P(a), p1 = P(c), p2 = P(d);
    const u = p1.map((v, k) => v - p0[k]), w = p2.map((v, k) => v - p0[k]), n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]];
    if (Math.hypot(...n) < 1e-9) continue; const dn = [b.nrm[a * 3], b.nrm[a * 3 + 1], b.nrm[a * 3 + 2]];
    assert.ok(n[0] * dn[0] + n[1] * dn[1] + n[2] * dn[2] > 0, `${name}: triangle wound against its normal`);
  }
}

t('land mask: island, lake hole (even-odd) and outside; strict water ignores a 1-cell coastline error', () => {
  const m = createLandMask([rect(0, 0, 600, 600), rect(200, 200, 300, 300)], 6);
  assert.ok(m.isLand(50, 50) && !m.isLand(250, 250), 'hole is water'); assert.ok(m.isWaterStrict(250, 250) && !m.isWaterStrict(50, 50));
  assert.ok(!m.isWaterStrict(-5, 300), 'a cell next to land is not strict water'); assert.ok(!m.isWaterStrict(5000, 5000), 'unmapped area is never water');
  assert.ok(Math.abs(m.landFraction - (600 * 600 - 100 * 100) / (640 * 640)) < 0.02, 'land fraction ' + m.landFraction);
});
t('land mask handles a concave coastline (U-shaped bay) correctly', () => {
  const m = createLandMask([[[0, 0], [300, 0], [300, 300], [200, 300], [200, 100], [100, 100], [100, 300], [0, 300]]], 4);
  assert.ok(m.isLand(50, 200) && m.isLand(250, 200) && !m.isLand(150, 200) && m.isLand(150, 50));
});
t('endpoints that stop short of each other are snapped into one shared node', () => {
  const { roads, stats } = buildNetwork([{ kind: 'street', pts: [[0, 0], [100, 0]] }, { kind: 'street', pts: [[103, 2], [200, 0]] }, { kind: 'street', pts: [[101, 4], [101, 100]] }]);
  const ends = [roads[0].pts[1], roads[1].pts[0], roads[2].pts[0]]; assert.ok(dist(ends[0], ends[1]) < 1e-9 && dist(ends[1], ends[2]) < 1e-9, 'identical coordinates'); assert.equal(stats.snappedEnds, 3, 'all three endpoints had to move');
  assert.equal(findNodes(roads, W).filter(n => n.degree === 3).length, 1);
});
t('T-junction: a side road that ends 3 m short of a main road is extended and the main road is split there', () => {
  const { roads, stats } = buildNetwork([{ kind: 'main', pts: [[0, 0], [200, 0]] }, { kind: 'street', pts: [[100, 60], [100, 3]] }]);
  assert.equal(stats.tJoins, 1); assert.equal(roads[0].pts.length, 3); assert.deepEqual(roads[1].pts[1], [100, 0]); assert.deepEqual(roads[0].pts[1], [100, 0]);
  const n = findNodes(roads, W); assert.equal(n.length, 1); assert.equal(n[0].degree, 3);
});
t('a snapped cluster that lands on another road is joined to it (street + minor meeting a main road)', () => {
  const { roads } = buildNetwork([{ kind: 'main', pts: [[0, 0], [200, 0]] }, { kind: 'street', pts: [[100, 60], [100, 3]] }, { kind: 'minor', pts: [[100, -80], [100, -3]] }]);
  const n = findNodes(roads, W); assert.equal(n.length, 1); assert.equal(n[0].degree, 4); assert.equal(roads[0].pts.length, 3);
});
t('a dangling end far from everything stays a true dead end (not joined)', () => {
  const { roads, stats } = buildNetwork([{ kind: 'main', pts: [[0, 0], [200, 0]] }, { kind: 'street', pts: [[100, 60], [100, 20]] }]);
  assert.equal(stats.tJoins, 0); assert.deepEqual(roads[1].pts[1], [100, 20]);
});
t('two roads that cross get a shared vertex (degree-4 node); parallel roads do not', () => {
  const { roads, stats } = buildNetwork([{ kind: 'main', pts: [[0, 0], [200, 200]] }, { kind: 'main', pts: [[0, 200], [200, 0]] }, { kind: 'street', pts: [[0, 50], [200, 250]] }]);
  assert.equal(stats.crossings, 2, 'road0 x road1 and road1 x street; road0 and the street are parallel');
  const four = findNodes(roads, W).filter(x => x.degree === 4); assert.equal(four.length, 2);
  assert.ok(four.some(f => dist([f.x, f.z], [100, 100]) < 1e-6) && four.some(f => dist([f.x, f.z], [75, 125]) < 1e-6));
});
t('repair is idempotent: running it again on its own output changes nothing', () => {
  const input = [{ kind: 'main', pts: [[0, 0], [200, 0]] }, { kind: 'street', pts: [[100, 60], [100, 3]] }, { kind: 'street', pts: [[0, 60], [200, 61]] }, { kind: 'minor', pts: [[50, -50], [52, 80]] }];
  const a = buildNetwork(input), b = buildNetwork(a.roads.map(r => ({ kind: r.kind, pts: r.pts })));
  assert.equal(JSON.stringify(a.roads.map(r => r.pts)), JSON.stringify(b.roads.map(r => r.pts))); assert.equal(b.stats.tJoins + b.stats.crossings + b.stats.snappedEnds, 0);
});
t('scattered grid: after repair every intersection of a damaged street grid is a real junction node', () => {
  let seed = 3; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647, J = () => (R() - 0.5) * 7, input = [];
  for (let i = 0; i <= 5; i++) { input.push({ kind: 'street', pts: [[i * 80 + J(), -10 + J()], [i * 80 + J(), 410 + J()]] }); input.push({ kind: 'street', pts: [[-10 + J(), i * 80 + J()], [410 + J(), i * 80 + J()]] }); }
  const before = buildNetwork(input, { snap: 0.001, tjoin: 0.001, crossings: false }), after = buildNetwork(input), nodes = findNodes(after.roads, W);
  assert.equal(findNodes(before.roads, W).length, 0, 'raw data has no junctions at all'); assert.equal(nodes.length, 36, 'every one of the 6x6 intersections became a junction node'); assert.ok(nodes.every(n => n.degree >= 3));
  assert.equal(after.stats.crossings + after.stats.tJoins, 36, 'each was made by a crossing split or a T-join');
});
t('cleanPolyline removes duplicate points and degenerate roads are dropped', () => {
  assert.equal(cleanPolyline([[0, 0], [0.1, 0], [5, 0], [5.2, 0.1], [10, 0]]).length, 3);
  assert.equal(buildNetwork([{ kind: 'street', pts: [[0, 0], [1, 0]] }]).roads.length, 0);
});

const island = createLandMask([rect(-1000, -1000, 400, 1000), rect(700, -1000, 2000, 1000)], 6);    // 300 m channel between x=400 and x=700
const causeway = () => ({ kind: 'main', pts: [[0, 0], [1200, 0]] });
t('a road across a 300 m channel becomes a bridge: raised deck over water, ramps on land, flat elsewhere', () => {
  const r = planBridges(buildNetwork([causeway()]).roads[0], island);
  assert.equal(r.spans.length, 1); const sp = r.spans[0]; assert.ok(sp.a > 390 && sp.a < 420 && sp.b > 680 && sp.b < 710, JSON.stringify(sp)); assert.ok(sp.H >= 3.5 && sp.H <= 10);
  const y = x => r.ys[r.pts.findIndex(p => p[0] >= x)]; assert.equal(y(10), 0); assert.ok(Math.abs(y(550) - sp.H) < 1e-3); assert.ok(y(380) > 0 && y(380) < sp.H, 'ramp'); assert.equal(y(1100), 0);
  assert.ok(r.over[r.pts.findIndex(p => p[0] >= 550)] && !r.over[r.pts.findIndex(p => p[0] >= 100)]);
});
t('bridge grade stays within the limit; deck height is continuous and monotone on the ramp', () => {
  const r = planBridges(buildNetwork([causeway()]).roads[0], island); let worst = 0;
  for (let i = 1; i < r.pts.length; i++) { const d = dist(r.pts[i - 1], r.pts[i]); worst = Math.max(worst, Math.abs(r.ys[i] - r.ys[i - 1]) / d); assert.ok(d <= 4.01 || (r.ys[i] === 0 && r.ys[i - 1] === 0), 'ramp vertices are dense'); }
  assert.ok(worst <= MAX_GRADE * 1.6, `max grade ${worst.toFixed(3)}`); console.log(`      max grade ${(worst * 100).toFixed(1)} % (smoothstep ramp), deck ${r.spans[0].H.toFixed(1)} m over ${r.spans[0].len.toFixed(0)} m of water`);
  const peak = r.ys.indexOf(Math.max(...r.ys)); for (let i = 1; i <= peak; i++) assert.ok(r.ys[i] >= r.ys[i - 1] - 1e-6, 'monotone up');
});
t('junction vertices are preserved exactly when a bridge road is subdivided (nodes stay connected)', () => {
  const net = buildNetwork([causeway(), { kind: 'street', pts: [[100, 80], [100, 3]] }, { kind: 'street', pts: [[1100, -80], [1100, -3]] }]);
  net.roads.forEach(r => planBridges(r, island)); const nodes = findNodes(net.roads, W);
  assert.equal(nodes.filter(n => n.degree === 3).length, 2); for (const n of nodes) assert.ok(n.y < 0.01, 'junctions on land are at ground level');
});
t('a short canal crossing is bridged low; a tiny puddle is ignored; short approaches never make a wall', () => {
  const canal = createLandMask([rect(-500, -500, 100, 500), rect(130, -500, 800, 500)], 6);
  const r = planBridges(buildNetwork([{ kind: 'street', pts: [[0, 0], [300, 0]] }]).roads[0], canal); assert.equal(r.spans.length, 1); assert.ok(r.spans[0].H >= 3.5 && r.spans[0].H < 5);
  const puddle = createLandMask([rect(-500, -500, 100, 500), rect(106, -500, 800, 500)], 3);
  assert.equal(planBridges(buildNetwork([{ kind: 'street', pts: [[0, 0], [300, 0]] }]).roads[0], puddle).spans.length, 0);
  const stub = planBridges(buildNetwork([{ kind: 'street', pts: [[95, 0], [300, 0]] }]).roads[0], canal); for (let i = 1; i < stub.pts.length; i++) assert.ok(Math.abs(stub.ys[i] - stub.ys[i - 1]) / dist(stub.pts[i], stub.pts[i - 1]) < 0.3);
});
t('a causeway at the shore with a 1-cell coastline error is NOT mistaken for a bridge', () => {
  const m = createLandMask([rect(0, -500, 1000, 500)], 6); assert.equal(planBridges(buildNetwork([{ kind: 'main', pts: [[-20, 0], [500, 0]] }]).roads[0], m).spans.length, 0);
});
t('junction asphalt, crosswalks and stop lines are valid up-facing geometry, only on street/main arms of 3+-way junctions', () => {
  const net = buildNetwork([{ kind: 'main', pts: [[0, 0], [200, 0]] }, { kind: 'street', pts: [[100, 60], [100, 3]] }, { kind: 'minor', pts: [[100, -80], [100, -3]] }]);
  const nodes = findNodes(net.roads, W), patch = newBucket(), marks = newBucket(), s = buildJunctions(nodes, patch, marks, 0.12);
  checkBucket('patch', patch); checkBucket('marks', marks); assert.ok(patch.idx.length >= 24 * 3 && s.crosswalks >= 2 && s.stopLines >= 2);
  for (let i = 1; i < patch.nrm.length; i += 3) assert.equal(patch.nrm[i], 1);
  const minorOnly = buildJunctions(findNodes(buildNetwork([{ kind: 'minor', pts: [[0, 0], [100, 0]] }, { kind: 'minor', pts: [[50, 50], [50, 3]] }]).roads, W), newBucket(), newBucket(), 0.12); assert.equal(minorOnly.crosswalks, 0);
});
t('end-to-end join of two roads at an angle gets a patch (no wedge gap) but no crosswalk', () => {
  const net = buildNetwork([{ kind: 'street', pts: [[0, 0], [100, 0]] }, { kind: 'street', pts: [[100, 0], [160, 60]] }]); const nodes = findNodes(net.roads, W);
  assert.equal(nodes.length, 1); assert.equal(nodes[0].degree, 2); assert.equal(buildJunctions(nodes, newBucket(), newBucket(), 0.1).crosswalks, 0);
});
t('bridge structure: underside, fascia, ramp fill, parapets and piers are valid; piers only over water', () => {
  const r = planBridges(buildNetwork([causeway()]).roads[0], island), b = newBucket(), info = buildBridge(r, 10, 0.12, b);
  checkBucket('bridge', b); assert.equal(info.decks, 1); assert.ok(info.piers >= 8 && info.piers <= 14, 'piers ' + info.piers); assert.ok(b.idx.length / 3 > 400);
  let maxY = 0, minY = 1e9; for (let i = 1; i < b.pos.length; i += 3) { maxY = Math.max(maxY, b.pos[i]); minY = Math.min(minY, b.pos[i]); } assert.ok(maxY > r.spans[0].H + 1 && minY < -2, `y range ${minY}..${maxY}`);
  const flat = planBridges(buildNetwork([{ kind: 'main', pts: [[0, 0], [300, 0]] }]).roads[0], island); assert.deepEqual(buildBridge(flat, 10, 0.12, newBucket()), { decks: 0, piers: 0 });
});
t('ground index: deck height under a point; under a bridge stays on the ground; the ramp is climbed smoothly', () => {
  const r = planBridges(buildNetwork([causeway()]).roads[0], island), G = createGroundIndex([r], W, 0.12), H = r.spans[0].H + 0.12;
  assert.ok(Math.abs(G.at(550, 0, H) - H) < 0.01, 'on the deck'); assert.equal(G.at(550, 0, 0), 0, 'standing below the deck at refY 0 stays at 0');
  assert.equal(G.at(100, 0, 0), 0); assert.equal(G.at(550, 12, H), 0, 'beside the bridge is not deck'); assert.ok(G.raised(550, 0, 0.6) && !G.raised(100, 0, 0.6));
  let y = 0, maxStep = 0; for (let x = 200; x <= 560; x += 0.5) { const ny = G.at(x, 0, y); maxStep = Math.max(maxStep, Math.abs(ny - y)); y = ny; } assert.ok(maxStep < 0.06, 'max step per 0.5 m ' + maxStep.toFixed(3));
  assert.ok(y > H - 0.05, 'reaches the deck');
});
t('ground index stores only raised segments and is empty for a flat network', () => {
  assert.equal(createGroundIndex(buildNetwork([causeway()]).roads.map(r => planBridges(r, createLandMask([rect(-1000, -1000, 5000, 1000)], 6))), W).segments, 0);
});
t('performance: repair + bridges + nodes on 6,000 roads in < 3 s', () => {
  let seed = 9; const R = () => (seed = (seed * 16807) % 2147483647) / 2147483647, input = [];
  for (let i = 0; i < 6000; i++) { const x = R() * 1700, z = R() * 2400, a = R() * 6.28, n = 4 + Math.floor(R() * 8); input.push({ kind: ['minor', 'street', 'main'][i % 3], pts: Array.from({ length: n }, (_, k) => [x + Math.cos(a) * k * 15 + R() * 3, z + Math.sin(a) * k * 15 + R() * 3]) }); }
  const mask = createLandMask([rect(-100, -100, 1800, 2500)], 6), t0 = performance.now(), net = buildNetwork(input); net.roads.forEach(r => planBridges(r, mask)); const nodes = findNodes(net.roads, W), ms = performance.now() - t0;
  console.log(`      ${net.roads.length} roads, ${nodes.length} junction nodes in ${ms.toFixed(0)} ms`); assert.ok(ms < 3000, ms + ' ms');
});
console.log(`\n${passed} tests passed`);
