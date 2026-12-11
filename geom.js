/* GTA Remastered — geometry primitives (pure JS, no Three.js dependency).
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

export const scalePts = (pts, c, s) => pts.map(p => [c[0] + (p[0] - c[0]) * s, c[1] + (p[1] - c[1]) * s]);

/* ---------- geometry buckets ---------- */

export const newBucket = () => ({ pos: [], nrm: [], uv: [], col: [], idx: [] });

/* Emit a planar 3- or 4-vertex face; winding is corrected to match the declared normal n. */
export function face(b, v, n, uv, c) {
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

/* Textured facade wall. One texture tile = cols bays x rows floors, so windows never get cut mid-cell.
   opt.plain  : bucket receiving untextured short edges (rounded/chamfered corner pieces)
   opt.uOff/vOff : integer tile offsets so neighbouring buildings do not repeat the same cells
   opt.grime  : darken the lowest 3 m (dirt/splash band) with a vertex-colour gradient */
export function wall(b, pts, y0, y1, color, tex, opt = {}) {
  const dark = c => c.map(v => v * 0.68);
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], c = pts[(i + 1) % pts.length];
    const [nx, , nz, len] = edgeNormal(a, c);
    if (len < 0.3) continue;
    const target = tex && len < tex.bayW * 0.7 && opt.plain ? opt.plain : b;
    const useTex = tex && target === b;
    let u0 = 0, v0 = 0, u1 = 0, v1 = 0;
    if (useTex) {
      const bays = Math.max(1, Math.round(len / tex.bayW));
      const floors = Math.max(1, Math.round((y1 - y0) / tex.floorH));
      u0 = (opt.uOff || 0) / tex.cols; v0 = (opt.vOff || 0) / tex.rows;
      u1 = u0 + bays / tex.cols; v1 = v0 + floors / tex.rows;
    }
    const band = opt.grime && y1 - y0 > 5 ? Math.min(3, (y1 - y0) / 2) : 0;
    const emit = (ya, yb, ca, cb, va, vb) => {
      const uv = useTex ? [[u1, va], [u0, va], [u0, vb], [u1, vb]] : null;
      const P = (p, y) => [p[0], y, p[1]];
      // vertex colours: bottom pair ca, top pair cb
      const base = target.pos.length / 3;
      face(target, [P(a, ya), P(c, ya), P(c, yb), P(a, yb)], [nx, 0, nz], uv, ca);
      for (let k = 2; k < 4; k++) { target.col[(base + k) * 3] = cb[0]; target.col[(base + k) * 3 + 1] = cb[1]; target.col[(base + k) * 3 + 2] = cb[2]; }
    };
    if (band) {
      const f = band / (y1 - y0), vm = v0 + (v1 - v0) * f;
      emit(y0, y0 + band, dark(color), color, v0, vm);
      emit(y0 + band, y1, color, color, vm, v1);
    } else emit(y0, y1, color, color, v0, v1);
  }
}

export function flatRoof(b, pts, y, color) {
  const t = triangulate(pts);
  for (let i = 0; i < t.length; i += 3) {
    const A = pts[t[i]], B = pts[t[i + 1]], C = pts[t[i + 2]];
    face(b, [[A[0], y, A[1]], [B[0], y, B[1]], [C[0], y, C[1]]], [0, 1, 0], null, color);
  }
}

export function parapet(b, pts, y, h, t, color) {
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

export function hipRoof(b, pts, y, rise, color) {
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

