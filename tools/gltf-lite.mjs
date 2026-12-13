/* Minimal binary-glTF reader (no dependencies): JSON chunk + accessor decoding. Used by the animation build/validation tools. */
import fs from 'node:fs';
const COMP = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
const NCOMP = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export function loadGlb(file) {
  const buf = fs.readFileSync(file);
  if (buf.toString('latin1', 0, 4) !== 'glTF') throw new Error('not a GLB: ' + file);
  let off = 12, json = null, bin = null;
  while (off < buf.length) {
    const len = buf.readUInt32LE(off), type = buf.toString('latin1', off + 4, off + 8);
    const data = buf.subarray(off + 8, off + 8 + len);
    if (type === 'JSON') json = JSON.parse(data.toString('utf8')); else if (type.startsWith('BIN')) bin = data;
    off += 8 + len;
  }
  return { json, bin, accessor: i => readAccessor(json, bin, i) };
}

export function readAccessor(json, bin, i) {
  const a = json.accessors[i], bv = json.bufferViews[a.bufferView], n = NCOMP[a.type], T = COMP[a.componentType];
  const start = (bv.byteOffset || 0) + (a.byteOffset || 0), stride = bv.byteStride || n * T.BYTES_PER_ELEMENT;
  const out = new T(a.count * n);
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const get = { 5126: 'getFloat32', 5122: 'getInt16', 5123: 'getUint16', 5120: 'getInt8', 5121: 'getUint8', 5125: 'getUint32' }[a.componentType];
  for (let k = 0; k < a.count; k++) for (let c = 0; c < n; c++) out[k * n + c] = dv[get](start + k * stride + c * T.BYTES_PER_ELEMENT, true);
  if (a.normalized) { const d = { 5122: 32767, 5120: 127, 5123: 65535, 5121: 255 }[a.componentType]; const f = new Float32Array(out.length); for (let k = 0; k < out.length; k++) f[k] = Math.max(out[k] / d, -1); return f; }
  return out;
}

/* Skeleton description from the first skin: joint names, parent index (-1 for root), rest local TRS. */
export function skeletonOf(json) {
  const skin = json.skins[0], idx = new Map(skin.joints.map((n, i) => [n, i]));
  const parentNode = new Map();
  json.nodes.forEach((n, i) => (n.children || []).forEach(c => parentNode.set(c, i)));
  return skin.joints.map(nodeIndex => {
    const n = json.nodes[nodeIndex]; let p = parentNode.get(nodeIndex);
    while (p !== undefined && !idx.has(p)) p = parentNode.get(p);
    return { name: n.name, parent: p === undefined ? -1 : idx.get(p), t: n.translation || [0, 0, 0], q: n.rotation || [0, 0, 0, 1] };
  });
}
