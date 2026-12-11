/* GTA Remastered — data-driven 3D Leonida world.
   Geography, land polygons, road centerlines, surface polygons and POIs
   are derived from the Open GTA 6 Map dataset (CC BY 4.0).
   Attribution: Open GTA 6 Map contributors; GTADB.ORG and contributors.
   https://github.com/fbritoferreira/gta6
   https://github.com/rolux/gtadb.org
*/
const DATA_ROOT = 'https://raw.githubusercontent.com/fbritoferreira/gta6/0ca313cea7669f199317cad818b9499f43aa8b26/public/data/';
const MAP_ORIGIN = { x: 503.9, y: 489.7 }; // Vice City map centre
const MAP_SCALE = 4.4;
const WORLD_LIMITS = { minX: -1370, maxX: 410, minZ: -1260, maxZ: 1240 };

const mapPoint = (p) => ({
  x: (p[0] - MAP_ORIGIN.x) * MAP_SCALE,
  z: (p[1] - MAP_ORIGIN.y) * MAP_SCALE
});
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const hash = (x, y) => {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
};
const distance2 = (a, b) => (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;

async function loadJson(name) {
  const response = await fetch(DATA_ROOT + name + '.json', { cache: 'force-cache' });
  if (!response.ok) throw new Error('Leonida map data unavailable: ' + name);
  return response.json();
}

function simplifyRing(ring, maxPoints = 1800) {
  if (!Array.isArray(ring) || ring.length < 3) return [];
  const step = Math.max(1, Math.ceil(ring.length / maxPoints));
  const result = [];
  for (let i = 0; i < ring.length; i += step) result.push(ring[i]);
  const last = ring[ring.length - 1];
  if (result[result.length - 1] !== last) result.push(last);
  return result;
}

function pathFromRing(THREE, ring) {
  const points = simplifyRing(ring);
  if (points.length < 3) return null;
  const path = new THREE.Path();
  points.forEach((p, i) => {
    const q = mapPoint(p);
    if (i === 0) path.moveTo(q.x, -q.z);
    else path.lineTo(q.x, -q.z);
  });
  path.closePath();
  return path;
}

function shapeFromPolygon(THREE, rings) {
  if (!Array.isArray(rings) || !rings.length) return null;
  const outer = pathFromRing(THREE, rings[0]);
  if (!outer) return null;
  const shape = new THREE.Shape(outer.getPoints(1));
  for (let i = 1; i < rings.length; i++) {
    const hole = pathFromRing(THREE, rings[i]);
    if (hole) shape.holes.push(hole);
  }
  return shape;
}

function mergeGeometries(THREE, geometries, colors = null) {
  const positions = [], normals = [], vertexColors = [], indices = [];
  let offset = 0;
  for (let gi = 0; gi < geometries.length; gi++) {
    const geometry = geometries[gi];
    const p = geometry.getAttribute('position');
    const n = geometry.getAttribute('normal');
    const color = colors ? colors[gi] : null;
    for (let i = 0; i < p.count; i++) {
      positions.push(p.getX(i), p.getY(i), p.getZ(i));
      if (n) normals.push(n.getX(i), n.getY(i), n.getZ(i));
      if (color) vertexColors.push(color.r, color.g, color.b);
    }
    const index = geometry.getIndex();
    if (index) {
      for (let i = 0; i < index.count; i++) indices.push(index.getX(i) + offset);
    } else {
      for (let i = 0; i < p.count; i++) indices.push(offset + i);
    }
    offset += p.count;
    geometry.dispose();
  }
  if (!positions.length) return null;
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (normals.length) merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  if (vertexColors.length) merged.setAttribute('color', new THREE.Float32BufferAttribute(vertexColors, 3));
  merged.setIndex(indices);
  if (!normals.length) merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

function addLand(THREE, scene, land) {
  const geometries = [];
  for (const polygon of land) {
    const shape = shapeFromPolygon(THREE, polygon);
    if (!shape) continue;
    const geometry = new THREE.ShapeGeometry(shape, 1);
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, 0.005, 0);
    geometries.push(geometry);
  }
  const geometry = mergeGeometries(THREE, geometries);
  if (!geometry) return;
  const material = new THREE.MeshStandardMaterial({
    color: 0x68775d, roughness: 1, metalness: 0, side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.receiveShadow = true;
  scene.add(mesh);
}

function addSurfaces(THREE, scene, surfaceFeatures) {
  const palette = {
    shallow: { color: 0x286b79, roughness: 0.28, metalness: 0.12, y: -0.035 },
    park: { color: 0x456c42, roughness: 0.96, metalness: 0, y: 0.025 },
    urban: { color: 0x77796a, roughness: 0.98, metalness: 0, y: 0.035 },
    paved: { color: 0x777b7b, roughness: 0.86, metalness: 0.02, y: 0.06 },
    sand: { color: 0xc6b18a, roughness: 0.98, metalness: 0, y: 0.045 }
  };
  const groups = {};
  for (const feature of surfaceFeatures) {
    const layer = feature.properties?.layer;
    if (!palette[layer] || layer === 'building') continue;
    const shape = shapeFromPolygon(THREE, feature.geometry?.coordinates);
    if (!shape) continue;
    const geometry = new THREE.ShapeGeometry(shape, 1);
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, palette[layer].y, 0);
    (groups[layer] ||= []).push(geometry);
  }
  for (const [layer, list] of Object.entries(groups)) {
    const geometry = mergeGeometries(THREE, list);
    if (!geometry) continue;
    const p = palette[layer];
    const material = new THREE.MeshStandardMaterial({
      color: p.color, roughness: p.roughness, metalness: p.metalness,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
}

function buildingHeight(x, y) {
  const r = hash(x, y);
  const vice = Math.sqrt(distance2([x, y], [503.9, 489.7]));
  const beach = Math.sqrt(distance2([x, y], [558.6, 485.3]));
  const port = Math.sqrt(distance2([x, y], [305.8, 379.8]));
  if (vice < 23) return 16 + r * 66;
  if (beach < 18) return 10 + r * 45;
  if (port < 15) return 6 + r * 26;
  return 3.2 + r * 13;
}

function addBuildings(THREE, scene, surfaceFeatures) {
  const geometries = [], colors = [];
  let accepted = 0;
  for (const feature of surfaceFeatures) {
    if (feature.properties?.layer !== 'building') continue;
    const rings = feature.geometry?.coordinates;
    const shape = shapeFromPolygon(THREE, rings);
    if (!shape) continue;
    const outer = rings?.[0];
    if (!outer?.length) continue;
    let cx = 0, cy = 0;
    for (const point of outer) { cx += point[0]; cy += point[1]; }
    cx /= outer.length; cy /= outer.length;
    const height = buildingHeight(cx, cy);
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth: height, bevelEnabled: false, steps: 1, curveSegments: 1
    });
    geometry.rotateX(-Math.PI / 2);
    geometry.translate(0, 0.08, 0);
    geometry.computeVertexNormals();
    geometries.push(geometry);
    const tint = 0.82 + hash(cx * 1.7, cy * 2.1) * 0.34;
    const color = new THREE.Color().setRGB(
      clamp(0.69 * tint, 0, 1),
      clamp(0.72 * tint, 0, 1),
      clamp(0.73 * tint, 0, 1)
    );
    colors.push(color);
    accepted++;
  }
  const geometry = mergeGeometries(THREE, geometries, colors);
  if (!geometry) return;
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff, roughness: 0.78, metalness: 0.08,
    vertexColors: true, side: THREE.DoubleSide
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  mesh.frustumCulled = true;
  scene.add(mesh);
  return accepted;
}

function addRoadNetwork(THREE, scene, roadFeatures) {
  const widths = { highway: 1.5, main: 1.08, street: 0.72, minor: 0.43 };
  const colors = {
    minor: 0x343a3d, street: 0x303639, main: 0x292f33, highway: 0x242a2e
  };
  const buckets = { minor: [], street: [], main: [], highway: [] };
  for (const feature of roadFeatures) {
    const kind = feature.properties?.kind || 'street';
    const bucket = buckets[kind] ? kind : 'street';
    let points = feature.geometry?.coordinates;
    if (!Array.isArray(points) || points.length < 2) continue;
    const step = points.length > 500 ? 3 : points.length > 220 ? 2 : 1;
    if (step > 1) points = points.filter((_, i) => i % step === 0 || i === points.length - 1);
    const half = widths[bucket] * MAP_SCALE * 0.5;
    const out = buckets[bucket];
    for (let i = 1; i < points.length; i++) {
      const a = mapPoint(points[i - 1]), b = mapPoint(points[i]);
      const dx = b.x - a.x, dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.04) continue;
      const nx = -dz / len * half, nz = dx / len * half;
      const y = bucket === 'highway' ? 0.145 : bucket === 'main' ? 0.135 : 0.125;
      out.push(
        a.x + nx, y, a.z + nz,
        a.x - nx, y, a.z - nz,
        b.x + nx, y, b.z + nz,
        b.x - nx, y, b.z - nz
      );
    }
  }
  for (const kind of ['minor', 'street', 'main', 'highway']) {
    const vertices = buckets[kind];
    if (!vertices.length) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
    const indices = [];
    for (let i = 0; i < vertices.length / 3; i += 4) {
      indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
    }
    geometry.setIndex(indices);
    geometry.computeVertexNormals();
    const material = new THREE.MeshStandardMaterial({
      color: colors[kind], roughness: 0.91, metalness: 0.025,
      side: THREE.DoubleSide
    });
    const mesh = new THREE.Mesh(geometry, material);
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
}

function addRegionLabel(THREE, scene, name, x, y) {
  const canvas = document.createElement('canvas');
  canvas.width = 768; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = 'rgba(8,18,22,.76)';
  ctx.strokeStyle = 'rgba(255,255,255,.48)';
  ctx.lineWidth = 3;
  const radius = 18;
  ctx.beginPath();
  ctx.roundRect(8, 8, 752, 112, radius);
  ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#f4f0e7';
  ctx.font = '700 43px Arial, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(name.toUpperCase(), 384, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture, transparent: true, depthWrite: false
  }));
  const p = mapPoint([x, y]);
  sprite.position.set(p.x, 35, p.z);
  sprite.scale.set(68, 11.3, 1);
  scene.add(sprite);
}

function nearestSpawn(roadFeatures) {
  const target = [503.9, 489.7];
  let best = null, bestD = Infinity;
  for (const feature of roadFeatures) {
    const kind = feature.properties?.kind;
    if (kind !== 'main' && kind !== 'street') continue;
    for (const point of feature.geometry?.coordinates || []) {
      const d = distance2(point, target);
      if (d < bestD) { bestD = d; best = point; }
    }
  }
  const point = best || target;
  const p = mapPoint(point);
  let yaw = 0;
  if (best) {
    for (const feature of roadFeatures) {
      const pts = feature.geometry?.coordinates || [];
      if ((feature.properties?.kind !== 'main' && feature.properties?.kind !== 'street') || pts.length < 2) continue;
      for (let i = 1; i < pts.length; i++) {
        if (pts[i] === best || (pts[i][0] === best[0] && pts[i][1] === best[1])) {
          const a = mapPoint(pts[i - 1]), b = mapPoint(pts[i]);
          yaw = Math.atan2(b.x - a.x, b.z - a.z);
          return { position: new THREE.Vector3(p.x, 0, p.z), yaw };
        }
      }
    }
  }
  return { position: new THREE.Vector3(p.x, 0, p.z), yaw };
}

export async function createLeonidaWorld(THREE, scene) {
  const [land, roads, surface, places, labels] = await Promise.all([
    loadJson('land'), loadJson('roads'), loadJson('surface'),
    loadJson('places'), loadJson('labels')
  ]);
  scene.background = new THREE.Color(0x9bb8c4);
  scene.fog = new THREE.FogExp2(0x9bb8c4, 0.00019);
  scene.add(new THREE.HemisphereLight(0xe4f0ff, 0x58624e, 1.8));
  const sun = new THREE.DirectionalLight(0xffe2c2, 2.7);
  sun.position.set(-800, 1300, 850);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -900; sun.shadow.camera.right = 900;
  sun.shadow.camera.top = 900; sun.shadow.camera.bottom = -900;
  sun.shadow.bias = -0.00025;
  scene.add(sun);

  const ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(6000, 6000),
    new THREE.MeshStandardMaterial({ color: 0x1d6278, roughness: 0.3, metalness: 0.14 })
  );
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = -0.22;
  ocean.receiveShadow = true;
  scene.add(ocean);

  addLand(THREE, scene, land);
  addSurfaces(THREE, scene, surface.features || []);
  const buildingCount = addBuildings(THREE, scene, surface.features || []);
  addRoadNetwork(THREE, scene, roads.features || []);

  const regions = [
    ['VICE CITY', 503.9, 489.7],
    ['LEONIDA KEYS', 437, 700.4],
    ['GRASSRIVERS', 358.9, 619.5],
    ['PORT GELLHORN', 305.8, 379.8],
    ['AMBROSIA', 415.8, 380.8],
    ['MOUNT KALAGA', 404.8, 312.9]
  ];
  for (const region of regions) addRegionLabel(THREE, scene, ...region);

  const spawn = nearestSpawn(roads.features || []);
  const carStart = spawn.position.clone().add(new THREE.Vector3(5.2, 0, 2.2));
  return {
    start: spawn.position,
    carStart,
    carYaw: spawn.yaw,
    counts: {
      roads: roads.features?.length || 0,
      buildings: buildingCount || 0,
      places: places.length || 0,
      regions: regions.length
    },
    bounds: WORLD_LIMITS
  };
}
