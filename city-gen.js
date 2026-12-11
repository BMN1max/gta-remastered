/* GTA Remastered — procedural city geometry (pure JS, no Three.js dependency).
   Everything here outputs plain arrays ("buckets") that leonida-world.js turns into
   BufferGeometry. Keeping it dependency-free means it can be unit-tested in Node
   (see tests/city-gen.test.mjs).

   Coordinates: footprints are [x, z] pairs in world metres. Y is up.
   Footprints are normalised to counter-clockwise order in the (x, z) plane,
   for which the outward edge normal is (dz, -dx). */

export const hash2 = (x, y) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
};

/* ---------- 2D polygon helpers ---------- */

export function signedArea(p) {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const q = p[(i + 1) % p.length];
    a += p[i][0] * q[1] - q[0] * p[i][1];
  }
  return a / 2;
}

export function centroid(p) {
  let x = 0, z = 0;
  for (const q of p) { x += q[0]; z += q[1]; }
  return [x / p.length, z / p.length];
}

export function pointInPolygon(x, z, p) {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const xi = p[i][0], zi = p[i][1], xj = p[j][0], zj = p[j][1];
    if ((zi > z) !== (zj > z) && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}

export function cleanRing(ring, minDist = 0.4) {
  const out = [];
  for (const p of ring) {
    const l = out[out.length - 1];
    if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) >= minDist) out.push([p[0], p[1]]);
  }
  while (out.length > 1 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < minDist) out.pop();
  return out;
}

/* Douglas–Peucker on a closed ring (keeps ear clipping affordable). */
export function simplifyRing(ring, tol) {
  if (ring.length <= 6) return ring;
  const keep = new Array(ring.length).fill(false);
  keep[0] = keep[ring.length - 1] = true;
  const stack = [[0, ring.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    const a = ring[s], b = ring[e];
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1e-9;
    let maxD = 0, idx = -1;
    for (let i = s + 1; i < e; i++) {
      const d = Math.abs((ring[i][0] - a[0]) * dz - (ring[i][1] - a[1]) * dx) / len;
      if (d > maxD) { maxD = d; idx = i; }
    }
    if (maxD > tol && idx > 0) { keep[idx] = true; stack.push([s, idx], [idx, e]); }
  }
  const out = ring.filter((_, i) => keep[i]);
  return out.length >= 3 ? out : ring;
}

/* Ear clipping for a simple CCW polygon. Returns flat [i, j, k, ...]. */
export function triangulate(pts) {
  const n = pts.length;
  if (n < 3) return [];
  const idx = Array.from({ length: n }, (_, i) => i), out = [];
  const cross = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
  const inTri = (p, a, b, c) => cross(a, b, p) >= -1e-9 && cross(b, c, p) >= -1e-9 && cross(c, a, p) >= -1e-9;
  let guard = 0;
  while (idx.length > 3 && guard++ < n * n) {
    let clipped = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i + idx.length - 1) % idx.length], ib = idx[i], ic = idx[(i + 1) % idx.length];
      const a = pts[ia], b = pts[ib], c = pts[ic];
      if (cross(a, b, c) <= 1e-9) continue;
      let ok = true;
      for (const j of idx) {
        if (j === ia || j === ib || j === ic) continue;
        if (inTri(pts[j], a, b, c)) { ok = false; break; }
      }
      if (!ok) continue;
      out.push(ia, ib, ic); idx.splice(i, 1); clipped = true; break;
    }
    if (!clipped) { out.push(idx[idx.length - 1], idx[0], idx[1]); idx.splice(0, 1); }
  }
  if (idx.length === 3) out.push(idx[0], idx[1], idx[2]);
  return out;
}

const scalePts = (pts, c, s) => pts.map(p => [c[0] + (p[0] - c[0]) * s, c[1] + (p[1] - c[1]) * s]);

/* ---------- geometry buckets ---------- */

export const newBucket = () => ({ pos: [], nrm: [], uv: [], col: [], idx: [] });

/* Emit a planar 3- or 4-vertex face; winding is corrected to match the declared normal n. */
function face(b, v, n, uv, c) {
  const base = b.pos.length / 3;
  for (let i = 0; i < v.length; i++) {
    b.pos.push(v[i][0], v[i][1], v[i][2]);
    b.nrm.push(n[0], n[1], n[2]);
    b.uv.push(uv ? uv[i][0] : 0, uv ? uv[i][1] : 0);
    b.col.push(c[0], c[1], c[2]);
  }
  // Winding is corrected per triangle so even twisted quads (sharp road bends) never face the wrong way.
  for (let i = 1; i < v.length - 1; i++) {
    const p0 = v[0], p1 = v[i], p2 = v[i + 1];
    const ux = p1[0] - p0[0], uy = p1[1] - p0[1], uz = p1[2] - p0[2];
    const vx = p2[0] - p0[0], vy = p2[1] - p0[1], vz = p2[2] - p0[2];
    const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
    if (cx * n[0] + cy * n[1] + cz * n[2] >= 0) b.idx.push(base, base + i, base + i + 1);
    else b.idx.push(base, base + i + 1, base + i);
  }
}

const edgeNormal = (a, b) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1e-9;
  return [dz / l, 0, -dx / l, l];
};

/* Textured facade wall. One texture tile = cols bays x rows floors, so windows never get cut mid-cell. */
function wall(b, pts, y0, y1, color, tex) {
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], c = pts[(i + 1) % pts.length];
    const [nx, , nz, len] = edgeNormal(a, c);
    if (len < 0.3) continue;
    let uv = null;
    if (tex) {
      const bays = Math.max(1, Math.round(len / tex.bayW));
      const floors = Math.max(1, Math.round((y1 - y0) / tex.floorH));
      const u1 = bays / tex.cols, v1 = floors / tex.rows;
      // u runs from far end to near end so the texture is not mirrored when seen from outside
      uv = [[u1, 0], [0, 0], [0, v1], [u1, v1]];
    }
    face(b, [[a[0], y0, a[1]], [c[0], y0, c[1]], [c[0], y1, c[1]], [a[0], y1, a[1]]], [nx, 0, nz], uv, color);
  }
}

function flatRoof(b, pts, y, color) {
  const t = triangulate(pts);
  for (let i = 0; i < t.length; i += 3) {
    const A = pts[t[i]], B = pts[t[i + 1]], C = pts[t[i + 2]];
    face(b, [[A[0], y, A[1]], [B[0], y, B[1]], [C[0], y, C[1]]], [0, 1, 0], null, color);
  }
}

function parapet(b, pts, y, h, t, color) {
  const top = color.map(v => Math.min(1, v * 1.15));
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], c = pts[(i + 1) % pts.length];
    const [nx, , nz, len] = edgeNormal(a, c);
    if (len < 0.5) continue;
    const ai = [a[0] - nx * t, a[1] - nz * t], ci = [c[0] - nx * t, c[1] - nz * t];
    face(b, [[a[0], y, a[1]], [c[0], y, c[1]], [c[0], y + h, c[1]], [a[0], y + h, a[1]]], [nx, 0, nz], null, color);
    face(b, [[a[0], y + h, a[1]], [c[0], y + h, c[1]], [ci[0], y + h, ci[1]], [ai[0], y + h, ai[1]]], [0, 1, 0], null, top);
    face(b, [[ai[0], y + h, ai[1]], [ci[0], y + h, ci[1]], [ci[0], y, ci[1]], [ai[0], y, ai[1]]], [-nx, 0, -nz], null, color);
  }
}

function hipRoof(b, pts, y, rise, color) {
  const c = centroid(pts), apex = [c[0], y + rise, c[1]];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], d = pts[(i + 1) % pts.length];
    const [nx, , nz, len] = edgeNormal(a, d);
    if (len < 0.3) continue;
    const e1 = [d[0] - a[0], 0, d[1] - a[1]], e2 = [apex[0] - a[0], rise, apex[1] - a[1]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (n[0] * nx + n[2] * nz < 0) n = n.map(v => -v);
    const nl = Math.hypot(n[0], n[1], n[2]) || 1;
    face(b, [[a[0], y, a[1]], [d[0], y, d[1]], apex], [n[0] / nl, n[1] / nl, n[2] / nl], null, color);
  }
}

/* Simple rotated box (4 sides + top), used for AC units, bulkheads, poles. */
export function addBox(b, cx, y0, cz, sx, sy, sz, yaw, color) {
  const cs = Math.cos(yaw), sn = Math.sin(yaw), hx = sx / 2, hz = sz / 2;
  const loc = [[-hx, -hz], [hx, -hz], [hx, hz], [-hx, hz]];
  const pts = loc.map(([x, z]) => [cx + x * cs - z * sn, cz + x * sn + z * cs]);
  // rotation by yaw preserves CCW order
  wall(b, pts, y0, y0 + sy, color, null);
  flatRoof(b, pts, y0 + sy, color.map(v => Math.min(1, v * 1.12)));
}

/* ---------- building generator ---------- */

const STYLE = {
  glass: { floorH: 3.8, bayW: 3.0, cols: 4, rows: 4 },
  deco: { floorH: 3.4, bayW: 3.4, cols: 4, rows: 4 },
  resid: { floorH: 3.1, bayW: 3.4, cols: 4, rows: 4 },
  indus: { floorH: 5.5, bayW: 6.0, cols: 4, rows: 4 }
};
const SHOP = { floorH: 4.2, bayW: 3.4, cols: 4, rows: 1 };

const WALL_PALETTE = {
  glass: [[.9, .95, 1], [.8, .9, .95], [.95, .95, .95], [.75, .85, .9], [.86, .92, .9]],
  deco: [[.98, .82, .74], [.8, .93, .87], [.98, .88, .92], [.99, .95, .8], [.78, .88, .96], [.97, .97, .95]],
  resid: [[.95, .9, .8], [.88, .8, .7], [.92, .92, .88], [.82, .64, .52], [.78, .85, .8], [.96, .86, .62]],
  indus: [[.72, .74, .74], [.64, .68, .72], [.78, .72, .64], [.58, .63, .58]]
};
const ROOF_TAR = [[.3, .31, .32], [.36, .36, .35], [.27, .29, .3]];
const ROOF_LIGHT = [[.64, .64, .62], [.7, .68, .64]];
const ROOF_TILE = [[.62, .3, .2], [.55, .28, .2], [.5, .36, .3]];

export const BUCKET_NAMES = ['glass', 'deco', 'resid', 'indus', 'shop', 'roof'];
export const newBuckets = () => Object.fromEntries(BUCKET_NAMES.map(n => [n, newBucket()]));

/* fp: { pts:[[x,z]...] (world metres), height, style, seed }
   Returns { pts, area, height } for collision / props, or null if the footprint is unusable. */
export function generateBuilding(buckets, fp) {
  let pts = cleanRing(fp.pts, 0.4);
  if (pts.length > 24) pts = simplifyRing(pts, 0.7);
  if (pts.length > 80) pts = simplifyRing(pts, 1.8);
  if (pts.length < 3) return null;
  let area = signedArea(pts);
  if (area < 0) { pts.reverse(); area = -area; }
  if (area < 14) return null;

  const style = STYLE[fp.style] ? fp.style : 'resid';
  const S = STYLE[style], seed = fp.seed ?? 0.5;
  const r1 = hash2(seed * 91.7, 3.1), r2 = hash2(seed * 17.3, 8.9), r3 = hash2(seed * 53.1, 1.7);
  const pal = WALL_PALETTE[style];
  const color = pal[Math.floor(r1 * pal.length) % pal.length];
  const floors = Math.max(1, Math.round(fp.height / S.floorH));
  const H = floors * S.floorH;
  const c = centroid(pts);
  const facade = buckets[style], shop = buckets.shop, roof = buckets.roof;
  const tex = S;
  const hasShop = H > 6 && (style === 'glass' || style === 'deco' || (style === 'resid' && r2 < 0.35));
  const shopH = hasShop ? SHOP.floorH : 0;
  const roofColor = style === 'indus' ? ROOF_LIGHT[Math.floor(r3 * 2) % 2] : ROOF_TAR[Math.floor(r3 * 3) % 3];
  const white = [1, 1, 1];

  const emitWalls = (p, y0, y1) => {
    if (shopH && y0 === 0) {
      wall(shop, p, 0, shopH, white, SHOP);
      wall(facade, p, shopH, y1, color, tex);
    } else wall(facade, p, y0, y1, color, tex);
  };

  const equipment = (p, y, count, seedOff) => {
    const cc = centroid(p), inner = scalePts(p, cc, 0.75);
    let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
    for (const q of inner) { minX = Math.min(minX, q[0]); maxX = Math.max(maxX, q[0]); minZ = Math.min(minZ, q[1]); maxZ = Math.max(maxZ, q[1]); }
    for (let i = 0, tries = 0; i < count && tries < count * 6; tries++) {
      const x = minX + hash2(seed * 31 + i + tries * 0.37, seedOff) * (maxX - minX);
      const z = minZ + hash2(seed * 47 + i + tries * 0.71, seedOff + 4) * (maxZ - minZ);
      if (!pointInPolygon(x, z, inner)) continue;
      const kind = hash2(x * 0.7, z * 0.7);
      const yaw = hash2(x, z) * Math.PI;
      if (kind < 0.55) addBox(roof, x, y, z, 2.2, 1.0, 1.6, yaw, [.62, .64, .64]);
      else if (kind < 0.85) addBox(roof, x, y, z, 1.4, 1.8, 1.4, yaw, [.5, .52, .55]);
      else addBox(roof, x, y, z, 3.0, 2.6, 3.0, yaw, [.72, .7, .66]);
      i++;
    }
  };

  const tall = style !== 'indus' && H >= 42 && area >= 260 && pointInPolygon(c[0], c[1], pts);
  if (tall) {
    const podiumH = Math.max(shopH + S.floorH, Math.round(Math.min(H * 0.22, S.floorH * 3) / S.floorH) * S.floorH);
    const towerTop = Math.round(H * (style === 'deco' ? 0.84 : 0.92) / S.floorH) * S.floorH;
    const tower = scalePts(pts, c, 0.82), crown = scalePts(pts, c, style === 'deco' ? 0.58 : 0.5);
    emitWalls(pts, 0, podiumH);
    flatRoof(roof, pts, podiumH, roofColor);
    parapet(roof, pts, podiumH, 0.9, 0.25, roofColor);
    equipment(pts, podiumH, 2, 1);
    wall(facade, tower, podiumH, towerTop, color, tex);
    flatRoof(roof, tower, towerTop, roofColor);
    wall(facade, crown, towerTop, H, color, tex);
    flatRoof(roof, crown, H, roofColor);
    parapet(roof, crown, H, 0.8, 0.2, roofColor);
    equipment(crown, H, 2, 7);
    if (H > 80) addBox(roof, c[0], H, c[1], 0.3, 18, 0.3, 0, [.75, .75, .78]);
  } else {
    emitWalls(pts, 0, H);
    const hip = style === 'resid' && area < 260 && H <= 10 && r3 < 0.7;
    if (hip) {
      const rise = Math.min(3.2, Math.sqrt(area) * 0.18);
      hipRoof(roof, pts, H, rise, ROOF_TILE[Math.floor(r1 * 3) % 3]);
    } else {
      flatRoof(roof, pts, H, roofColor);
      parapet(roof, pts, H, 0.8, 0.22, roofColor);
      equipment(pts, H, Math.min(6, 1 + Math.floor(area / 350)), 3);
    }
  }
  return { pts, area, height: H };
}

/* ---------- roads: smooth ribbons with continuous v coordinate ---------- */

/* pts: [[x,z],...] world metres. Returns total length. v is in tiles of vTile metres. */
export function buildRibbon(b, pts, width, y, opts = {}) {
  const half = width / 2, vTile = opts.vTile || 12;
  const P = [];
  for (const p of pts) {
    const l = P[P.length - 1];
    if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) > 0.15) P.push(p);
  }
  if (P.length < 2) return 0;
  const L = [], R = [], V = [];
  let cum = 0;
  for (let i = 0; i < P.length; i++) {
    const p = P[i];
    let tx, tz, m = 1;
    if (i === 0) { tx = P[1][0] - p[0]; tz = P[1][1] - p[1]; }
    else if (i === P.length - 1) { tx = p[0] - P[i - 1][0]; tz = p[1] - P[i - 1][1]; }
    else {
      let ax = p[0] - P[i - 1][0], az = p[1] - P[i - 1][1], bx = P[i + 1][0] - p[0], bz = P[i + 1][1] - p[1];
      const al = Math.hypot(ax, az), bl = Math.hypot(bx, bz);
      ax /= al; az /= al; bx /= bl; bz /= bl;
      tx = ax + bx; tz = az + bz;
      const tl = Math.hypot(tx, tz);
      if (tl < 1e-3) { tx = ax; tz = az; }
      else {
        tx /= tl; tz /= tl;
        m = Math.min(1.6, 1 / Math.max(0.6, Math.abs(tx * ax + tz * az)));
      }
    }
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl; tz /= tl;
    const nx = -tz * half * m, nz = tx * half * m;
    L.push([p[0] + nx, p[1] + nz]); R.push([p[0] - nx, p[1] - nz]);
    if (i > 0) cum += Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]);
    V.push(cum / vTile);
  }
  for (let i = 0; i < P.length - 1; i++) {
    face(b, [[L[i][0], y, L[i][1]], [R[i][0], y, R[i][1]], [R[i + 1][0], y, R[i + 1][1]], [L[i + 1][0], y, L[i + 1][1]]],
      [0, 1, 0], [[0, V[i]], [1, V[i]], [1, V[i + 1]], [0, V[i + 1]]], [1, 1, 1]);
  }
  return cum;
}

/* Calls cb(x, z, dirX, dirZ, index) every `spacing` metres along a polyline. */
export function walkPolyline(pts, spacing, cb, startOffset = 0) {
  let carry = startOffset, n = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], c = pts[i];
    const dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz);
    if (len < 1e-6) continue;
    const ux = dx / len, uz = dz / len;
    let pos = 0;
    while (pos + (spacing - carry) <= len) {
      pos += spacing - carry; carry = 0;
      cb(a[0] + ux * pos, a[1] + uz * pos, ux, uz, n++);
    }
    carry += len - pos;
  }
  return n;
}

/* ---------- instanced props: palm tree and street light ---------- */

export function buildPalmGeometry() {
  const b = newBucket(), H = 9, sides = 6, rings = 5;
  const trunkAt = t => [1.2 * t * t, t * H];
  const ringV = [];
  for (let r = 0; r < rings; r++) {
    const t = r / (rings - 1), [ox, y] = trunkAt(t), rad = 0.3 - 0.15 * t;
    const shade = (r % 2 ? 0.82 : 1);
    ringV.push({ y, ox, rad, c: [.4 * shade, .3 * shade, .21 * shade] });
  }
  for (let r = 0; r < rings - 1; r++) {
    for (let s = 0; s < sides; s++) {
      const a0 = (s / sides) * Math.PI * 2, a1 = ((s + 1) / sides) * Math.PI * 2;
      const A = ringV[r], B = ringV[r + 1];
      const p = (R, a) => [R.ox + Math.cos(a) * R.rad, R.y, Math.sin(a) * R.rad];
      const am = (a0 + a1) / 2;
      face(b, [p(A, a0), p(A, a1), p(B, a1), p(B, a0)], [Math.cos(am), 0, Math.sin(am)], null, A.c);
    }
  }
  const top = trunkAt(1), leaves = 8, steps = 3;
  for (let k = 0; k < leaves; k++) {
    const yaw = (k / leaves) * Math.PI * 2 + (k % 2) * 0.2, dx = Math.cos(yaw), dz = Math.sin(yaw), px = -dz, pz = dx;
    const len = 3.6 + (k % 3) * 0.35;
    const row = [];
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, rr = len * t;
      const y = top[1] + 1.5 * t - 2.8 * t * t, w = s === steps ? 0.04 : 0.8 * Math.sin(Math.PI * Math.min(1, t * 1.15)) ** 0.7 + 0.05;
      const cx = top[0] + dx * rr, cz = dz * rr;
      const g = 0.18 + 0.2 * t;
      row.push({ L: [cx + px * w, y - 0.05, cz + pz * w], C: [cx, y + 0.12, cz], R: [cx - px * w, y - 0.05, cz - pz * w], c: [g * 0.9, 0.3 + 0.22 * t, g * 0.55] });
    }
    for (let s = 0; s < steps; s++) {
      const A = row[s], B = row[s + 1];
      face(b, [A.L, A.C, B.C, B.L], [0, 1, 0], null, A.c);
      face(b, [A.C, A.R, B.R, B.C], [0, 1, 0], null, A.c);
    }
  }
  return b;
}

export function buildStreetLightGeometry() {
  const b = newBucket(), dark = [.22, .23, .25], lamp = [.95, .93, .82];
  addBox(b, 0, 0, 0, 0.16, 8, 0.16, 0, dark);
  addBox(b, 1.1, 7.9, 0, 2.4, 0.12, 0.12, 0, dark);   // arm points along +x
  addBox(b, 2.2, 7.78, 0, 0.9, 0.14, 0.38, 0, lamp);   // lamp head
  return b;
}

/* ---------- collision ---------- */

export function createCollisionGrid(cell = 48) {
  const cells = new Map(), polys = [];
  const key = (i, j) => i * 73856093 ^ j * 19349663;
  const list = (i, j) => { const k = key(i, j); let l = cells.get(k); if (!l) cells.set(k, l = []); return l; };

  function nearestOnBoundary(poly, x, z) {
    let best = 1e18, bx = 0, bz = 0, nx = 0, nz = 0;
    const p = poly.pts;
    for (let i = 0; i < p.length; i++) {
      const a = p[i], c = p[(i + 1) % p.length];
      const dx = c[0] - a[0], dz = c[1] - a[1], l2 = dx * dx + dz * dz || 1e-9;
      const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l2));
      const qx = a[0] + dx * t, qz = a[1] + dz * t, d = (x - qx) ** 2 + (z - qz) ** 2;
      if (d < best) { best = d; bx = qx; bz = qz; const l = Math.sqrt(l2); nx = dz / l; nz = -dx / l; }
    }
    return { d: Math.sqrt(best), x: bx, z: bz, nx, nz };
  }

  function candidates(x, z, r) {
    const ids = new Set();
    for (let i = Math.floor((x - r) / cell); i <= Math.floor((x + r) / cell); i++)
      for (let j = Math.floor((z - r) / cell); j <= Math.floor((z + r) / cell); j++) {
        const l = cells.get(key(i, j));
        if (l) for (const id of l) ids.add(id);
      }
    return ids;
  }

  return {
    add(pts) {
      let minX = 1e18, maxX = -1e18, minZ = 1e18, maxZ = -1e18;
      for (const p of pts) { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]); }
      const id = polys.length;
      polys.push({ pts, minX, maxX, minZ, maxZ });
      for (let i = Math.floor(minX / cell); i <= Math.floor(maxX / cell); i++)
        for (let j = Math.floor(minZ / cell); j <= Math.floor(maxZ / cell); j++) list(i, j).push(id);
      return id;
    },
    get count() { return polys.length; },
    inside(x, z, margin = 0) {
      for (const id of candidates(x, z, margin)) {
        const p = polys[id];
        if (x < p.minX - margin || x > p.maxX + margin || z < p.minZ - margin || z > p.maxZ + margin) continue;
        if (pointInPolygon(x, z, p.pts)) return true;
        if (margin > 0 && nearestOnBoundary(p, x, z).d < margin) return true;
      }
      return false;
    },
    /* Pushes a circle (x, z, r) out of any footprint. Returns {x, z, hit}. */
    resolve(x, z, r) {
      let hit = false;
      for (let pass = 0; pass < 3; pass++) {
        let moved = false;
        for (const id of candidates(x, z, r)) {
          const p = polys[id];
          if (x < p.minX - r || x > p.maxX + r || z < p.minZ - r || z > p.maxZ + r) continue;
          const inside = pointInPolygon(x, z, p.pts);
          const n = nearestOnBoundary(p, x, z);
          if (inside) {
            x = n.x + n.nx * (r + 0.01); z = n.z + n.nz * (r + 0.01); moved = hit = true;
          } else if (n.d < r) {
            const k = n.d > 1e-6 ? (r + 0.01) / n.d : 0;
            if (k) { x = n.x + (x - n.x) * k; z = n.z + (z - n.z) * k; } else { x = n.x + n.nx * (r + 0.01); z = n.z + n.nz * (r + 0.01); }
            moved = hit = true;
          }
        }
        if (!moved) break;
      }
      return { x, z, hit };
    }
  };
}
