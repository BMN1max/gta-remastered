/* BMN DRIVE — road network repair, bridges, junctions and ground height (pure JS, unit-tested).

   The source map gives every road as an independent polyline. Drawn as-is they overlap, stop short of each other,
   cross without a junction and run straight over water. This module turns them into a connected network:
     1. buildNetwork   snap nearby endpoints, join dangling ends / snapped clusters to the road they nearly touch
                       (T-junctions), and add a shared node where two roads cross;
     2. planBridges    find stretches over water (land mask), raise them as bridges with smooth ramps;
     3. findNodes      locate junctions after all vertices are final;
     4. build*         intersection asphalt, crosswalks, stop lines, bridge decks, parapets and piers;
     5. createGroundIndex  height of the road deck under a point, so people and cars can climb onto bridges. */
import { face, addBox } from './geom.js';
import { buildRibbon, newBucket } from './city-gen.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const pathLength = pts => { let s = 0; for (let i = 1; i < pts.length; i++) s += dist(pts[i - 1], pts[i]); return s; };

export function cleanPolyline(pts, minDist = 0.6) {
  const out = [];
  for (const p of pts) { const l = out[out.length - 1]; if (!l || dist(p, l) >= minDist) out.push([p[0], p[1]]); }
  if (out.length >= 2 && dist(out[0], out[out.length - 1]) < minDist && pts.length > 2) out[out.length - 1] = [pts[pts.length - 1][0], pts[pts.length - 1][1]];
  return out;
}

/* ---------- spatial grid of segments ---------- */
function segmentGrid(roads, cell = 24) {
  const g = new Map(), key = (i, j) => i * 73856093 ^ j * 19349663;
  roads.forEach((r, ri) => { for (let i = 0; i + 1 < r.pts.length; i++) {
    const a = r.pts[i], b = r.pts[i + 1];
    for (let x = Math.floor(Math.min(a[0], b[0]) / cell); x <= Math.floor(Math.max(a[0], b[0]) / cell); x++)
      for (let z = Math.floor(Math.min(a[1], b[1]) / cell); z <= Math.floor(Math.max(a[1], b[1]) / cell); z++) { const k = key(x, z); (g.get(k) || g.set(k, []).get(k)).push([ri, i]); }
  } });
  return { cell, key, cells: g, near(x, z, r) { const out = new Set(); for (let i = Math.floor((x - r) / cell); i <= Math.floor((x + r) / cell); i++) for (let j = Math.floor((z - r) / cell); j <= Math.floor((z + r) / cell); j++) for (const s of g.get(key(i, j)) || []) out.add(s); return [...out]; } };
}
const project = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], l2 = dx * dx + dz * dz || 1e-9, t = clamp(((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2, 0, 1); return { t, x: a[0] + dx * t, z: a[1] + dz * t }; };

function applyInsertions(roads, ins) {
  const by = new Map();
  for (const x of ins) { const k = x.road + ':' + x.seg; (by.get(k) || by.set(k, []).get(k)).push(x); }
  const perRoad = new Map();
  for (const list of by.values()) (perRoad.get(list[0].road) || perRoad.set(list[0].road, []).get(list[0].road)).push(list);
  for (const [ri, groups] of perRoad) {
    groups.sort((p, q) => q[0].seg - p[0].seg);                                   // highest segment first keeps indices valid
    for (const g of groups) { g.sort((p, q) => q.t - p.t); for (const x of g) roads[ri].pts.splice(x.seg + 1, 0, [x.x, x.z]); }
  }
}

/* input: [{kind, pts:[[x,z]]}] -> { roads:[{id,kind,pts}], stats } */
export function buildNetwork(input, { snap = 6, tjoin = 5, crossings = true } = {}) {
  const roads = [];
  for (const r of input) { const pts = cleanPolyline(r.pts); if (pts.length >= 2 && pathLength(pts) >= 3) roads.push({ id: roads.length, kind: r.kind, pts }); }
  const stats = { roads: roads.length, snappedEnds: 0, tJoins: 0, crossings: 0 };

  // 1. cluster endpoints that are within `snap` metres of each other and move them to the cluster centre
  const eps = []; roads.forEach(r => { eps.push({ r, end: 0 }, { r, end: 1 }); });
  const P = e => e.end ? e.r.pts[e.r.pts.length - 1] : e.r.pts[0];
  const parent = eps.map((_, i) => i), find = i => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
  const grid = new Map(), gk = (i, j) => i * 73856093 ^ j * 19349663;
  eps.forEach((e, i) => { const p = P(e), k = gk(Math.floor(p[0] / snap), Math.floor(p[1] / snap)); (grid.get(k) || grid.set(k, []).get(k)).push(i); });
  eps.forEach((e, i) => { const p = P(e); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) for (const j of grid.get(gk(Math.floor(p[0] / snap) + a, Math.floor(p[1] / snap) + b)) || []) {
    if (j <= i) continue; const f = eps[j]; if (f.r === e.r && pathLength(e.r.pts) < snap * 3) continue; if (dist(p, P(f)) <= snap) parent[find(j)] = find(i); } });
  const clusters = new Map(); eps.forEach((_, i) => (clusters.get(find(i)) || clusters.set(find(i), []).get(find(i))).push(i));
  const groups = [];                                         // every endpoint cluster, including lone endpoints
  for (const ids of clusters.values()) {
    groups.push(ids);
    if (ids.length < 2) continue;
    const cx = ids.reduce((s, i) => s + P(eps[i])[0], 0) / ids.length, cz = ids.reduce((s, i) => s + P(eps[i])[1], 0) / ids.length;
    for (const i of ids) { const e = eps[i], idx = e.end ? e.r.pts.length - 1 : 0, old = e.r.pts[idx]; if (Math.hypot(old[0] - cx, old[1] - cz) > 1e-9) stats.snappedEnds++; e.r.pts[idx] = [cx, cz]; }
  }

  // 2. clusters / dangling endpoints within `tjoin` of ANOTHER road's body: split that road there and join them all to it
  const sg = segmentGrid(roads), ins = [];
  for (const ids of groups) {
    const members = ids.map(i => eps[i]), idxOf = e => (e.end ? e.r.pts.length - 1 : 0), p = P(members[0]); let best = null;
    for (const [ri, si] of sg.near(p[0], p[1], tjoin)) {
      const r2 = roads[ri]; if (members.some(m => m.r === r2 && Math.abs(si - idxOf(m)) < 3)) continue;
      const a = r2.pts[si], b = r2.pts[si + 1], q = project(p, a, b), d = Math.hypot(q.x - p[0], q.z - p[1]);
      if (d <= tjoin && (!best || d < best.d)) best = { d, ri, si, q, a, b };
    }
    if (!best) continue;
    let pos, vertex = null;
    if (dist([best.q.x, best.q.z], best.a) < 1.5) vertex = best.a; else if (dist([best.q.x, best.q.z], best.b) < 1.5) vertex = best.b;
    if (vertex) pos = [vertex[0], vertex[1]]; else { pos = [best.q.x, best.q.z]; ins.push({ road: best.ri, seg: best.si, t: best.q.t, x: pos[0], z: pos[1] }); }
    const changed = Math.hypot(pos[0] - p[0], pos[1] - p[1]) > 1e-9 || !vertex;
    for (const m of members) m.r.pts[idxOf(m)] = pos;
    if (changed) stats.tJoins++;
  }
  applyInsertions(roads, ins);

  // 3. proper crossings between different roads get a shared vertex (so a junction can be built there)
  if (crossings) {
    const cg = segmentGrid(roads), seen = new Set(), cins = [], nodeNear = (r, p) => r.pts.some(q => dist(p, q) < 2.5);
    for (const list of cg.cells.values()) for (let a = 0; a < list.length; a++) for (let b = a + 1; b < list.length; b++) {
      const [r1, s1] = list[a], [r2, s2] = list[b]; if (r1 === r2) continue;
      const k = r1 < r2 ? `${r1}:${s1}|${r2}:${s2}` : `${r2}:${s2}|${r1}:${s1}`; if (seen.has(k)) continue; seen.add(k);
      const A = roads[r1].pts[s1], B = roads[r1].pts[s1 + 1], C = roads[r2].pts[s2], D = roads[r2].pts[s2 + 1];
      const rx = B[0] - A[0], rz = B[1] - A[1], sx = D[0] - C[0], sz = D[1] - C[1], den = rx * sz - rz * sx; if (Math.abs(den) < 1e-9) continue;
      const t = ((C[0] - A[0]) * sz - (C[1] - A[1]) * sx) / den, u = ((C[0] - A[0]) * rz - (C[1] - A[1]) * rx) / den;
      if (t <= 0.001 || t >= 0.999 || u <= 0.001 || u >= 0.999) continue;
      const x = A[0] + rx * t, z = A[1] + rz * t; if (nodeNear(roads[r1], [x, z]) || nodeNear(roads[r2], [x, z])) continue;
      cins.push({ road: r1, seg: s1, t, x, z }, { road: r2, seg: s2, t: u, x, z }); stats.crossings++;
    }
    applyInsertions(roads, cins);
  }
  return { roads, stats };
}

/* ---------- bridges ---------- */
const smooth = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const MAX_GRADE = 0.07;

/* Adds road.ys (deck height above the road surface per vertex), road.over (vertex is over water), road.spans. */
export function planBridges(road, mask, { sample = 3, minSpan = 12, mergeGap = 20, ramp = 0.055 } = {}) {
  const pts = road.pts, S = [0]; for (let i = 1; i < pts.length; i++) S.push(S[i - 1] + dist(pts[i - 1], pts[i]));
  const total = S[S.length - 1], at = s => { let i = 1; while (i < S.length - 1 && S[i] < s) i++; const t = (s - S[i - 1]) / ((S[i] - S[i - 1]) || 1); return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t]; };
  const runs = []; let start = null;
  for (let s = 0; s <= total; s += sample) { const w = mask.isWaterStrict(...at(s)); if (w && start === null) start = s; if (!w && start !== null) { runs.push([start, s - sample]); start = null; } }
  if (start !== null) runs.push([start, total]);
  const spans = [];
  for (const r of runs) { const last = spans[spans.length - 1]; if (last && r[0] - last.b < mergeGap) last.b = r[1]; else spans.push({ a: r[0], b: r[1] }); }
  const keep = [];
  for (const sp of spans) {
    sp.len = sp.b - sp.a; if (sp.len < minSpan) continue;
    const want = clamp(3 + sp.len * 0.03, 3.5, 10), room = Math.min(sp.a, total - sp.b);
    const H = Math.min(want, Math.max(0, room) * 0.10);                  // short approach => lower bridge, never a wall
    if (H < 1.5) continue;
    sp.H = H; sp.r0 = Math.min(sp.a, H / ramp); sp.r1 = Math.min(total - sp.b, H / ramp); keep.push(sp);
  }
  const height = s => { let y = 0; for (const sp of keep) { let h = 0;
    if (s >= sp.a - sp.r0 && s < sp.a) h = sp.H * smooth((s - (sp.a - sp.r0)) / sp.r0); else if (s >= sp.a && s <= sp.b) h = sp.H; else if (s > sp.b && s <= sp.b + sp.r1) h = sp.H * smooth(1 - (s - sp.b) / sp.r1);
    y = Math.max(y, h); } return y; };
  road.spans = keep; road.ys = new Float32Array(pts.length); road.over = new Array(pts.length).fill(false);
  if (!keep.length) return road;
  // subdivide inside bridge zones so the ramp is smooth, keeping every original vertex (junction nodes stay exact)
  const lo = Math.min(...keep.map(s => s.a - s.r0)), hi = Math.max(...keep.map(s => s.b + s.r1)), out = [pts[0]], outS = [0];
  for (let i = 1; i < pts.length; i++) {
    const a = S[i - 1], b = S[i];
    if (b > lo && a < hi) { const n = Math.ceil((b - a) / 4); for (let k = 1; k < n; k++) { const s = a + (b - a) * k / n; out.push(at(s)); outS.push(s); } }
    out.push(pts[i]); outS.push(b);
  }
  road.pts = out; road.ys = Float32Array.from(outS, height); road.over = out.map((p, i) => keep.some(sp => outS[i] >= sp.a && outS[i] <= sp.b));
  road.s = outS;
  return road;
}

/* ---------- junction nodes ---------- */
export function findNodes(roads, widths) {
  const m = new Map(), key = p => Math.round(p[0] * 100) + ',' + Math.round(p[1] * 100);
  roads.forEach(r => r.pts.forEach((p, i) => { const k = key(p); (m.get(k) || m.set(k, []).get(k)).push({ r, i }); }));
  const nodes = [];
  for (const list of m.values()) {
    const arms = [];
    for (const { r, i } of list) for (const j of [i - 1, i + 1]) {
      if (j < 0 || j >= r.pts.length) continue; const p = r.pts[i], q = r.pts[j], l = dist(p, q) || 1;
      arms.push({ road: r, idx: i, kind: r.kind, dx: (q[0] - p[0]) / l, dz: (q[1] - p[1]) / l, half: (widths[r.kind] || 7) / 2 });
    }
    const roadsHere = new Set(list.map(x => x.r.id));
    if (arms.length >= 3 || (arms.length === 2 && roadsHere.size === 2)) {
      const { r, i } = list[0], p = r.pts[i];
      nodes.push({ x: p[0], z: p[1], y: r.ys ? r.ys[i] : 0, arms, degree: arms.length, r: Math.max(...arms.map(a => a.half)) * 1.05 + 0.3 });
    }
  }
  return nodes;
}

/* ---------- junction surfaces, crosswalks, stop lines ---------- */
export function buildJunctions(nodes, patch, marks, y) {
  let crosswalks = 0, stopLines = 0;
  const WHITE = [1, 1, 1];
  for (const n of nodes) {
    const ny = y + n.y, N = 24, ring = Array.from({ length: N }, (_, i) => [n.x + Math.cos(i / N * Math.PI * 2) * n.r, n.z + Math.sin(i / N * Math.PI * 2) * n.r]);
    for (let i = 0; i < N; i++) { const a = ring[i], b = ring[(i + 1) % N];
      face(patch, [[n.x, ny, n.z], [a[0], ny, a[1]], [b[0], ny, b[1]]], [0, 1, 0], [[n.x / 9, n.z / 9], [a[0] / 9, a[1] / 9], [b[0] / 9, b[1] / 9]], WHITE); }
    if (n.degree < 3) continue;
    const seenRoads = new Set();
    for (const a of n.arms) {
      if (a.kind === 'minor' || a.kind === 'highway') continue;
      const key = a.road.id + ':' + Math.round(a.dx * 10) + ',' + Math.round(a.dz * 10); if (seenRoads.has(key)) continue; seenRoads.add(key);
      const px = a.dz, pz = -a.dx;                                                 // lateral unit vector (right-hand side of an approaching vehicle)
      const bar = (d0, d1, l0, l1, col) => { const P = (d, l) => [n.x + a.dx * d + px * l, ny + 0.012, n.z + a.dz * d + pz * l];
        face(marks, [P(d0, l0), P(d1, l0), P(d1, l1), P(d0, l1)], [0, 1, 0], [[0, 0], [1, 0], [1, 1], [0, 1]], col); };
      const d0 = n.r + 0.8;
      for (let l = -a.half + 0.5; l + 0.5 <= a.half - 0.3; l += 1.0) bar(d0, d0 + 2.6, l, l + 0.5, WHITE);   // zebra crossing
      bar(d0 + 3.4, d0 + 3.8, 0.1, a.half - 0.25, WHITE);                                                  // stop line, approach lane only
      crosswalks++; stopLines++;
    }
  }
  return { crosswalks, stopLines };
}

/* ---------- bridge structure ---------- */
export function buildBridge(road, width, baseY, bucket) {
  let decks = 0, piers = 0; const CONCRETE = [0.86, 0.86, 0.84], UNDER = [0.55, 0.55, 0.54];
  const n = road.pts.length; let i = 0;
  while (i < n) {
    if (!(road.ys[i] > 0.05)) { i++; continue; }
    let j = i; while (j + 1 < n && road.ys[j + 1] > 0.05) j++;
    const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, j + 1), pts = road.pts.slice(i0, i1 + 1), ys = Array.from(road.ys.slice(i0, i1 + 1)), over = road.over.slice(i0, i1 + 1);
    const outE = {}, outI = {}; const scratch = newBucket();
    buildRibbon(scratch, pts, width + 1.0, baseY, { ys, out: outE }); buildRibbon(scratch, pts, width + 0.3, baseY, { ys, out: outI });
    buildRibbon(bucket, pts, width + 1.0, baseY - 0.9, { ys, down: true });                     // underside
    const P = outE.P, Y = outE.Y, sideWall = (E, sgn) => { for (let k = 0; k + 1 < P.length; k++) {
      const a = E[k], b = E[k + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, nx = dz / l * sgn, nz = -dx / l * sgn;
      const bot = q => (over[q] ? Y[q] - 0.9 : 0);
      face(bucket, [[a[0], bot(k), a[1]], [b[0], bot(k + 1), b[1]], [b[0], Y[k + 1], b[1]], [a[0], Y[k], a[1]]], [nx, 0, nz], null, CONCRETE);                // fascia / ramp fill
      face(bucket, [[a[0], Y[k], a[1]], [b[0], Y[k + 1], b[1]], [b[0], Y[k + 1] + 1.0, b[1]], [a[0], Y[k] + 1.0, a[1]]], [nx, 0, nz], null, CONCRETE);       // parapet outside
    } };
    sideWall(outE.L, 1); sideWall(outE.R, -1);
    for (const [E, I] of [[outE.L, outI.L], [outE.R, outI.R]]) for (let k = 0; k + 1 < P.length; k++) {
      face(bucket, [[E[k][0], Y[k] + 1.0, E[k][1]], [E[k + 1][0], Y[k + 1] + 1.0, E[k + 1][1]], [I[k + 1][0], Y[k + 1] + 1.0, I[k + 1][1]], [I[k][0], Y[k] + 1.0, I[k][1]]], [0, 1, 0], null, CONCRETE);   // parapet top
      const a = I[k], b = I[k + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, side = E === outE.L ? -1 : 1;
      face(bucket, [[a[0], Y[k], a[1]], [b[0], Y[k + 1], b[1]], [b[0], Y[k + 1] + 1.0, b[1]], [a[0], Y[k] + 1.0, a[1]]], [dz / l * side, 0, -dx / l * side], null, CONCRETE);                           // parapet inside
    }
    // piers every ~26 m over water
    let carry = 0;
    for (let k = 0; k + 1 < P.length; k++) {
      const l = dist(P[k], P[k + 1]); carry += l;
      if (over[k] && carry >= 26) { carry = 0; const yaw = Math.atan2(P[k + 1][1] - P[k][1], P[k + 1][0] - P[k][0]);
        addBox(bucket, P[k][0], -2.5, P[k][1], 2.2, Y[k] + baseY - 0.9 + 2.5, width * 0.6, yaw, UNDER); piers++; }
    }
    decks++; i = j + 1;
  }
  return { decks, piers };
}

/* ---------- ground height (bridge decks) ---------- */
export function createGroundIndex(roads, widths, baseY = 0.12) {
  const cell = 16, g = new Map(), key = (i, j) => i * 73856093 ^ j * 19349663;
  for (const r of roads) { if (!r.ys) continue; const hw = (widths[r.kind] || 7) / 2 + 0.4;
    for (let i = 0; i + 1 < r.pts.length; i++) {
      if (Math.max(r.ys[i], r.ys[i + 1]) < 0.02) continue;
      const lift = y => y + baseY * Math.min(1, y / 0.4);               // road-surface offset fades in so the ramp foot has no step
      const a = r.pts[i], b = r.pts[i + 1], seg = { x0: a[0], z0: a[1], x1: b[0], z1: b[1], y0: lift(r.ys[i]), y1: lift(r.ys[i + 1]), hw };
      for (let x = Math.floor((Math.min(a[0], b[0]) - hw) / cell); x <= Math.floor((Math.max(a[0], b[0]) + hw) / cell); x++)
        for (let z = Math.floor((Math.min(a[1], b[1]) - hw) / cell); z <= Math.floor((Math.max(a[1], b[1]) + hw) / cell); z++) { const k = key(x, z); (g.get(k) || g.set(k, []).get(k)).push(seg); }
    } }
  return {
    segments: [...g.values()].reduce((s, l) => s + l.length, 0),
    /* True if any bridge deck / ramp at least minY high lies under (x,z); used to keep street props off bridges. */
    raised(x, z, minY = 0.6) {
      for (const s of g.get(key(Math.floor(x / cell), Math.floor(z / cell))) || []) {
        if (Math.max(s.y0, s.y1) < minY) continue;
        const dx = s.x1 - s.x0, dz = s.z1 - s.z0, l2 = dx * dx + dz * dz || 1e-9, t = clamp(((x - s.x0) * dx + (z - s.z0) * dz) / l2, 0, 1);
        if (Math.hypot(x - (s.x0 + dx * t), z - (s.z0 + dz * t)) <= s.hw + 3) return true;
      }
      return false;
    },
    /* Height of walkable surface at (x,z) for something currently at refY. A deck is only used if it is within a
       step (1.3 m) of refY, so walking UNDER a bridge never teleports you onto it. */
    at(x, z, refY = 0) {
      // Pass 1: segments the point genuinely projects ONTO (continuous height along the road).
      // Pass 2 (outside of a bend, where no segment contains the projection): nearest segment end.
      let best = null, bestD = 1e9, loose = null, looseD = 1e9;
      for (const s of g.get(key(Math.floor(x / cell), Math.floor(z / cell))) || []) {
        const dx = s.x1 - s.x0, dz = s.z1 - s.z0, l2 = dx * dx + dz * dz || 1e-9, raw = ((x - s.x0) * dx + (z - s.z0) * dz) / l2, t = clamp(raw, 0, 1);
        const d = Math.hypot(x - (s.x0 + dx * t), z - (s.z0 + dz * t)); if (d > s.hw) continue;
        const y = s.y0 + (s.y1 - s.y0) * t; if (Math.abs(y - refY) > 1.3) continue;       // only decks within a step of where we are
        if (raw >= -0.001 && raw <= 1.001) { if (d < bestD) { bestD = d; best = y; } } else if (d < looseD) { looseD = d; loose = y; }
      }
      return best !== null ? best : loose !== null ? loose : 0;
    }
  };
}
