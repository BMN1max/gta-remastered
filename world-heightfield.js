import { createTerrainTile } from './world-terrain.js';

const FORMAT = 'bmn-heightfield-v1';

/**
 * Validate a quantised-independent, row-major elevation tile payload.
 * Heights are metres in a declared vertical datum; x/z are projected world metres.
 */
export function validateHeightfieldTile(payload, expected = {}) {
  if (!payload || payload.format !== FORMAT || payload.version !== 1) {
    throw new TypeError('Unsupported heightfield tile format');
  }
  if (!Number.isFinite(payload.tileSize) || payload.tileSize <= 0 ||
      !Number.isInteger(payload.segmentsX) || payload.segmentsX < 1 ||
      !Number.isInteger(payload.segmentsZ) || payload.segmentsZ < 1) {
    throw new TypeError('Heightfield tile has invalid dimensions');
  }
  if (payload.coordinateSystem !== 'projected-metres-xz' ||
      payload.units !== 'metres' ||
      typeof payload.verticalDatum !== 'string' || !payload.verticalDatum.trim()) {
    throw new TypeError('Heightfield tile must declare projected metre coordinates and a vertical datum');
  }
  if (!Number.isInteger(payload.gx) || !Number.isInteger(payload.gz) ||
      !Number.isFinite(payload.x) || !Number.isFinite(payload.z)) {
    throw new TypeError('Heightfield tile needs integer grid coordinates and finite world position');
  }
  if (expected.tileSize !== undefined && payload.tileSize !== expected.tileSize) {
    throw new RangeError('Heightfield tile size does not match manifest');
  }
  if (expected.gx !== undefined && payload.gx !== expected.gx) {
    throw new RangeError('Heightfield tile gx does not match manifest');
  }
  if (expected.gz !== undefined && payload.gz !== expected.gz) {
    throw new RangeError('Heightfield tile gz does not match manifest');
  }
  if (expected.x !== undefined && payload.x !== expected.x) {
    throw new RangeError('Heightfield tile x does not match manifest');
  }
  if (expected.z !== undefined && payload.z !== expected.z) {
    throw new RangeError('Heightfield tile z does not match manifest');
  }
  const expectedCount = (payload.segmentsX + 1) * (payload.segmentsZ + 1);
  if (!Array.isArray(payload.heights) && !ArrayBuffer.isView(payload.heights)) {
    throw new TypeError('Heightfield samples must be an array or typed array');
  }
  if (payload.heights.length !== expectedCount) {
    throw new RangeError('Heightfield sample count does not match its grid dimensions');
  }
  let minElevation = Infinity;
  let maxElevation = -Infinity;
  for (const height of payload.heights) {
    if (!Number.isFinite(height)) throw new TypeError('Heightfield contains a non-finite elevation');
    minElevation = Math.min(minElevation, height);
    maxElevation = Math.max(maxElevation, height);
  }
  return Object.freeze({
    format: FORMAT,
    version: 1,
    tileSize: payload.tileSize,
    segmentsX: payload.segmentsX,
    segmentsZ: payload.segmentsZ,
    gx: payload.gx,
    gz: payload.gz,
    x: payload.x,
    z: payload.z,
    verticalDatum: payload.verticalDatum,
    units: 'metres',
    coordinateSystem: 'projected-metres-xz',
    heights: payload.heights,
    minElevation,
    maxElevation
  });
}

export function buildHeightfieldTile(THREE, payload, options = {}) {
  const tile = validateHeightfieldTile(payload, options.expected || {});
  return createTerrainTile({
    THREE,
    heights: tile.heights,
    segmentsX: tile.segmentsX,
    segmentsZ: tile.segmentsZ,
    tileSize: tile.tileSize,
    worldX: tile.x,
    worldZ: tile.z,
    seaLevel: options.seaLevel ?? 0,
    sandBand: options.sandBand ?? 2.2,
    rockSlope: options.rockSlope ?? 0.62,
    material: options.material
  });
}

export { FORMAT as HEIGHTFIELD_FORMAT };
