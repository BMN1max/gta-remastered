/* GTA Remastered — procedural textures (original artwork generated in code; no third-party images).
   The paint* functions only need a 2D canvas context so they can be tested without WebGL.
   createTextures() wraps them in THREE.CanvasTexture. */

export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const rgb = (r, g, b, a = 1) => `rgba(${r | 0},${g | 0},${b | 0},${a})`;

function speckle(g, W, H, R, n, light = 255, dark = 0, maxA = 0.12, size = 3) {
  for (let i = 0; i < n; i++) {
    const a = R() * maxA;
    g.fillStyle = R() > 0.5 ? rgb(light, light, light - 8, a) : rgb(dark, dark, dark, a);
    g.fillRect(R() * W, R() * H, 1 + R() * size, 1 + R() * size * 0.7);
  }
}

/* Window rectangle inside a cell (fractions of the cell), shared by albedo, emissive and geometry sills. */
export const WIN = {
  glass: { x: .03, y: .03, w: .94, h: .74 }, deco: { x: .27, y: .2, w: .46, h: .5 }, resid: { x: .3, y: .22, w: .4, h: .5 },
  brick: { x: .3, y: .2, w: .4, h: .52 }, stone: { x: .32, y: .18, w: .36, h: .6 }, indus: null
};

function stains(g, S, R, n) {
  for (let i = 0; i < n; i++) {
    const x = R() * S, y = R() * S * .85, len = 18 + R() * 55, w = 1.5 + R() * 4;
    const grd = g.createLinearGradient(x, y, x, y + len);
    grd.addColorStop(0, rgb(40, 34, 28, 0.13 + R() * 0.1)); grd.addColorStop(1, rgb(40, 34, 28, 0));
    g.fillStyle = grd; g.fillRect(x, y, w, len);
  }
  for (let i = 0; i < 5; i++) { g.fillStyle = rgb(70, 60, 40, 0.04 + R() * 0.04); g.fillRect(R() * S, R() * S, 20 + R() * 60, 14 + R() * 40); }
}

/* Whole-tile brick bond (8 courses per cell). Shared with paintFacadeNormal('brick'). */
function brickCourses(S) { return { rows: S / 8, bh: 8, bw: S / 16 }; }

/* 4x4 grid of cells; each cell = one window bay x one floor. variant 0/1 changes trim colours so two
   buildings of the same style do not read as copies. Cells vary individually inside a tile. */
export function paintFacade(style, g, S = 256, opt = {}) {
  const variant = opt.variant || 0, R = rng(style.length * 7919 + 13 + variant * 101), cell = S / 4;
  if (style === 'brick') {
    const { rows, bh, bw } = brickCourses(S);
    g.fillStyle = '#a89d8e'; g.fillRect(0, 0, S, S);
    for (let r = 0; r < rows; r++) for (let c = -1; c < 17; c++) {
      const k = 0.82 + R() * 0.3, x = c * bw + (r % 2) * bw / 2;
      g.fillStyle = rgb(176 * k, 108 * k, 86 * k); g.fillRect(x + 1, r * bh + 1, bw - 2, bh - 2);
    }
  }
  if (style === 'stone') {
    g.fillStyle = '#e6e2d8'; g.fillRect(0, 0, S, S);
    for (let r = 0; r < 24; r++) for (let c = 0; c < 6; c++) {
      const k = 0.94 + R() * 0.08, bwid = S / 4, x = c * bwid / 1.5 + (r % 2) * bwid / 3;
      g.fillStyle = rgb(232 * k, 228 * k, 216 * k); g.fillRect(x + 1, r * (S / 24) + 1, bwid / 1.5 - 2, S / 24 - 2);
    }
  }
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    const x = c * cell, y = r * cell, W = WIN[style];
    if (style === 'glass') {
      const k = 0.85 + R() * 0.3, tint = variant ? [0.92, 1.12, 0.98] : [1, 1, 1];
      const grd = g.createLinearGradient(x, y, x, y + cell);
      grd.addColorStop(0, rgb(40 * k * tint[0], 78 * k * tint[1], 98 * k * tint[2])); grd.addColorStop(1, rgb(78 * k * tint[0], 120 * k * tint[1], 138 * k * tint[2]));
      g.fillStyle = grd; g.fillRect(x, y, cell, cell);
      g.fillStyle = rgb(255, 255, 255, 0.07);
      g.beginPath(); g.moveTo(x + cell * 0.1, y + cell * 0.8); g.lineTo(x + cell * 0.45, y); g.lineTo(x + cell * 0.65, y); g.lineTo(x + cell * 0.3, y + cell * 0.8); g.fill();
      g.fillStyle = '#7d878c'; g.fillRect(x, y + cell * 0.8, cell, cell * 0.2);
      g.fillStyle = rgb(0, 0, 0, 0.18); g.fillRect(x, y + cell * 0.8, cell, 3);
      g.fillStyle = '#c9d1d4'; g.fillRect(x, y, 2, cell); g.fillRect(x + cell - 2, y, 2, cell); g.fillRect(x, y + cell * 0.8 - 1, cell, 2);
      const q = R();
      if (q < 0.14) { g.fillStyle = rgb(255, 226, 170, 0.3); g.fillRect(x + 3, y + 3, cell - 6, cell * 0.8 - 6); }
      else if (q < 0.32) { g.fillStyle = rgb(225, 225, 215, 0.38); g.fillRect(x + 3, y + 3, cell - 6, cell * (0.2 + R() * 0.3)); }
    } else if (style === 'deco') {
      g.fillStyle = '#f3f0e8'; g.fillRect(x, y, cell, cell);
      const wx = x + cell * W.x, wy = y + cell * W.y, ww = cell * W.w, wh = cell * W.h;
      const frameC = variant ? '#bfe9e4' : '#e6dfd1';
      g.fillStyle = frameC; g.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
      const grd = g.createLinearGradient(wx, wy, wx + ww, wy + wh);
      grd.addColorStop(0, '#34505f'); grd.addColorStop(1, '#1f333f');
      g.fillStyle = grd; g.fillRect(wx, wy, ww, wh);
      g.fillStyle = rgb(255, 255, 255, 0.14); g.fillRect(wx, wy, ww * 0.35, wh);
      g.fillStyle = frameC; g.fillRect(wx + ww / 2 - 1, wy, 2, wh);
      g.fillStyle = '#cfc7b8'; g.fillRect(wx - 5, wy + wh + 3, ww + 10, 4);
      g.fillStyle = rgb(0, 0, 0, 0.16); g.fillRect(wx - 5, wy + wh + 7, ww + 10, 5);
      g.fillStyle = '#dcd5c6'; g.fillRect(wx - 7, wy - 9, ww + 14, 5);
      g.fillStyle = rgb(0, 0, 0, 0.2); g.fillRect(wx - 7, wy - 4, ww + 14, 3);
      g.fillStyle = '#fffdf6'; g.fillRect(x + cell * 0.07, y, 3, cell); g.fillRect(x + cell * 0.93 - 3, y, 3, cell);
      g.fillStyle = '#ddd6c7'; g.fillRect(x, y + cell - 4, cell, 4);
      if (variant) { g.fillStyle = '#ec8f86'; g.fillRect(x, y + cell * 0.06, cell, 3); g.fillStyle = '#5fcfc6'; g.fillRect(x, y + cell * 0.06 + 6, cell, 3); }
    } else if (style === 'resid') {
      g.fillStyle = '#eee6d8'; g.fillRect(x, y, cell, cell);
      const wx = x + cell * W.x, wy = y + cell * W.y, ww = cell * W.w, wh = cell * W.h;
      if (!variant && R() < 0.5) {
        g.fillStyle = ['#58796b', '#8a4f45', '#4f6a85'][Math.floor(R() * 3)];
        g.fillRect(wx - cell * 0.13, wy - 2, cell * 0.11, wh + 4); g.fillRect(wx + ww + cell * 0.02, wy - 2, cell * 0.11, wh + 4);
      }
      const frameC = variant ? '#3f4b52' : '#fbfaf5';
      g.fillStyle = frameC; g.fillRect(wx - 3, wy - 3, ww + 6, wh + 6);
      g.fillStyle = R() < 0.2 ? '#7d6a48' : '#3a5260'; g.fillRect(wx, wy, ww, wh);
      g.fillStyle = rgb(255, 255, 255, 0.12); g.fillRect(wx, wy, ww * 0.4, wh);
      g.fillStyle = frameC; g.fillRect(wx + ww / 2 - 1, wy, 2, wh); if (!variant) g.fillRect(wx, wy + wh / 2 - 1, ww, 2);
      g.fillStyle = '#d6cdbb'; g.fillRect(wx - 5, wy + wh + 3, ww + 10, 4);
      g.fillStyle = rgb(0, 0, 0, 0.14); g.fillRect(wx - 5, wy + wh + 7, ww + 10, 4);
      if (R() < 0.15) { g.fillStyle = '#c8c8c4'; g.fillRect(wx + ww * 0.1, wy + wh + 10, ww * 0.8, cell * 0.14); }
    } else if (style === 'brick') {
      const wx = x + cell * W.x, wy = y + cell * W.y, ww = cell * W.w, wh = cell * W.h;
      g.fillStyle = '#d8d0c0'; g.fillRect(wx - 4, wy - 10, ww + 8, 8);               // stone lintel
      g.fillStyle = '#2d414d'; g.fillRect(wx, wy, ww, wh);
      g.fillStyle = rgb(255, 255, 255, 0.12); g.fillRect(wx, wy, ww * .35, wh);
      g.fillStyle = '#e4ddcf'; g.fillRect(wx + ww / 2 - 1, wy, 2, wh); g.fillRect(wx, wy + wh * .4, ww, 2);
      g.fillStyle = '#d8d0c0'; g.fillRect(wx - 5, wy + wh, ww + 10, 5);                // stone sill
      g.fillStyle = rgb(0, 0, 0, 0.22); g.fillRect(wx - 5, wy + wh + 5, ww + 10, 4);
    } else if (style === 'stone') {
      const wx = x + cell * W.x, wy = y + cell * W.y, ww = cell * W.w, wh = cell * W.h;
      g.fillStyle = '#cfc9bb'; g.fillRect(wx - 6, wy - 6, ww + 12, wh + 12);           // dressed surround
      g.fillStyle = '#28404c'; g.fillRect(wx, wy, ww, wh);
      g.fillStyle = rgb(255, 255, 255, 0.14); g.fillRect(wx, wy, ww * .4, wh);
      g.fillStyle = '#cfc9bb'; g.fillRect(wx + ww / 2 - 1.5, wy, 3, wh); g.fillRect(wx, wy + wh * .33, ww, 2);
      g.fillStyle = rgb(0, 0, 0, 0.2); g.fillRect(wx - 6, wy + wh + 6, ww + 12, 4);
    } else { // indus: corrugated cladding
      g.fillStyle = variant ? '#a9b4b8' : '#c3c6c6'; g.fillRect(x, y, cell, cell);
      g.strokeStyle = rgb(0, 0, 0, 0.13); g.lineWidth = 1;
      for (let i = 0; i < cell; i += 4) { g.beginPath(); g.moveTo(x + i + 0.5, y); g.lineTo(x + i + 0.5, y + cell); g.stroke(); }
      g.strokeStyle = rgb(255, 255, 255, 0.1);
      for (let i = 2; i < cell; i += 4) { g.beginPath(); g.moveTo(x + i + 0.5, y); g.lineTo(x + i + 0.5, y + cell); g.stroke(); }
      if (r === 0 && c % 2 === 0) { g.fillStyle = '#47565d'; g.fillRect(x + cell * 0.12, y + cell * 0.3, cell * 0.76, cell * 0.2); g.fillStyle = rgb(255, 255, 255, 0.15); g.fillRect(x + cell * 0.12, y + cell * 0.3, cell * 0.25, cell * 0.2); }
      else if (R() < 0.12) { g.fillStyle = '#7b8286'; g.fillRect(x + cell * 0.2, y + cell * 0.25, cell * 0.6, cell * 0.4); g.strokeStyle = rgb(0, 0, 0, 0.35); for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(x + cell * 0.2, y + cell * (0.28 + i * 0.06)); g.lineTo(x + cell * 0.8, y + cell * (0.28 + i * 0.06)); g.stroke(); } }
      g.fillStyle = rgb(0, 0, 0, 0.1); g.fillRect(x, y + cell - 3, cell, 3);
    }
  }
  speckle(g, S, S, R, 2500, 255, 40, 0.06, 2);
  if (style !== 'glass') stains(g, S, R, style === 'indus' ? 22 : 14);   // weathering: streaks under sills, rust runs, damp patches
}

/* Night-time window light, same window rectangles as the albedo. Black = unlit. */
export function paintFacadeEmissive(style, g, S = 256) {
  const R = rng(style.length * 131 + 7), cell = S / 4, W = WIN[style];
  g.fillStyle = '#000'; g.fillRect(0, 0, S, S);
  if (!W) return;
  const tones = ['#ffd9a0', '#ffe7bf', '#fff3da', '#bcd6ff', '#ffc27a'];
  for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
    if (R() > 0.42) continue;
    const x = c * cell + cell * W.x, y = r * cell + cell * W.y, w = cell * W.w, h = cell * W.h;
    g.fillStyle = tones[Math.floor(R() * tones.length)]; g.globalAlpha = 0.55 + R() * 0.45;
    g.fillRect(x, y, w, h);
    g.globalAlpha = 1;
    if (R() < 0.35) { g.fillStyle = '#000'; g.globalAlpha = 0.5; g.fillRect(x, y, w * (0.2 + R() * 0.3), h); g.globalAlpha = 1; }   // half-drawn curtain
  }
}

/* 4 storefront variants side by side (each 128 px) — one tile spans 4 bays, one storey. */
export function paintShop(g, W = 512, H = 128) {
  const R = rng(4242), cell = W / 4;
  const signs = ['#262a30', '#7a2a2a', '#1f4a54', '#3b3b3b'], awn = [['#b33a2e', '#f1ece0'], ['#2a7a82', '#f1ece0'], ['#d9a53b', '#f1ece0'], ['#35506b', '#f1ece0']];
  for (let c = 0; c < 4; c++) {
    const x = c * cell;
    g.fillStyle = '#dad3c5'; g.fillRect(x, 0, cell, H);
    g.fillStyle = signs[c]; g.fillRect(x + 6, 6, cell - 12, H * 0.2);
    g.fillStyle = rgb(255, 255, 255, 0.12); g.fillRect(x + 6, 6, cell - 12, 3);
    const ay = H * 0.3, ah = H * 0.12, stripes = 10, sw = (cell - 12) / stripes;
    for (let s = 0; s < stripes; s++) { g.fillStyle = awn[c][s % 2]; g.fillRect(x + 6 + s * sw, ay, sw + 0.5, ah); }
    g.fillStyle = rgb(0, 0, 0, 0.25); g.fillRect(x + 6, ay + ah, cell - 12, 4);
    const gy = H * 0.48, gh = H * 0.46;
    const grd = g.createLinearGradient(x, gy, x + cell, gy + gh);
    grd.addColorStop(0, '#27414b'); grd.addColorStop(1, '#162a33');
    g.fillStyle = grd; g.fillRect(x + 10, gy, cell - 20, gh);
    g.fillStyle = rgb(255, 255, 255, 0.1); g.beginPath(); g.moveTo(x + 20, gy + gh); g.lineTo(x + 50, gy); g.lineTo(x + 70, gy); g.lineTo(x + 40, gy + gh); g.fill();
    for (let i = 0; i < 4; i++) { if (R() < 0.7) { g.fillStyle = rgb(255, 214, 150, 0.35); g.fillRect(x + 16 + i * 24, gy + gh * 0.55, 14, gh * 0.4); } }
    g.fillStyle = '#c9c3b5'; const dx = x + cell * (c % 2 ? 0.62 : 0.22); g.fillRect(dx, gy, cell * 0.16, gh);
    g.fillStyle = '#6f6a62'; g.fillRect(x, H - 7, cell, 7);
    g.fillStyle = '#b9b2a4'; g.fillRect(x, 0, 2, H); g.fillRect(x + cell - 2, 0, 2, H);
  }
  speckle(g, W, H, R, 900, 255, 30, 0.06, 2);
}

/* One tile = 12 m of road length. u across the road (0..1), v along it. */
export function paintRoad(kind, g, W = 256, H = 256, widthM = 8) {
  const R = rng(kind.length * 331 + 5);
  const ppm = W / widthM, ypm = H / 12;
  g.fillStyle = '#2f3336'; g.fillRect(0, 0, W, H);
  speckle(g, W, H, R, 9000, 190, 0, 0.17, 3);
  for (const u of [0.3, 0.7]) { g.fillStyle = rgb(0, 0, 0, 0.07); g.fillRect(u * W - ppm * 0.55, 0, ppm * 1.1, H); }
  g.strokeStyle = rgb(0, 0, 0, 0.3); g.lineWidth = 1;
  for (let i = 0; i < 5; i++) { let x = R() * W, y = R() * H; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 5; j++) { x += (R() - 0.5) * 24; y += R() * 14; g.lineTo(x, y); } g.stroke(); }
  const solid = (u, color, wm = 0.13) => { const w = Math.max(2, wm * ppm); g.fillStyle = color; g.fillRect(u * W - w / 2, 0, w, H); };
  const dashed = (u, color, wm = 0.13) => { const w = Math.max(2, wm * ppm); g.fillStyle = color; g.fillRect(u * W - w / 2, H * 0.06, w, 3.4 * ypm); };
  const white = '#dcdcd4', yellow = '#d8b23a';
  if (kind === 'street') {
    solid(0.5 - 0.13 / widthM * 1.6 * 4, yellow); solid(0.5 + 0.13 / widthM * 1.6 * 4, yellow);
    solid(0.05, white); solid(0.95, white);
  } else if (kind === 'main') {
    solid(0.5 - 0.17 / widthM * 4, yellow); solid(0.5 + 0.17 / widthM * 4, yellow);
    dashed(0.27, white); dashed(0.73, white);
    solid(0.04, white); solid(0.96, white);
  } else if (kind === 'highway') {
    solid(0.04, white, 0.18); solid(0.96, white, 0.18);
    dashed(0.27, white); dashed(0.5, white); dashed(0.73, white);
  } else if (kind === 'plain') { /* junction asphalt: no lane markings */ } else { solid(0.06, rgb(210, 210, 200, 0.25), 0.1); solid(0.94, rgb(210, 210, 200, 0.25), 0.1); }
  // wear: knock back the paint with asphalt-coloured speckle
  for (let i = 0; i < 1400; i++) { g.fillStyle = rgb(47, 51, 54, 0.2 + R() * 0.5); g.fillRect(R() * W, R() * H, 1 + R() * 3, 1 + R() * 3); }
}

export function paintSidewalk(g, S = 256) {
  const R = rng(777);
  g.fillStyle = '#bdb9ae'; g.fillRect(0, 0, S, S);
  speckle(g, S, S, R, 7000, 255, 60, 0.12, 3);
  g.fillStyle = '#8d8a81';
  for (let i = 0; i <= S; i += S / 4) { g.fillRect(i - 1, 0, 2, S); g.fillRect(0, i - 1, S, 2); }
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { g.fillStyle = rgb(R() > 0.5 ? 255 : 0, R() > 0.5 ? 255 : 0, 0, 0.03 + R() * 0.04); g.fillRect(i * S / 4, j * S / 4, S / 4, S / 4); }
}

/* Tileable ground mottling. base=[r,g,b], tint=[dr,dg,db] variation. */
export function paintGround(g, S, base, tint, seed = 1, blades = 0) {
  const R = rng(seed);
  g.fillStyle = rgb(...base); g.fillRect(0, 0, S, S);
  for (let i = 0; i < 40; i++) {
    const x = R() * S, y = R() * S, rad = S * (0.08 + R() * 0.2), k = R() * 2 - 1;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      const grd = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, rad);
      const c = base.map((v, j) => v + tint[j] * k);
      grd.addColorStop(0, rgb(...c, 0.5)); grd.addColorStop(1, rgb(...c, 0));
      g.fillStyle = grd; g.fillRect(x + ox - rad, y + oy - rad, rad * 2, rad * 2);
    }
  }
  speckle(g, S, S, R, 9000, 255, 0, 0.1, 2);
  if (blades) { g.lineWidth = 1; for (let i = 0; i < blades; i++) { const x = R() * S, y = R() * S, l = 3 + R() * 5; g.strokeStyle = rgb(base[0] + (R() - 0.3) * 40, base[1] + R() * 50, base[2] - 10, 0.5); g.beginPath(); g.moveTo(x, y); g.lineTo(x + (R() - 0.5) * 3, y - l); g.stroke(); } }
}

/* Tileable ripple normal map: sum of periodic value-noise octaves, central differences with wrap. */
export function paintWaterNormal(g, S = 256, strength = 2.2) {
  const R = rng(99), h = new Float32Array(S * S);
  for (const [freq, amp] of [[4, 1], [8, 0.55], [16, 0.3], [32, 0.14]]) {
    const lat = new Float32Array(freq * freq).map(() => R());
    const at = (i, j) => lat[((j % freq) + freq) % freq * freq + ((i % freq) + freq) % freq];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const fx = x / S * freq, fy = y / S * freq, ix = Math.floor(fx), iy = Math.floor(fy);
      let tx = fx - ix, ty = fy - iy; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const v = (at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx) * (1 - ty) + (at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx) * ty;
      h[y * S + x] += v * amp;
    }
  }
  const img = g.createImageData(S, S), w = (x) => (x + S) % S;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (h[y * S + w(x + 1)] - h[y * S + w(x - 1)]) * strength, dy = (h[w(y + 1) * S + x] - h[w(y - 1) * S + x]) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * S + x) * 4;
    img.data[i] = (-dx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (-dy / l * 0.5 + 0.5) * 255; img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}


export function paintShopEmissive(g, W = 512, H = 128) {
  const R = rng(515), cell = W / 4;
  g.fillStyle = '#000'; g.fillRect(0, 0, W, H);
  for (let c = 0; c < 4; c++) {
    const x = c * cell;
    if (R() < 0.75) { const grd = g.createLinearGradient(x, H * .48, x, H * .94); grd.addColorStop(0, 'rgba(255,220,160,.85)'); grd.addColorStop(1, 'rgba(255,190,110,.55)'); g.fillStyle = grd; g.fillRect(x + 10, H * .48, cell - 20, H * .46); }
  }
}

/* Original, fictional shop brands. 16 cells of 256x64 in a 1024x256 atlas (4 cols x 4 rows). */
export const BRANDS = [
  ['SUNSET CAFE', '#f4b33c', '#3a1d0e', 1], ['PALMETTO PHARMACY', '#2f8f6b', '#f4fff7', 0], ['CORAL BURGER', '#e5584a', '#fff6e6', 0], ['NEON MARLIN BAR', '#16121f', '#ff4fa3', 1],
  ['BAYSIDE MARKET', '#f2efe4', '#1d5b78', 0], ['OCEANIA HOTEL', '#1b2a41', '#e9d9a6', 0], ['FLAMINGO NAILS', '#2a1630', '#ff6fb5', 1], ['KEYS DINER', '#cf3b3b', '#ffffff', 0],
  ['SALT & LIME', '#2f6f56', '#e9f7c2', 0], ['GATOR TIRE & AUTO', '#1e3a24', '#ffd23c', 0], ['VICE BEACH WEAR', '#17b9c5', '#fff', 0], ['HARBOR SAVINGS', '#243c5a', '#d8e4ef', 0],
  ['PORTSIDE FREIGHT', '#d9a21f', '#1b1b1b', 0], ['COASTLINE LOGISTICS', '#3a4750', '#f1c40f', 0], ['MANGO PIZZA', '#f08a24', '#fff7e0', 0], ['LUCKY PELICAN', '#101b2e', '#46e6e0', 1]
];
export function paintSignAtlas(g, ge, W = 1024, H = 256) {
  const cw = W / 4, ch = H / 4;
  ge.fillStyle = '#000'; ge.fillRect(0, 0, W, H);
  BRANDS.forEach(([name, bg, fg, neon], i) => {
    const x = (i % 4) * cw, y = Math.floor(i / 4) * ch;
    g.fillStyle = bg; g.fillRect(x, y, cw, ch);
    g.strokeStyle = rgb(0, 0, 0, .45); g.lineWidth = 3; g.strokeRect(x + 2, y + 2, cw - 4, ch - 4);
    let size = ch * .52; g.font = `800 ${size}px "Arial Narrow", Arial, sans-serif`;
    const maxW = cw - 22, m = g.measureText(name).width; if (m > maxW) { size *= maxW / m; g.font = `800 ${size}px "Arial Narrow", Arial, sans-serif`; }
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = fg; g.fillText(name, x + cw / 2, y + ch / 2 + 1);
    ge.font = g.font; ge.textAlign = 'center'; ge.textBaseline = 'middle';
    if (neon) { ge.shadowColor = fg; ge.shadowBlur = 8; ge.fillStyle = fg; ge.fillText(name, x + cw / 2, y + ch / 2 + 1); ge.shadowBlur = 0; }
    else { ge.fillStyle = rgb(255, 255, 255, .22); ge.fillText(name, x + cw / 2, y + ch / 2 + 1); }   // backlit lettering
  });
}

/* ---- normal maps from height functions ---- */
function heightToNormal(g, S, h, strength) {
  const img = g.createImageData(S, S), w = x => (x + S) % S;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const dx = (h[y * S + w(x + 1)] - h[y * S + w(x - 1)]) * strength, dy = (h[w(y + 1) * S + x] - h[w(y - 1) * S + x]) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * S + x) * 4;
    img.data[i] = (-dx / l * 0.5 + 0.5) * 255; img.data[i + 1] = (dy / l * 0.5 + 0.5) * 255; img.data[i + 2] = (1 / l * 0.5 + 0.5) * 255; img.data[i + 3] = 255;
  }
  g.putImageData(img, 0, 0);
}
function noiseField(S, seed, octaves) {
  const R = rng(seed), h = new Float32Array(S * S);
  for (const [freq, amp] of octaves) {
    const lat = new Float32Array(freq * freq).map(() => R());
    const at = (i, j) => lat[((j % freq) + freq) % freq * freq + ((i % freq) + freq) % freq];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const fx = x / S * freq, fy = y / S * freq, ix = Math.floor(fx), iy = Math.floor(fy);
      let tx = fx - ix, ty = fy - iy; tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      h[y * S + x] += ((at(ix, iy) * (1 - tx) + at(ix + 1, iy) * tx) * (1 - ty) + (at(ix, iy + 1) * (1 - tx) + at(ix + 1, iy + 1) * tx) * ty) * amp;
    }
  }
  return h;
}
/* kind: 'stucco' (fine plaster grain) | 'brick' (courses + mortar) | 'corrugated' (vertical ribs) */
export function paintFacadeNormal(kind, g, S = 256) {
  let h;
  if (kind === 'stucco') h = noiseField(S, 31, [[32, 1], [64, .7], [128, .45]]);
  else if (kind === 'corrugated') { h = new Float32Array(S * S); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) h[y * S + x] = Math.sin(x / 4 * Math.PI * 2) * .5; }
  else {
    const { rows, bh, bw } = brickCourses(S), n = noiseField(S, 77, [[64, .4], [128, .3]]);
    h = new Float32Array(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const r = Math.floor(y / bh), xx = (x - (r % 2) * bw / 2 + S) % S, inMortar = (y % bh) < 1.5 || (xx % bw) < 1.5;
      h[y * S + x] = (inMortar ? 0 : 1) + n[y * S + x] * .3;
    }
  }
  heightToNormal(g, S, h, kind === 'corrugated' ? 1.6 : kind === 'brick' ? 1.1 : 0.9);
}

/* ---------- THREE wrappers ---------- */

export function createTextures(THREE, { anisotropy = 4, mobile = false } = {}) {
  const make = (w, h, paint, { srgb = true, repeat = true } = {}) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    paint(c.getContext('2d'), w, h);
    const t = new THREE.CanvasTexture(c);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.anisotropy = anisotropy;
    return t;
  };
  const fs = mobile ? 192 : 256;
  const roadW = { minor: 5, street: 7, main: 10, highway: 15, plain: 7 };
  const gs = mobile ? 256 : 512;
  const FAC = [['glass', 'glass', 0], ['deco', 'deco', 0], ['deco2', 'deco', 1], ['resid', 'resid', 0], ['resid2', 'resid', 1], ['indus', 'indus', 0], ['brick', 'brick', 0], ['stone', 'stone', 0]];
  const facade = {}, facadeEm = {};
  for (const [name, style, variant] of FAC) {
    facade[name] = make(fs, fs, g => paintFacade(style, g, fs, { variant }));
    if (style !== 'indus') facadeEm[name] = make(fs, fs, g => paintFacadeEmissive(style, g, fs));
  }
  const atlasCanvas = document.createElement('canvas'), atlasEm = document.createElement('canvas');
  atlasCanvas.width = atlasEm.width = 1024; atlasCanvas.height = atlasEm.height = 256;
  paintSignAtlas(atlasCanvas.getContext('2d'), atlasEm.getContext('2d'));
  const atlas = new THREE.CanvasTexture(atlasCanvas), atlasE = new THREE.CanvasTexture(atlasEm);
  atlas.colorSpace = atlasE.colorSpace = THREE.SRGBColorSpace; atlas.anisotropy = anisotropy;
  return {
    facade, facadeEmissive: facadeEm,
    normal: { stucco: make(fs, fs, g => paintFacadeNormal('stucco', g, fs), { srgb: false }), brick: make(fs, fs, g => paintFacadeNormal('brick', g, fs), { srgb: false }), corrugated: make(fs, fs, g => paintFacadeNormal('corrugated', g, fs), { srgb: false }) },
    shop: make(512, 128, g => paintShop(g, 512, 128)), shopEmissive: make(512, 128, g => paintShopEmissive(g, 512, 128)),
    signs: atlas, signsEmissive: atlasE,
    road: Object.fromEntries(Object.entries(roadW).map(([k, w]) => [k, make(256, 256, g => paintRoad(k, g, 256, 256, w))])),
    sidewalk: make(256, 256, g => paintSidewalk(g, 256)),
    grass: make(gs, gs, g => paintGround(g, gs, [92, 118, 70], [26, 30, 18], 11, 2500)),
    sand: make(gs, gs, g => paintGround(g, gs, [208, 190, 150], [18, 18, 16], 12)),
    concrete: make(gs, gs, g => paintGround(g, gs, [150, 150, 142], [14, 14, 14], 13)),
    waterNormal: make(256, 256, g => paintWaterNormal(g, 256), { srgb: false }),
    roadWidths: roadW
  };
}
