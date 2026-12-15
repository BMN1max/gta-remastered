/* GTA Remastered — vehicle dimensions in metres (data only, so they can be validated without WebGL).
   Sedan: ~4.55 x 2.0 x 1.5 m on 0.33 m-radius wheels, i.e. a normal family car next to a 1.8 m person. */
export const WHEEL = { radius: 0.33, width: 0.22, hubRadius: 0.16, centreY: 0.33, track: 0.90, axle: 1.48 };
// [width, height, depth, x, y(centre), z, material]
export const SEDAN_PARTS = [
  [2.0, 0.68, 4.55, 0, 0.54, 0, 'paint'],        // lower body (0.20 m ground clearance, top edge at 0.88 m under the windows)
  [1.88, 0.26, 1.2, 0, 0.88, 1.56, 'paint'],     // hood
  [1.88, 0.22, 1.0, 0, 0.84, -1.72, 'paint'],    // rear deck
  [1.62, 0.58, 2.05, 0, 1.17, -0.12, 'window'],  // greenhouse
  [1.70, 0.09, 2.12, 0, 1.51, -0.12, 'trim'],    // roof
  [1.88, 0.11, 0.12, 0, 0.42, 2.29, 'chrome'],    // front bumper
  [1.88, 0.11, 0.12, 0, 0.42, -2.29, 'chrome']    // rear bumper
];
export const SEDAN_SIDE_PARTS = [               // mirrored left/right: [w,h,d,x,y,z,mat]
  [0.07, 0.5, 1.92, 0.84, 1.17, -0.12, 'trim'],
  [0.06, 0.44, 0.84, 0.88, 1.18, -0.68, 'glass'],
  [0.06, 0.44, 0.82, 0.88, 1.18, 0.48, 'glass'],
  [0.38, 0.17, 0.08, 0.66, 0.74, 2.3, 'headlight'],
  [0.38, 0.17, 0.08, 0.66, 0.73, -2.3, 'taillight']
];

export function sedanBounds() {
  const all = [...SEDAN_PARTS, ...SEDAN_SIDE_PARTS.flatMap(p => [p, [p[0], p[1], p[2], -p[3], p[4], p[5], p[6]]])];
  let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  for (const [w, h, d, x, y, z] of all) { const c = [x, y, z], s = [w, h, d]; for (let i = 0; i < 3; i++) { lo[i] = Math.min(lo[i], c[i] - s[i] / 2); hi[i] = Math.max(hi[i], c[i] + s[i] / 2); } }
  const bodyBottom = Math.min(...[...SEDAN_PARTS, ...SEDAN_SIDE_PARTS].map(p => p[4] - p[1] / 2));
  const wheelTop = WHEEL.centreY + WHEEL.radius, wheelX = WHEEL.track + WHEEL.width / 2;
  lo[1] = Math.min(lo[1], 0); hi[0] = Math.max(hi[0], wheelX); lo[0] = Math.min(lo[0], -wheelX);
  return { width: hi[0] - lo[0], height: Math.max(hi[1], wheelTop) - lo[1], length: hi[2] - lo[2], groundClearance: bodyBottom, minY: lo[1] };
}
