/* GTA Remastered — elevation-driven terrain tile foundation.
   Consumes real, preprocessed elevation samples; it does not invent geography.
   Heights are metres above the chosen vertical datum, row-major from north/west. */

function smoothstep(a, b, value) {
  const t = Math.max(0, Math.min(1, (value - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function mixColor(a, b, t) {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t
  ];
}

const PALETTE = Object.freeze({
  sand: [0.76, 0.68, 0.49],
  grass: [0.25, 0.37, 0.20],
  rock: [0.39, 0.38, 0.34]
});

/**
 * Build one elevation-driven terrain mesh.
 * @param {object} options
 * @param {object} options.THREE Three.js namespace (injected to keep this module testable).
 * @param {ArrayLike<number>} options.heights (segmentsX+1)*(segmentsZ+1) elevation samples.
 * @param {number} options.segmentsX
 * @param {number} options.segmentsZ
 * @param {number} options.tileSize Metres per tile edge.
 * @param {number} [options.worldX=0] World-space west edge.
 * @param {number} [options.worldZ=0] World-space north edge.
 * @param {number} [options.seaLevel=0] Elevation at the local sea datum.
 * @param {number} [options.sandBand=2.2] Vertical sand transition above sea level.
 * @param {number} [options.rockSlope=0.62] Slope (rise/run) at which rock dominates.
 * @param {object} [options.material] Optional shared terrain material.
 */
export function createTerrainTile(options = {}) {
  const {
    THREE, heights, segmentsX, segmentsZ, tileSize,
    worldX = 0, worldZ = 0, seaLevel = 0,
    sandBand = 2.2, rockSlope = 0.62, material
  } = options;

  if (!THREE?.BufferGeometry || !THREE?.Float32BufferAttribute || !THREE?.Mesh) {
    throw new TypeError('Terrain tile needs the Three.js BufferGeometry, Float32BufferAttribute and Mesh APIs');
  }
  if (!Number.isInteger(segmentsX) || segmentsX < 1 ||
      !Number.isInteger(segmentsZ) || segmentsZ < 1 ||
      !Number.isFinite(tileSize) || tileSize <= 0) {
    throw new RangeError('Terrain tile needs positive tileSize and positive integer segment counts');
  }
  const columns = segmentsX + 1;
  const rows = segmentsZ + 1;
  if (!heights || heights.length !== columns * rows) {
    throw new RangeError('Elevation sample count must equal (segmentsX + 1) * (segmentsZ + 1)');
  }
  let minElevation = Infinity;
  let maxElevation = -Infinity;
  for (let i = 0; i < heights.length; i++) {
    const value = heights[i];
    if (!Number.isFinite(value)) throw new TypeError('Elevation samples must all be finite numbers');
    minElevation = Math.min(minElevation, value);
    maxElevation = Math.max(maxElevation, value);
  }

  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];
  const dx = tileSize / segmentsX;
  const dz = tileSize / segmentsZ;
  const at = (x, z) => heights[z * columns + x];

  for (let z = 0; z <= segmentsZ; z++) {
    for (let x = 0; x <= segmentsX; x++) {
      const h = at(x, z);
      const left = at(Math.max(0, x - 1), z);
      const right = at(Math.min(segmentsX, x + 1), z);
      const north = at(x, Math.max(0, z - 1));
      const south = at(x, Math.min(segmentsZ, z + 1));
      const riseX = (right - left) / (x === 0 || x === segmentsX ? dx : 2 * dx);
      const riseZ = (south - north) / (z === 0 || z === segmentsZ ? dz : 2 * dz);
      const slope = Math.hypot(riseX, riseZ);

      // Low, gently sloping ground blends to sand; steep ground blends to exposed rock.
      const sand = (1 - smoothstep(seaLevel + 0.35, seaLevel + sandBand, h)) *
        (1 - smoothstep(0.10, 0.32, slope));
      const rock = smoothstep(rockSlope * 0.72, rockSlope * 1.18, slope);
      const base = mixColor(PALETTE.grass, PALETTE.sand, sand);
      const color = mixColor(base, PALETTE.rock, rock);

      positions.push(x * dx, h, z * dz);
      uvs.push(x / segmentsX, z / segmentsZ);
      colors.push(color[0], color[1], color[2]);
    }
  }

  for (let z = 0; z < segmentsZ; z++) {
    for (let x = 0; x < segmentsX; x++) {
      const a = z * columns + x;
      const b = a + 1;
      const c = a + columns;
      const d = c + 1;
      indices.push(a, c, b, b, c, d);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();

  const terrainMaterial = material || new THREE.MeshStandardMaterial({
    color: 0xffffff, vertexColors: true, roughness: 0.96, metalness: 0
  });
  const mesh = new THREE.Mesh(geometry, terrainMaterial);
  mesh.position.set(worldX, 0, worldZ);
  mesh.userData = {
    ...(mesh.userData || {}),
    terrainTile: true,
    segmentsX,
    segmentsZ,
    tileSize,
    minElevation,
    maxElevation
  };
  return mesh;
}
