#!/usr/bin/env node
/* Convert an ESRI ASCII elevation grid into seam-aligned BMN heightfield tiles.
 *
 * The ASCII grid is sampled at cell centres. worldOriginX is the projected X
 * coordinate of the raster's western edge; worldNorthZ is the projected Z
 * coordinate of its northern edge (Z increases southward in this pipeline).
 * Adjacent tiles evaluate the same shared boundary coordinates, so their edge
 * samples are bit-for-bit identical.
 */

import { readFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

export function parseAsciiGrid(source) {
  const lines = String(source).trim().split(/\r?\n/);
  const header = {};
  let cursor = 0;
  while (cursor < lines.length && Object.keys(header).length < 6) {
    const match = lines[cursor].trim().match(/^(ncols|nrows|xllcorner|yllcorner|cellsize|NODATA_value)\s+(-?\d+(?:\.\d+)?(?:e[+-]?\d+)?)$/i);
    if (!match) break;
    header[match[1].toLowerCase()] = Number(match[2]);
    cursor++;
  }
  const required = ['ncols','nrows','xllcorner','yllcorner','cellsize','nodata_value'];
  if (required.some(key => !Number.isFinite(header[key])) ||
      !Number.isInteger(header.ncols) || !Number.isInteger(header.nrows) ||
      header.ncols < 2 || header.nrows < 2 || header.cellsize <= 0) {
    throw new TypeError('Invalid ESRI ASCII grid header');
  }
  const values = lines.slice(cursor).join(' ').trim().split(/\s+/).map(Number);
  if (values.length !== header.ncols * header.nrows || values.some(v => !Number.isFinite(v))) {
    throw new RangeError('ASCII grid sample count or numeric values are invalid');
  }
  return Object.freeze({ ...header, values });
}

function sampleBilinear(grid, x, row) {
  const cx = Math.max(0, Math.min(grid.ncols - 1, x));
  const rz = Math.max(0, Math.min(grid.nrows - 1, row));
  const x0 = Math.floor(cx), z0 = Math.floor(rz);
  const x1 = Math.min(grid.ncols - 1, x0 + 1);
  const z1 = Math.min(grid.nrows - 1, z0 + 1);
  const tx = cx - x0, tz = rz - z0;
  const samples = [
    grid.values[z0 * grid.ncols + x0],
    grid.values[z0 * grid.ncols + x1],
    grid.values[z1 * grid.ncols + x0],
    grid.values[z1 * grid.ncols + x1]
  ];
  if (samples.some(value => value === grid.nodata_value)) {
    throw new RangeError('Elevation tile intersects NODATA; fill or mask the source raster before tiling');
  }
  const north = samples[0] + (samples[1] - samples[0]) * tx;
  const south = samples[2] + (samples[3] - samples[2]) * tx;
  return north + (south - north) * tz;
}

export function buildHeightfieldTiles(grid, options = {}) {
  const {
    tileSize = 512, segmentsPerTile, worldOriginX, worldNorthZ,
    minGX, maxGX, minGZ, maxGZ, verticalDatum
  } = options;
  if (!Number.isFinite(tileSize) || tileSize <= 0 ||
      !Number.isInteger(segmentsPerTile) || segmentsPerTile < 1 ||
      !Number.isFinite(worldOriginX) || !Number.isFinite(worldNorthZ) ||
      ![minGX,maxGX,minGZ,maxGZ].every(Number.isInteger) ||
      minGX > maxGX || minGZ > maxGZ ||
      typeof verticalDatum !== 'string' || !verticalDatum.trim()) {
    throw new TypeError('Provide tile size, segments, projected raster origin, integer tile bounds and vertical datum');
  }
  const spacing = tileSize / segmentsPerTile;
  if (Math.abs(spacing - grid.cellsize) > 1e-7) {
    throw new RangeError('Tile sample spacing must exactly match the source raster cell size');
  }
  const west = worldOriginX;
  const east = west + (grid.ncols - 1) * grid.cellsize;
  const north = worldNorthZ;
  const south = north - (grid.nrows - 1) * grid.cellsize;
  const tiles = [];
  for (let gz = minGZ; gz <= maxGZ; gz++) {
    for (let gx = minGX; gx <= maxGX; gx++) {
      const x = gx * tileSize;
      const z = gz * tileSize;
      const xEnd = x + tileSize;
      const zEnd = z + tileSize;
      if (x < west - 1e-7 || xEnd > east + 1e-7 ||
          z < south - 1e-7 || zEnd > north + 1e-7) {
        throw new RangeError('Requested tile lies outside the source elevation grid');
      }
      const heights = [];
      for (let row = 0; row <= segmentsPerTile; row++) {
        const worldZ = z + row * spacing;
        const sourceRow = (north - worldZ) / grid.cellsize - 0.5;
        for (let col = 0; col <= segmentsPerTile; col++) {
          const worldX = x + col * spacing;
          const sourceCol = (worldX - west) / grid.cellsize - 0.5;
          heights.push(sampleBilinear(grid, sourceCol, sourceRow));
        }
      }
      tiles.push({
        format: 'bmn-heightfield-v1', version: 1,
        tileSize, segmentsX: segmentsPerTile, segmentsZ: segmentsPerTile,
        gx, gz, x, z, coordinateSystem: 'projected-metres-xz',
        units: 'metres', verticalDatum, heights
      });
    }
  }
  return {
    format: 'bmn-heightfield-manifest-v1', version: 1, tileSize,
    segmentsPerTile, sampleSpacing: spacing, verticalDatum,
    coordinateSystem: 'projected-metres-xz',
    tiles: tiles.map(tile => ({ id: tile.gx + ',' + tile.gz, gx: tile.gx, gz: tile.gz,
      x: tile.x, z: tile.z, file: tile.gx + '_' + tile.gz + '.json' })),
    payloads: tiles
  };
}

async function main() {
  const [input, configPath, outputDir] = process.argv.slice(2);
  if (!input || !configPath || !outputDir) {
    throw new Error('Usage: node tools/build-heightfield-tiles.mjs source.asc config.json output-directory');
  }
  const [ascii, configText] = await Promise.all([
    readFile(input, 'utf8'), readFile(configPath, 'utf8')
  ]);
  const grid = parseAsciiGrid(ascii);
  const result = buildHeightfieldTiles(grid, JSON.parse(configText));
  await mkdir(outputDir, { recursive: true });
  for (const tile of result.payloads) {
    const filename = tile.gx + '_' + tile.gz + '.json';
    await writeFile(path.join(outputDir, filename), JSON.stringify({ ...tile, heights: Array.from(tile.heights) }));
  }
  const { payloads, ...manifest } = result;
  await writeFile(path.join(outputDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
  process.stdout.write('Wrote ' + payloads.length + ' seam-aligned heightfield tiles.\n');
}

if (process.argv[1] && import.meta.url === new URL('file://' + path.resolve(process.argv[1])).href) {
  main().catch(error => { process.stderr.write(error.message + '\n'); process.exitCode = 1; });
}
