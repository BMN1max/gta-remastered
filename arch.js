/* GTA Remastered — architectural detail (pure JS, unit-testable).
   Every element is positioned in an "edge frame": a wall edge a→c with outward normal n.
   s = distance along the edge from a, off = distance out from the wall plane.
   Because details are derived from the wall edge itself they cannot float away from the building. */
import { addBox, face, wall, flatRoof, centroid, pointInPolygon, hash2, triangulate } from './geom.js';

export function frame(a, c) {
  const dx = c[0] - a[0], dz = c[1] - a[1], len = Math.hypot(dx, dz) || 1e-9, ux = dx / len, uz = dz / len;
  return { a, c, len, ux, uz, nx: uz, nz: -ux, yaw: Math.atan2(uz, ux) };
}
export const at = (f, s, off) => [f.a[0] + f.ux * s + f.nx * off, f.a[1] + f.uz * s + f.nz * off];
const P3 = (f, s, y, off) => { const p = at(f, s, off); return [p[0], y, p[1]]; };
const lighten = (c, k = 1.15) => c.map(v => Math.min(1, v * k));
const darken = (c, k = 0.7) => c.map(v => v * k);

/* Box standing on the wall plane: spans [off, off+depth] outward, width w along the edge, centred at s. */
export function eBox(b, f, s, off, y0, w, h, depth, color) {
  const p = at(f, s, off + depth / 2);
  addBox(b, p[0], y0, p[1], w, h, depth, f.yaw, color);
}

/* Horizontal moulding running the full length of every edge (cornice, stringcourse, floor ledge). */
export function ledgeEdge(b, f, y, h, out, color) {
  if (f.len < 0.5) return;
  const top = lighten(color, 1.1), under = darken(color, 0.6);
  const A = P3(f, 0, y, out), C = P3(f, f.len, y, out), a = P3(f, 0, y, 0), c = P3(f, f.len, y, 0);
  const up = v => [v[0], v[1] + h, v[2]];
  face(b, [A, C, up(C), up(A)], [f.nx, 0, f.nz], null, color);
  face(b, [up(a), up(c), up(C), up(A)], [0, 1, 0], null, top);
  face(b, [A, C, c, a], [0, -1, 0], null, under);
}
export function ledge(b, pts, y, h, out, color) {
  for (let i = 0; i < pts.length; i++) ledgeEdge(b, frame(pts[i], pts[(i + 1) % pts.length]), y, h, out, color);
}

/* Vertical pilasters / mullion fins on bay boundaries. */
export function fins(b, pts, y0, y1, bw, out, w, color, minLen = 4) {
  let n = 0;
  for (let i = 0; i < pts.length; i++) {
    const f = frame(pts[i], pts[(i + 1) % pts.length]);
    if (f.len < minLen) continue;
    const bays = Math.max(1, Math.round(f.len / bw));
    for (let k = 0; k < bays; k++) { eBox(b, f, k * f.len / bays, 0, y0, w, y1 - y0, out, color); n++; }
  }
  return n;
}

/* Rounds (segs>1) or chamfers (segs=1) near-right-angle convex corners. Input CCW ring. */
export function roundCorners(pts, r, segs) {
  const n = pts.length, out = [];
  for (let i = 0; i < n; i++) {
    const p = pts[(i + n - 1) % n], v = pts[i], q = pts[(i + 1) % n];
    const l1 = Math.hypot(v[0] - p[0], v[1] - p[1]), l2 = Math.hypot(q[0] - v[0], q[1] - v[1]);
    const d1 = [(v[0] - p[0]) / l1, (v[1] - p[1]) / l1], d2 = [(q[0] - v[0]) / l2, (q[1] - v[1]) / l2];
    const cr = d1[0] * d2[1] - d1[1] * d2[0], dot = d1[0] * d2[0] + d1[1] * d2[1];
    const phi = Math.acos(Math.max(-1, Math.min(1, dot)));
    if (!(cr > 0 && phi > 0.87 && phi < 2.27 && l1 > r * 2.2 && l2 > r * 2.2)) { out.push(v); continue; }
    const t = Math.min(r * Math.tan(phi / 2), 0.45 * Math.min(l1, l2));
    const s = [v[0] - d1[0] * t, v[1] - d1[1] * t], e = [v[0] + d2[0] * t, v[1] + d2[1] * t];
    for (let k = 0; k <= segs; k++) {
      const u = k / segs, w0 = (1 - u) * (1 - u), w1 = 2 * u * (1 - u), w2 = u * u;
      out.push([w0 * s[0] + w1 * v[0] + w2 * e[0], w0 * s[1] + w1 * v[1] + w2 * e[1]]);
    }
  }
  return out;
}

/* Gable roof over a near-rectangular footprint (oriented bounding box). Returns false if unsuitable. */
export function gableRoof(b, pts, y, rise, color, area) {
  let best = 0, f0 = null;
  for (let i = 0; i < pts.length; i++) { const f = frame(pts[i], pts[(i + 1) % pts.length]); if (f.len > best) { best = f.len; f0 = f; } }
  if (!f0) return false;
  const u = [f0.ux, f0.uz], v = [-f0.uz, f0.ux];
  let u0 = 1e9, u1 = -1e9, v0 = 1e9, v1 = -1e9;
  for (const p of pts) {
    const pu = p[0] * u[0] + p[1] * u[1], pv = p[0] * v[0] + p[1] * v[1];
    u0 = Math.min(u0, pu); u1 = Math.max(u1, pu); v0 = Math.min(v0, pv); v1 = Math.max(v1, pv);
  }
  if (area / ((u1 - u0) * (v1 - v0)) < 0.88) return false;
  const W = (pu, pv, h) => [u[0] * pu + v[0] * pv, h, u[1] * pu + v[1] * pv];
  const vm = (v0 + v1) / 2, top = y + rise;
  const slope = (a, c, d, e) => {
    const e1 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]], e2 = [e[0] - a[0], e[1] - a[1], e[2] - a[2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]];
    if (n[1] < 0) n = n.map(q => -q);
    const l = Math.hypot(...n); face(b, [a, c, d, e], n.map(q => q / l), null, color);
  };
  slope(W(u0, v0, y), W(u1, v0, y), W(u1, vm, top), W(u0, vm, top));
  slope(W(u0, v1, y), W(u1, v1, y), W(u1, vm, top), W(u0, vm, top));
  const gc = darken(color, 0.85);
  face(b, [W(u0, v0, y), W(u0, v1, y), W(u0, vm, top)], [-u[0], 0, -u[1]], null, gc);
  face(b, [W(u1, v0, y), W(u1, v1, y), W(u1, vm, top)], [u[0], 0, u[1]], null, gc);
  return true;
}

export function prism(b, cx, y0, cz, r, h, sides, color, topColor = color) {
  const pts = Array.from({ length: sides }, (_, i) => [cx + Math.cos(i / sides * Math.PI * 2) * r, cz + Math.sin(i / sides * Math.PI * 2) * r]);
  wall(b, pts, y0, y0 + h, color, null);
  flatRoof(b, pts, y0 + h, topColor);
}

export function waterTank(b, cx, y, cz, color = [.55, .5, .45]) {
  for (const [dx, dz] of [[-.7, -.7], [.7, -.7], [.7, .7], [-.7, .7]]) addBox(b, cx + dx, y, cz + dz, .14, 1.2, .14, 0, [.35, .36, .38]);
  prism(b, cx, y + 1.2, cz, 1.0, 2.0, 8, color, darken(color, .8));
  prism(b, cx, y + 3.2, cz, .25, .25, 6, [.3, .3, .3]);
}

/* ---- openings and projections ---- */

export function entrance(b, f, s, w, o) {
  const door = [.12, .17, .2], frameC = o.frame || [.82, .8, .76];
  eBox(b, f, s, 0, 0, w, 2.6, .08, door);                       // dark glazed door leaf
  eBox(b, f, s - w / 2 - .05, 0, 0, .1, 2.7, .14, frameC);        // frame jambs
  eBox(b, f, s + w / 2 + .05, 0, 0, .1, 2.7, .14, frameC);
  eBox(b, f, s, 0, 2.6, w + .2, .14, .14, frameC);                // lintel
  eBox(b, f, s, .08, 0, .06, 2.6, .05, frameC);                   // centre mullion between leaves
  if (o.canopy !== false) {
    eBox(b, f, s, 0, 3.0, w + 1.4, .18, o.canopyDepth || 1.9, o.canopyColor || [.86, .85, .8]);
    if (o.columns) for (const sd of [-1, 1]) eBox(b, f, s + sd * (w / 2 + .55), (o.canopyDepth || 1.9) - .35, 0, .28, 3.0, .28, o.columnColor || [.93, .92, .88]);
  }
  eBox(b, f, s, 0, 0, w + 1, .16, 1.0, [.68, .68, .66]);          // step
  eBox(b, f, s, 1.0, 0, w + .6, .1, .5, [.6, .6, .58]);
}

export function awning(b, f, s, w, y, color) {
  const k = 1.4, drop = .55;
  const a1 = P3(f, s + w / 2, y, 0), a2 = P3(f, s - w / 2, y, 0), a3 = P3(f, s - w / 2, y - drop, k), a4 = P3(f, s + w / 2, y - drop, k);
  const ln = Math.hypot(drop, k), n = [f.nx * drop / ln, k / ln, f.nz * drop / ln];
  face(b, [a1, a2, a3, a4], n, null, color);
  const l1 = [a4[0], a4[1] - .32, a4[2]], l2 = [a3[0], a3[1] - .32, a3[2]];
  face(b, [a4, a3, l2, l1], [f.nx, 0, f.nz], null, lighten(color, .85));
}

export function signQuad(b, f, s, w, h, y, cell, cols = 4, rows = 4) {
  const u0 = (cell % cols) / cols, u1 = u0 + 1 / cols, v1 = 1 - Math.floor(cell / cols) / rows, v0 = v1 - 1 / rows;
  const L = s + w / 2, R = s - w / 2;   // b-side is on the viewer's left
  face(b, [P3(f, L, y, .06), P3(f, R, y, .06), P3(f, R, y + h, .06), P3(f, L, y + h, .06)], [f.nx, 0, f.nz], [[u0, v0], [u1, v0], [u1, v1], [u0, v1]], [1, 1, 1]);
}

export function balcony(b, f, s, y, w, color) {
  const depth = 1.4, rail = [.78, .8, .82], glass = [.62, .78, .84];
  eBox(b, f, s, 0, y, w, .16, depth, lighten(color, 1.05));
  eBox(b, f, s, depth - .05, y + .16, w, 1.0, .04, glass);
  eBox(b, f, s, depth - .07, y + 1.16, w, .06, .08, rail);
  for (const sd of [-1, 1]) eBox(b, f, s + sd * (w / 2 - .03), 0, y + .16, .06, 1.06, depth, rail);
}

export function fireEscape(b, f, s, y0, floors, fh) {
  const iron = [.16, .17, .18];
  for (let i = 1; i <= floors; i++) {
    const y = y0 + i * fh - .1;
    eBox(b, f, s, 0, y, 1.6, .06, 1.0, iron);
    eBox(b, f, s, .94, y + .06, 1.6, .9, .04, iron);
    if (i < floors) {
      const p = [P3(f, s - .7, y + .06, .2), P3(f, s - .7, y + fh + .06, .95), P3(f, s - .4, y + fh + .06, .95), P3(f, s - .4, y + .06, .2)];
      face(b, p, [f.nx * .4, .9, f.nz * .4], null, iron); face(b, p, [-f.nx * .4, -.9, -f.nz * .4], null, iron);
    }
  }
}

/* ---- street furniture ---- */

export const bin = (b, f, s) => { eBox(b, f, s, .15, 0, .8, 1.0, .7, [.12, .3, .2]); eBox(b, f, s, .12, 1.0, .86, .08, .76, [.08, .2, .13]); };
export const electricalBox = (b, f, s) => eBox(b, f, s, 0, .2, .6, 1.1, .3, [.55, .57, .56]);
export function planter(b, cx, cz, flower) {
  prism(b, cx, 0, cz, .3, .5, 8, [.62, .38, .28], [.2, .14, .1]);
  prism(b, cx, .5, cz, .28, .45, 7, [.14, .38, .16], flower);
}
export function camera(b, f, s, y) { eBox(b, f, s, 0, y, .14, .14, .12, [.2, .2, .22]); eBox(b, f, s, .12, y - .02, .12, .12, .38, [.12, .12, .14]); }
export function wallLight(g, f, s, y) { eBox(g, f, s, 0, y, .2, .28, .14, [1, .86, .55]); }

export function seating(b, f, s, off, umbrellaColor) {
  const c = at(f, s, off);
  prism(b, c[0], 0, c[1], .42, .75, 6, [.3, .3, .32], [.85, .85, .82]);
  prism(b, c[0], 0, c[1], .04, 2.3, 4, [.3, .3, .3]);
  prism(b, c[0], 2.3, c[1], 1.15, .1, 6, umbrellaColor);
  for (const [dx, dz] of [[.75, 0], [-.75, 0], [0, .75], [0, -.75]]) addBox(b, c[0] + dx, 0, c[1] + dz, .42, .5, .42, 0, [.22, .22, .24]);
}

export function railingLoop(b, pts, y, color = [.78, .8, .82], inset = .35) {
  const c = centroid(pts);
  for (let i = 0; i < pts.length; i++) {
    const f = frame(pts[i], pts[(i + 1) % pts.length]);
    if (f.len < 1.5) continue;
    eBox(b, f, f.len / 2, -inset - .05, y + 1.0, f.len, .05, .05, color);
    const posts = Math.max(2, Math.round(f.len / 2.2));
    for (let k = 0; k <= posts; k++) eBox(b, f, k * f.len / posts, -inset - .05, y, .05, 1.05, .05, color);
  }
}

/* A flat, textured-free rooftop with random equipment, kept inside the footprint. */
export function rooftop(b, pts, y, seed, count, opt = {}) {
  const cc = centroid(pts), inner = pts.map(p => [cc[0] + (p[0] - cc[0]) * .72, cc[1] + (p[1] - cc[1]) * .72]);
  let minX = 1e9, maxX = -1e9, minZ = 1e9, maxZ = -1e9;
  for (const q of inner) { minX = Math.min(minX, q[0]); maxX = Math.max(maxX, q[0]); minZ = Math.min(minZ, q[1]); maxZ = Math.max(maxZ, q[1]); }
  let placed = 0;
  for (let i = 0, t = 0; i < count && t < count * 8; t++) {
    const x = minX + hash2(seed * 31 + i + t * .37, 5) * (maxX - minX), z = minZ + hash2(seed * 47 + i + t * .71, 9) * (maxZ - minZ);
    if (!pointInPolygon(x, z, inner)) continue;
    const kind = hash2(x * .7, z * .7), yaw = hash2(x, z) * Math.PI;
    if (kind < .38) { addBox(b, x, y, z, 2.2, 1.0, 1.6, yaw, [.62, .64, .64]); addBox(b, x, y + 1.0, z, 1.9, .06, 1.3, yaw, [.45, .47, .48]); }
    else if (kind < .55) addBox(b, x, y, z, 3.0, 2.6, 3.0, yaw, [.72, .7, .66]);
    else if (kind < .7 && opt.tanks !== false) waterTank(b, x, y, z);
    else if (kind < .85) { prism(b, x, y, z, .22, 1.0, 6, [.5, .52, .54]); prism(b, x, y + 1.0, z, .4, .12, 6, [.38, .4, .42]); }
    else addBox(b, x, y, z, 1.4, 1.8, 1.4, yaw, [.5, .52, .55]);
    i++; placed++;
  }
  return placed;
}
