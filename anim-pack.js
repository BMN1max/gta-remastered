/* GTA Remastered — compact animation pack format (pure JS, shared by build tool, runtime and tests).

   Source clips (Quaternius UAL, CC0) are stored ONCE in the skeleton's own space, then retargeted at load
   time to each character. Layout per clip (little-endian), `bones` = manifest.skeleton.length:
     for each bone: u16 mode (1 = constant, 2 = animated) + int16 x4 (constant) or int16 x4 * keys (animated)
     u16 pelvisMode (0 none, 2 animated) + float32 x3 * keys                (pelvis translation, rest-relative)
   Timing is implicit: key i is at i / fps. Quaternions are quantised to int16 (error < 4e-5). */

export const FORMAT_VERSION = 1;
const Q = 32767;

export function encodeClip(clip, boneCount) {
  const n = clip.keys;
  let size = 0;
  for (let b = 0; b < boneCount; b++) size += 2 + 8 * (clip.bones[b].constant ? 1 : n);
  size += 2 + (clip.pelvisT ? 12 * n : 0);
  const buf = new ArrayBuffer(size), dv = new DataView(buf);
  let o = 0;
  for (let b = 0; b < boneCount; b++) {
    const tr = clip.bones[b], quats = tr.constant ? tr.q.subarray(0, 4) : tr.q;
    dv.setUint16(o, tr.constant ? 1 : 2, true); o += 2;
    for (let i = 0; i < quats.length; i++) { dv.setInt16(o, Math.round(Math.max(-1, Math.min(1, quats[i])) * Q), true); o += 2; }
  }
  dv.setUint16(o, clip.pelvisT ? 2 : 0, true); o += 2;
  if (clip.pelvisT) for (let i = 0; i < clip.pelvisT.length; i++) { dv.setFloat32(o, clip.pelvisT[i], true); o += 4; }
  return new Uint8Array(buf);
}

/* bytes: Uint8Array view of exactly one clip. Returns { keys, bones:[{constant,q}], pelvisT }. */
export function decodeClip(bytes, boneCount, keys) {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let o = 0; const bones = [];
  for (let b = 0; b < boneCount; b++) {
    const mode = dv.getUint16(o, true); o += 2;
    if (mode !== 1 && mode !== 2) throw new Error(`corrupt clip: bad mode ${mode} at bone ${b}`);
    const count = mode === 1 ? 1 : keys, q = new Float32Array(count * 4);
    for (let k = 0; k < count; k++) {
      let x = dv.getInt16(o, true) / Q, y = dv.getInt16(o + 2, true) / Q, z = dv.getInt16(o + 4, true) / Q, w = dv.getInt16(o + 6, true) / Q; o += 8;
      const l = Math.hypot(x, y, z, w) || 1; q[k * 4] = x / l; q[k * 4 + 1] = y / l; q[k * 4 + 2] = z / l; q[k * 4 + 3] = w / l;
    }
    bones.push({ constant: mode === 1, q });
  }
  const pm = dv.getUint16(o, true); o += 2;
  let pelvisT = null;
  if (pm === 2) { pelvisT = new Float32Array(keys * 3); for (let i = 0; i < pelvisT.length; i++) { pelvisT[i] = dv.getFloat32(o, true); o += 4; } }
  if (o !== bytes.byteLength) throw new Error(`corrupt clip: consumed ${o} of ${bytes.byteLength} bytes`);
  return { keys, bones, pelvisT };
}
