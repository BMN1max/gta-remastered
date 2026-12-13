/* GTA Remastered — humanoid retargeting between two skeletons with identical bone names (pure JS, unit-tested).

   Why not just bind the clip by name? The Marrow characters share all 65 UAL joint names, but their rest
   rotations differ by up to ~23° and bone lengths by up to ~36 %. We therefore:
     1. drop every per-bone translation track except pelvis (applying UAL's bone offsets would stretch limbs),
     2. retarget rotations in WORLD space: the swing a bone makes relative to its own rest pose is transplanted
        onto the target's rest pose, then converted back to target-local rotations,
     3. scale the pelvis translation by the hip-height ratio so the stride and bob match the target's size. */

export const qmul = (a, b) => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]];
export const qinv = q => [-q[0], -q[1], -q[2], q[3]];
export const qnorm = q => { const l = Math.hypot(q[0], q[1], q[2], q[3]) || 1; return [q[0] / l, q[1] / l, q[2] / l, q[3] / l]; };
export const qang = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])));
export const qrot = (q, v) => { const r = qmul(qmul(q, [v[0], v[1], v[2], 0]), qinv(q)); return [r[0], r[1], r[2]]; };

/* skel: [{name, parent, t:[3], q:[4]}] parents precede children. */
export function restWorld(skel) {
  const W = [], P = [];
  skel.forEach((b, i) => {
    if (b.parent < 0) { W[i] = qnorm(b.q); P[i] = [...b.t]; return; }
    W[i] = qnorm(qmul(W[b.parent], b.q));
    const r = qrot(W[b.parent], b.t); P[i] = [P[b.parent][0] + r[0], P[b.parent][1] + r[1], P[b.parent][2] + r[2]];
  });
  return { W, P };
}

/* World-space position of the bone `name` at rest (used for hip-height ratio). */
export const restPosition = (skel, name) => restWorld(skel).P[skel.findIndex(b => b.name === name)];

const same = (a, b) => a.length === b.length && a.every((n, i) => n === b[i]);
export function skeletonsMatch(a, b) { return same(a.map(x => x.name), b.map(x => x.name)) && same(a.map(x => x.parent), b.map(x => x.parent)); }

/* clip: decoded { keys, bones:[{constant,q}], pelvisT } in the SOURCE skeleton's local space.
   Returns the same structure for the target (all bones expanded per key; constants re-detected). */
/* Forward kinematics for one frame. clip.pelvisT (if present) overrides the pelvis rest translation. */
export function pose(skel, clip, f) {
  const W = [], P = [];
  skel.forEach((b, i) => {
    const tr = clip.bones[i], o = (tr.constant ? 0 : f) * 4, ql = [tr.q[o], tr.q[o + 1], tr.q[o + 2], tr.q[o + 3]];
    let t = b.t; if (b.name === 'pelvis' && clip.pelvisT) t = [clip.pelvisT[f * 3], clip.pelvisT[f * 3 + 1], clip.pelvisT[f * 3 + 2]];
    if (b.parent < 0) { W[i] = qnorm(ql); P[i] = [...t]; return; }
    W[i] = qnorm(qmul(W[b.parent], ql)); const r = qrot(W[b.parent], t); P[i] = [P[b.parent][0] + r[0], P[b.parent][1] + r[1], P[b.parent][2] + r[2]];
  });
  return { W, P };
}

/* Lowest ankle height above its rest height over the clip (metres): negative = foot sinks, positive = foot floats. */
export function footMin(skel, clip) {
  const ids = ['foot_l', 'foot_r'].map(n => skel.findIndex(b => b.name === n)), rest = restWorld(skel).P;
  let m = 1e9;
  for (let f = 0; f < clip.keys; f++) { const { P } = pose(skel, clip, f); for (const i of ids) m = Math.min(m, P[i][1] - rest[i][1]); }
  return m;
}

export function retargetClip(clip, srcSkel, tgtSkel, opts = {}) {
  if (!skeletonsMatch(srcSkel, tgtSkel)) throw new Error('skeleton mismatch: bone names or hierarchy differ — manual retargeting required');
  const n = clip.keys, B = srcSkel.length, eps = 1e-5;
  const rs = restWorld(srcSkel), rt = restWorld(tgtSkel);
  const out = Array.from({ length: B }, () => new Float32Array(n * 4));
  const Ws = new Array(B), Wt = new Array(B);
  for (let f = 0; f < n; f++) {
    for (let b = 0; b < B; b++) {
      const t = clip.bones[b], o = (t.constant ? 0 : f) * 4, ql = [t.q[o], t.q[o + 1], t.q[o + 2], t.q[o + 3]], p = srcSkel[b].parent;
      Ws[b] = p < 0 ? qnorm(ql) : qnorm(qmul(Ws[p], ql));
      const delta = qmul(Ws[b], qinv(rs.W[b]));                  // world-space swing relative to source rest
      Wt[b] = qnorm(qmul(delta, rt.W[b]));                      // same swing on the target's rest
      const local = p < 0 ? Wt[b] : qnorm(qmul(qinv(Wt[p]), Wt[b]));
      out[b].set(local, f * 4);
    }
  }
  // keep quaternions in one hemisphere per track (shortest-path slerp) and re-detect constants
  const bones = out.map(q => {
    for (let f = 1; f < n; f++) { const d = q[f * 4] * q[(f - 1) * 4] + q[f * 4 + 1] * q[(f - 1) * 4 + 1] + q[f * 4 + 2] * q[(f - 1) * 4 + 2] + q[f * 4 + 3] * q[(f - 1) * 4 + 3]; if (d < 0) for (let k = 0; k < 4; k++) q[f * 4 + k] = -q[f * 4 + k]; }
    let c = true; for (let i = 4; i < q.length && c; i++) if (Math.abs(q[i] - q[i % 4]) > eps) c = false;
    return c ? { constant: true, q: q.slice(0, 4) } : { constant: false, q };
  });
  let pelvisT = null;
  if (clip.pelvisT) {
    const pi = srcSkel.findIndex(b => b.name === 'pelvis');
    const ratio = opts.hipRatio ?? (restPosition(tgtSkel, 'pelvis')[1] || 1) / (restPosition(srcSkel, 'pelvis')[1] || 1);
    // translations are expressed in the pelvis parent's local frame, which is identical for both skeletons' roots
    pelvisT = new Float32Array(n * 3);
    for (let f = 0; f < n; f++) for (let d = 0; d < 3; d++) pelvisT[f * 3 + d] = tgtSkel[pi].t[d] + (clip.pelvisT[f * 3 + d] - srcSkel[pi].t[d]) * ratio;
  }
  const result = { keys: n, bones, pelvisT };
  // Ground contact: keep the lowest foot as close to the ground as in the source clip, despite different leg proportions.
  if (opts.groundFix && pelvisT) {
    const dy = footMin(srcSkel, clip) - footMin(tgtSkel, result);
    const pi = tgtSkel.findIndex(b => b.name === 'pelvis'), parentW = tgtSkel[pi].parent < 0 ? [0, 0, 0, 1] : rt.W[tgtSkel[pi].parent];
    const up = qrot(qinv(parentW), [0, dy, 0]);
    for (let f = 0; f < n; f++) for (let d = 0; d < 3; d++) pelvisT[f * 3 + d] += up[d];
    result.groundShiftCm = +(dy * 100).toFixed(2);
  }
  return result;
}
