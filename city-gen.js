/* GTA Remastered — procedural city generator (pure JS, no Three.js dependency).
   Geometry primitives live in geom.js, architectural detail in arch.js; this file composes
   them into districts and also holds roads, instanced props and collision. Unit-tested in Node.

   Footprints are [x, z] world metres, normalised CCW in the (x, z) plane (outward normal (dz, -dx)). */
import {
  hash2, signedArea, centroid, pointInPolygon, cleanRing, simplifyRing, scalePts, newBucket,
  face, wall, flatRoof, parapet, hipRoof, addBox
} from './geom.js';
import * as A from './arch.js';
export * from './geom.js';

export const STYLE = {
  glass: { floorH: 3.8, bayW: 3.0, cols: 4, rows: 4, sill: .3 },
  deco: { floorH: 3.4, bayW: 3.4, cols: 4, rows: 4, sill: .3 },
  resid: { floorH: 3.1, bayW: 3.4, cols: 4, rows: 4, sill: .28 },
  brick: { floorH: 3.3, bayW: 3.4, cols: 4, rows: 4, sill: .28 },
  stone: { floorH: 3.8, bayW: 3.4, cols: 4, rows: 4, sill: .25 },
  indus: { floorH: 5.5, bayW: 6.0, cols: 4, rows: 4, sill: .5 }
};
const SHOP = { floorH: 4.2, bayW: 3.4, cols: 4, rows: 1 };

/* Miami-leaning palettes: whites, creams, pastel pink, turquoise, mint, butter, peach, sky. */
const WALL_PALETTE = {
  glass: [[.9, .95, 1], [.8, .9, .95], [.95, .95, .95], [.75, .85, .9], [.86, .92, .9]],
  deco: [[.98, .82, .76], [.78, .94, .9], [.98, .88, .93], [.99, .95, .78], [.78, .88, .98], [.97, .97, .95], [.62, .9, .88], [.99, .86, .7]],
  resid: [[.95, .9, .8], [.9, .82, .72], [.92, .92, .88], [.84, .66, .54], [.78, .86, .82], [.96, .86, .62], [.98, .96, .92]],
  brick: [[.9, .78, .7], [.82, .66, .58], [.74, .6, .54]],
  stone: [[.95, .93, .88], [.88, .86, .8], [.92, .9, .84]],
  indus: [[.72, .74, .74], [.64, .68, .72], [.78, .72, .64], [.58, .63, .58]]
};
const ROOF_TAR = [[.3, .31, .32], [.36, .36, .35], [.27, .29, .3]];
const ROOF_LIGHT = [[.64, .64, .62], [.7, .68, .64]];
const ROOF_TILE = [[.62, .3, .2], [.55, .28, .2], [.5, .36, .3]];
const ROOF_METAL = [[.55, .58, .6], [.5, .42, .38], [.42, .5, .46]];
const AWN = [[.7, .2, .18], [.12, .5, .55], [.85, .62, .15], [.2, .32, .5], [.8, .35, .5]];
const NEON = [[1, .25, .6], [.1, 1, .9], [1, .7, .15], [.55, .35, 1]];
export const SIGN_CELLS = 16;

export const BUCKET_NAMES = ['glass', 'deco', 'deco2', 'resid', 'resid2', 'indus', 'brick', 'stone', 'shop', 'roof', 'detail', 'sign', 'glow'];
export const DETAIL_BUCKETS = ['detail', 'sign', 'glow'];
export const newBuckets = () => Object.fromEntries(BUCKET_NAMES.map(n => [n, newBucket()]));

/* fp: { pts, height, style, kind?, seed, lod? }
   kinds: tower | office | deco | hotel | house | apartment | retail | warehouse | factory | gas
   Returns { pts, area, height, features } for collision / props / tests, or null. */
export function generateBuilding(buckets, fp) {
  let pts = cleanRing(fp.pts, 0.4);
  if (pts.length > 24) pts = simplifyRing(pts, 0.7);
  if (pts.length > 80) pts = simplifyRing(pts, 1.8);
  if (pts.length < 3) return null;
  let area = signedArea(pts);
  if (area < 0) { pts.reverse(); area = -area; }
  if (area < 14) return null;

  const style = STYLE[fp.style] ? fp.style : 'resid';
  const kind = fp.kind || (style === 'indus' ? 'warehouse' : style === 'glass' ? 'tower' : style === 'deco' ? 'deco' : 'apartment');
  const S = STYLE[style], seed = fp.seed ?? 0.5;
  const R = k => hash2(seed * 91.7 + k * 13.1, 3.1 + k);
  const pal = WALL_PALETTE[style];
  const tint = 0.94 + R(9) * 0.1;
  const color = pal[Math.floor(R(1) * pal.length) % pal.length].map(v => Math.min(1, v * tint));
  const trim = color.map(v => Math.min(1, v * 0.9 + .1));
  const variantB = R(4) < 0.5;
  const facadeName = style === 'deco' ? (variantB ? 'deco2' : 'deco') : style === 'resid' ? (variantB ? 'resid2' : 'resid') : style;

  // corner treatment changes the silhouette itself
  if (kind === 'deco' || kind === 'hotel') pts = A.roundCorners(pts, 2.4, 3);
  else if (kind === 'tower' || kind === 'office') pts = A.roundCorners(pts, 1.5, 1);
  area = signedArea(pts);
  const c = centroid(pts);

  const floors = Math.max(1, Math.round(fp.height / S.floorH));
  const H = floors * S.floorH;
  const facade = buckets[facadeName], shop = buckets.shop, roof = buckets.roof, D = buckets.detail, SG = buckets.sign, GL = buckets.glow;
  const house = kind === 'house';
  const hasShop = H > 6 && (kind === 'tower' || kind === 'office' || kind === 'deco' || kind === 'hotel' || kind === 'retail' || (kind === 'apartment' && R(2) < 0.3));
  const shopH = hasShop ? SHOP.floorH : 0;
  const roofColor = style === 'indus' ? ROOF_LIGHT[Math.floor(R(3) * 2) % 2] : ROOF_TAR[Math.floor(R(3) * 3) % 3];
  const features = { doors: [], signs: [], awnings: 0, balconies: 0, fins: 0, props: 0, fireEscapes: 0, ledges: 0 };
  const detail = fp.detail !== false;   // false = distant building: shell, cornices and roof only
  const wopt = { plain: roof, uOff: Math.floor(R(5) * 4), vOff: Math.floor(R(6) * 4), grime: true };

  const emitWalls = (p, y0, y1) => {
    if (shopH && y0 === 0) { wall(shop, p, 0, shopH, [1, 1, 1], SHOP, { plain: roof, uOff: Math.floor(R(7) * 4), grime: true }); wall(facade, p, shopH, y1, color, S, wopt); }
    else wall(facade, p, y0, y1, color, S, y0 === 0 ? wopt : { ...wopt, grime: false });
  };

  /* ---- facade detail for one stack of wall (polygon p between ya and yb) ---- */
  const dressFacade = (p, ya, yb) => {
    const nFloors = Math.max(1, Math.round((yb - ya) / S.floorH)), fh = (yb - ya) / nFloors;
    let balconyBudget = (kind === 'tower' && R(8) < 0.5) || kind === 'hotel' || (kind === 'apartment' && area >= 260) ? 28 : 0;
    const lowrise = nFloors <= 5;
    for (let i = 0; i < p.length; i++) {
      const f = A.frame(p[i], p[(i + 1) % p.length]);
      if (f.len < S.bayW * 1.4) continue;
      const bays = Math.max(1, Math.round(f.len / S.bayW)), bw = f.len / bays;
      if (style === 'glass') {
        for (let k = 1; k < nFloors; k++) A.ledgeEdge(D, f, ya + k * fh - .06, .12, .1, [.82, .84, .87]);
        features.ledges += nFloors - 1;
      } else if (style === 'deco' || style === 'stone') {
        features.ledges++;
      }
      // sills / eyebrows on low and mid-rise: each window is aligned to the texture bay centre
      if (lowrise && style !== 'glass' && style !== 'indus' && bays * nFloors <= 36) {
        for (let k = 0; k < bays; k++) for (let fl = 0; fl < nFloors; fl++) {
          const s = (k + .5) * bw, y = ya + fl * fh + S.sill * fh;
          A.eBox(D, f, s, 0, y - .08, bw * .38 + .35, .08, .24, trim);
          if (style === 'deco') A.eBox(D, f, s, 0, y + .5 * fh + .08, bw * .38 + .5, .06, .34, trim);
        }
      }
      if (balconyBudget > 0 && nFloors >= 3 && i % 2 === 0) {
        for (let fl = 1; fl < nFloors && balconyBudget > 0; fl++) for (let k = 0; k < bays && balconyBudget > 0; k += 2) {
          A.balcony(D, f, (k + .5) * bw, ya + fl * fh, bw * .78, trim); balconyBudget--; features.balconies++;
        }
      }
    }
    if (style === 'glass') features.fins += A.fins(D, p, ya, yb, S.bayW, .14, .1, [.78, .8, .84]);
    else if (style === 'deco' || style === 'stone') features.fins += A.fins(D, p, ya, yb, S.bayW, .22, .3, trim);
  };

  /* ---- ground level: entrance, shopfronts, awnings, signs, street props ---- */
  const groundLevel = () => {
    const fr = pts.map((a, i) => A.frame(a, pts[(i + 1) % pts.length]));
    let ent = -1, best = 0;
    fr.forEach((f, i) => { if (f.len > best) { best = f.len; ent = i; } });
    if (best < 5) return;
    const ef = fr[ent], ebays = Math.max(1, Math.round(ef.len / S.bayW)), ebw = ef.len / ebays;
    const sDoor = (Math.floor(ebays / 2) + .5) * ebw, dw = house ? 1.1 : 1.9;
    A.entrance(D, ef, sDoor, dw, { columns: style === 'deco' || style === 'stone', canopy: !house, frame: house ? [.95, .94, .9] : undefined });
    features.doors.push({ edge: ent, s: sDoor, w: dw, len: ef.len });
    A.wallLight(GL, ef, sDoor - dw / 2 - .55, 2.5); A.wallLight(GL, ef, sDoor + dw / 2 + .55, 2.5);
    if (house) {
      // porch roof + posts and a garage door on the opposite side of the same edge
      A.eBox(D, ef, sDoor, 0, 2.7, 3.2, .16, 1.7, roofColor.map(v => v * 1.2));
      for (const sd of [-1, 1]) A.eBox(D, ef, sDoor + sd * 1.5, 1.45, 0, .14, 2.7, .14, [.95, .94, .9]);
      const gs = sDoor < ef.len / 2 ? Math.min(ef.len - 1.6, sDoor + 4.2) : Math.max(1.6, sDoor - 4.2);
      if (ef.len > 9) { A.eBox(D, ef, gs, 0, 0, 2.7, 2.2, .1, [.84, .84, .82]); for (let g = 1; g < 4; g++) A.eBox(D, ef, gs, .09, g * .55, 2.7, .03, .03, [.6, .6, .6]); features.garage = true; }
      // low fence with a gate gap at the door
      const fs0 = [0.8, ef.len - .8];
      for (let k = 0; k < 2; k++) { const a0 = k ? sDoor + 1.2 : fs0[0], b0 = k ? fs0[1] : sDoor - 1.2; if (b0 - a0 < 1) continue; A.eBox(D, ef, (a0 + b0) / 2, 2.4, .35, b0 - a0, .9, .05, [.96, .96, .94]); A.eBox(D, ef, (a0 + b0) / 2, 2.4, .95, b0 - a0, .05, .05, [.96, .96, .94]); }
    } else {
      A.bin(D, ef, ef.len * .1); A.electricalBox(D, ef, ef.len * .9); features.props += 2;
      A.camera(D, ef, ef.len - .6, 3.5);
      A.planter(D, ...A.at(ef, sDoor - dw / 2 - 1.3, .8), [.95, .3, .5]); A.planter(D, ...A.at(ef, sDoor + dw / 2 + 1.3, .8), [.98, .75, .2]);
      features.props += 2;
    }
    if (hasShop) {
      let awn = 0, sgn = 0;
      for (let i = 0; i < fr.length; i++) {
        const f = fr[i]; if (f.len < 6) continue;
        const bays = Math.max(1, Math.round(f.len / SHOP.bayW)), bw = f.len / bays;
        for (let k = 0; k < bays; k++) {
          const s = (k + .5) * bw;
          if (i === ent && Math.abs(s - sDoor) < dw / 2 + 1.2) continue;
          if (awn < 8 && hash2(seed * 77 + i, k) < .5) { A.awning(D, f, s, bw * .9, 3.0, AWN[(k + i) % AWN.length]); awn++; features.awnings++; }
          if (sgn < 3 && k % 2 === 0 && hash2(seed * 33 + i, k * 1.7) < .45 && bw * .92 >= 2.4) {
            const w = Math.min(3.0, bw * .92), cell = Math.floor(hash2(seed * 5 + k, i) * SIGN_CELLS);
            A.signQuad(SG, f, s, w, w / 4, 3.2, cell); sgn++; features.signs.push({ edge: i, s, w, len: f.len });
          }
        }
        if ((style === 'deco' || style === 'brick') && f.len > 8 && features.props < 6 && hash2(seed * 9, i) < .45) {
          A.seating(D, f, f.len * (.3 + hash2(i, seed) * .4), 2.6, AWN[(i + 2) % AWN.length]); features.props++;
        }
      }
    }
    if (area > 600 && (kind === 'tower' || kind === 'office' || kind === 'hotel')) {
      const sec = fr.findIndex((f, i) => i !== ent && f.len > 8);
      if (sec >= 0) { const f = fr[sec]; A.eBox(D, f, f.len / 2, 0, 0, 5.2, 3.2, .1, [.08, .09, .1]); A.eBox(D, f, f.len / 2, 0, 3.2, 5.6, .35, .3, [.95, .8, .1]); features.parking = true; }
    }
  };

  /* ---- roofs & silhouette ---- */
  const crownCap = (p, y) => {
    flatRoof(roof, p, y, roofColor); parapet(roof, p, y, .8, .22, roofColor);
    A.ledge(roof, p, y - .45, .45, .3, trim);   // cornice under the parapet
  };

  const tall = (style === 'glass' || style === 'deco' || style === 'stone') && H >= 42 && area >= 260 && pointInPolygon(c[0], c[1], pts);
  if (tall) {
    const podiumH = Math.max(shopH + S.floorH, Math.round(Math.min(H * 0.22, S.floorH * 3) / S.floorH) * S.floorH);
    const towerTop = Math.round(H * (style === 'deco' ? 0.84 : 0.92) / S.floorH) * S.floorH;
    const tower = scalePts(pts, c, 0.82), crown = scalePts(pts, c, style === 'deco' ? 0.58 : 0.5);
    emitWalls(pts, 0, podiumH);
    flatRoof(roof, pts, podiumH, roofColor); parapet(roof, pts, podiumH, 1.0, .25, roofColor);
    if (style !== 'indus') A.ledge(roof, pts, podiumH - .5, .5, .4, trim);
    if (detail) A.railingLoop(D, pts, podiumH);                       // rooftop terrace
    if (detail) { const tf = A.frame(pts[0], pts[1]), tp = A.at(tf, tf.len * .5, -3); if (tf.len > 8 && pointInPolygon(tp[0], tp[1], pts)) A.seating(D, tf, tf.len * .5, -3, AWN[Math.floor(R(11) * 5)]); }
    A.rooftop(roof, pts, podiumH, seed, 2);
    wall(facade, tower, podiumH, towerTop, color, S, { ...wopt, grime: false });
    flatRoof(roof, tower, towerTop, roofColor); A.ledge(roof, tower, towerTop - .4, .4, .25, trim);
    wall(facade, crown, towerTop, H, color, S, { ...wopt, grime: false });
    crownCap(crown, H);
    A.rooftop(roof, crown, H, seed + 1, 3, { tanks: false });
    if (H > 80) addBox(roof, c[0], H, c[1], .3, 18, .3, 0, [.75, .75, .78]);
    if (detail && style === 'deco') for (let i = 0; i < crown.length; i++) { const f = A.frame(crown[i], crown[(i + 1) % crown.length]); if (f.len > 2) A.eBox(GL, f, f.len / 2, .02, H - 1.2, f.len * .9, .14, .1, NEON[Math.floor(R(12) * 4)]); }
    // decorate podium + tower + crown
    if (detail) { groundLevel(); dressFacade(pts, shopH || 0, podiumH); dressFacade(tower, podiumH, towerTop); }
  } else {
    emitWalls(pts, 0, H);
    if (style !== 'indus') { A.ledge(roof, pts, 0, .6, .14, darken3(trim)); }                // plinth
    if (detail) { groundLevel(); if (style !== 'indus') dressFacade(pts, shopH || 0, H); }
    if (kind === 'warehouse' || kind === 'factory') {
      const rise = Math.min(3.2, Math.sqrt(area) * .06 + 1);
      const ok = A.gableRoof(roof, pts, H, rise, ROOF_METAL[Math.floor(R(3) * 3) % 3], area);
      if (!ok) { flatRoof(roof, pts, H, roofColor); parapet(roof, pts, H, .8, .22, roofColor); }
      A.rooftop(roof, pts, H + (ok ? rise : 0), seed, ok ? 0 : 3);
      // loading bays along the longest edge
      const fr = pts.map((a, i) => A.frame(a, pts[(i + 1) % pts.length]));
      const lf = fr.reduce((m, f) => f.len > m.len ? f : m, fr[0]);
      const bays = detail ? Math.min(6, Math.floor(lf.len / 9)) : 0;
      for (let k = 0; k < bays; k++) {
        const s = (k + .5) * lf.len / bays;
        A.eBox(D, lf, s, 0, 0, 3.4, 3.8, .12, [.38, .42, .45]);
        for (let g = 1; g < 7; g++) A.eBox(D, lf, s, .11, g * .55, 3.4, .04, .03, [.28, .3, .32]);
        A.eBox(D, lf, s, 0, 4.0, 3.9, .25, .6, [.9, .8, .12]);
        for (const sd of [-1, 1]) A.eBox(D, lf, s + sd * 2.3, 1.0, 0, .2, 1.0, .2, [.95, .8, .1]);
        features.props++;
      }
      if (detail && lf.len > 12) A.signQuad(SG, lf, lf.len * .5, 4.0, 1.0, 5.0, 12 + (Math.floor(R(14) * 4)));
      if (kind === 'factory') { A.prism(roof, c[0], H, c[1], 1.0, 14, 10, [.62, .55, .5], [.3, .3, .3]); A.prism(roof, c[0] + 6, 0, c[1], 3.2, H + 6, 12, [.75, .76, .74], [.5, .5, .5]); }
    } else if (house && area < 260 && H <= 10) {
      hipRoof(roof, pts, H, Math.min(3.2, Math.sqrt(area) * .18), ROOF_TILE[Math.floor(R(1) * 3) % 3]);
      A.ledge(roof, pts, H - .35, .35, .45, trim);                                             // eaves
    } else {
      crownCap(pts, H);
      A.rooftop(roof, pts, H, seed, Math.min(6, 1 + Math.floor(area / 350)));
      if (detail && style === 'brick' && floors >= 3) {
        const fr = pts.map((a, i) => A.frame(a, pts[(i + 1) % pts.length]));
        const cand = fr.findIndex((f, i) => i !== 0 && f.len > 5);
        if (cand >= 0) { A.fireEscape(D, fr[cand], fr[cand].len * .5, shopH || 0, floors - 1, S.floorH); features.fireEscapes++; }
      }
      if (detail && style === 'deco') for (let i = 0; i < pts.length; i++) { const f = A.frame(pts[i], pts[(i + 1) % pts.length]); if (f.len > 4) A.eBox(GL, f, f.len / 2, .02, H - .55, f.len * .94, .12, .1, NEON[(Math.floor(R(12) * 4) + i) % 4]); }
    }
  }
  return { pts, area, height: H, kind, style, features };
}
const darken3 = c => c.map(v => v * .8);

/* ---------- roads: smooth ribbons with continuous v coordinate ---------- */

/* pts: [[x,z],...] world metres. Returns total length. v is in tiles of vTile metres. */
export function buildRibbon(b, pts, width, y, opts = {}) {
  const half = width / 2, vTile = opts.vTile || 12, down = !!opts.down, nrm = [0, down ? -1 : 1, 0];
  const P = [], Y = [];
  pts.forEach((p, k) => {
    const l = P[P.length - 1];
    if (!l || Math.hypot(p[0] - l[0], p[1] - l[1]) > 0.15) { P.push(p); Y.push(y + (opts.ys ? opts.ys[k] : 0)); }
  });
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
    face(b, [[L[i][0], Y[i], L[i][1]], [R[i][0], Y[i], R[i][1]], [R[i + 1][0], Y[i + 1], R[i + 1][1]], [L[i + 1][0], Y[i + 1], L[i + 1][1]]],
      nrm, [[0, V[i]], [1, V[i]], [1, V[i + 1]], [0, V[i + 1]]], [1, 1, 1]);
  }
  if (opts.out) Object.assign(opts.out, { L, R, P, Y });          // edge curves and heights, for bridge parapets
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
  const cells = new Map(), polys = [], circles = [], ccells = new Map();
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

  const circleCandidates = (x, z, r) => {
    const ids = new Set();
    for (let i = Math.floor((x - r) / cell); i <= Math.floor((x + r) / cell); i++)
      for (let j = Math.floor((z - r) / cell); j <= Math.floor((z + r) / cell); j++) { const l = ccells.get(key(i, j)); if (l) for (const id of l) ids.add(id); }
    return ids;
  };

  return {
    /* Solid round obstacle (tree trunk, light pole). Pushed out of by resolve(); ignored by raycast (camera uses rayCircles). */
    addCircle(x, z, r) {
      const id = circles.length; circles.push({ x, z, r });
      for (let i = Math.floor((x - r) / cell); i <= Math.floor((x + r) / cell); i++)
        for (let j = Math.floor((z - r) / cell); j <= Math.floor((z + r) / cell); j++) { const k = key(i, j); let l = ccells.get(k); if (!l) ccells.set(k, l = []); l.push(id); }
      return id;
    },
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
    /* First building edge crossed by the segment (x0,z0)->(x1,z1). Returns t in [0,1] or null.
       Used for camera collision. */
    raycast(x0, z0, x1, z1) {
      const len = Math.hypot(x1 - x0, z1 - z0), steps = Math.max(1, Math.ceil(len / (cell / 2)));
      const ids = new Set();
      for (let i = 0; i <= steps; i++) for (const id of candidates(x0 + (x1 - x0) * i / steps, z0 + (z1 - z0) * i / steps, 1)) ids.add(id);
      const rx = x1 - x0, rz = z1 - z0;
      let best = null;
      for (const id of ids) {
        const p = polys[id].pts;
        for (let i = 0; i < p.length; i++) {
          const a = p[i], c = p[(i + 1) % p.length], sx = c[0] - a[0], sz = c[1] - a[1];
          const den = rx * sz - rz * sx;
          if (Math.abs(den) < 1e-12) continue;
          const qx = a[0] - x0, qz = a[1] - z0;
          const t = (qx * sz - qz * sx) / den, u = (qx * rz - qz * rx) / den;
          if (t >= 0 && t <= 1 && u >= 0 && u <= 1 && (best === null || t < best)) best = t;
        }
      }
      return best;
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
        for (const id of circleCandidates(x, z, r + 1)) {
          const c = circles[id], dx = x - c.x, dz = z - c.z, d = Math.hypot(dx, dz), min = c.r + r;
          if (d < min) { const k = d > 1e-6 ? (min + 0.01) / d : 0; x = k ? c.x + dx * k : c.x + min + 0.01; z = k ? c.z + dz * k : c.z; moved = hit = true; }
        }
        if (!moved) break;
      }
      return { x, z, hit };
    }
  };
}
