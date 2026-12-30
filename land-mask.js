/* BMN DRIVE — land/water mask (pure JS, unit-tested).
   Rasterises the coastline polygons ONCE (even-odd scanline fill, so lakes/holes work) into a coarse bitmap.
   Lookups are O(1), so roads can be classified land/water without point-in-polygon against huge coastlines. */

export function createLandMask(rings, cell = 6, margin = 20) {
  let minX = 1e18, maxX = -1e18, minZ = 1e18, maxZ = -1e18;
  for (const ring of rings) for (const p of ring) { minX = Math.min(minX, p[0]); maxX = Math.max(maxX, p[0]); minZ = Math.min(minZ, p[1]); maxZ = Math.max(maxZ, p[1]); }
  if (!(maxX > minX && maxZ > minZ)) return emptyMask();
  minX -= margin; minZ -= margin; maxX += margin; maxZ += margin;
  const W = Math.ceil((maxX - minX) / cell), H = Math.ceil((maxZ - minZ) / cell), rows = Array.from({ length: H }, () => []);
  for (const ring of rings) {
    for (let i = 0, n = ring.length; i < n; i++) {
      const a = ring[i], b = ring[(i + 1) % n]; if (a[1] === b[1]) continue;
      const z0 = Math.min(a[1], b[1]), z1 = Math.max(a[1], b[1]);
      const r0 = Math.max(0, Math.ceil((z0 - minZ) / cell - 0.5)), r1 = Math.min(H - 1, Math.ceil((z1 - minZ) / cell - 0.5) - 1);
      for (let r = r0; r <= r1; r++) { const zc = minZ + (r + 0.5) * cell; if (zc < z0 || zc >= z1) continue; rows[r].push(a[0] + (zc - a[1]) * (b[0] - a[0]) / (b[1] - a[1])); }
    }
  }
  const mask = new Uint8Array(W * H);
  for (let r = 0; r < H; r++) {
    const xs = rows[r].sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const c0 = Math.max(0, Math.ceil((xs[k] - minX) / cell - 0.5)), c1 = Math.min(W - 1, Math.ceil((xs[k + 1] - minX) / cell - 0.5) - 1);
      for (let c = c0; c <= c1; c++) mask[r * W + c] = 1;
    }
  }
  const inside = (x, z) => x >= minX && x < maxX && z >= minZ && z < maxZ;
  const at = (x, z) => mask[Math.floor((z - minZ) / cell) * W + Math.floor((x - minX) / cell)];
  let land = 0; for (let i = 0; i < mask.length; i++) land += mask[i];
  return {
    W, H, cell, bounds: { minX, maxX, minZ, maxZ }, landFraction: land / mask.length,
    isLand: (x, z) => inside(x, z) && at(x, z) === 1,
    /* Water only if this cell AND its 8 neighbours are water: absorbs coastline simplification error so a causeway
       at the shore is not mistaken for a bridge. Outside the mapped area nothing is water (no phantom bridges). */
    isWaterStrict(x, z) {
      if (!inside(x, z)) return false;
      for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) { const px = x + dx * cell, pz = z + dz * cell; if (inside(px, pz) && at(px, pz) === 1) return false; }
      return true;
    }
  };
}
const emptyMask = () => ({ W: 0, H: 0, cell: 1, bounds: null, landFraction: 0, isLand: () => true, isWaterStrict: () => false });
