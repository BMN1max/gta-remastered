/* GTA Remastered — data-driven 3D Leonida world.
   Geography, land polygons, road centerlines, surface polygons and POIs
   are derived from the Open GTA 6 Map dataset (CC BY 4.0).
   Attribution: Open GTA 6 Map contributors; GTADB.ORG and contributors.
   https://github.com/fbritoferreira/gta6
   https://github.com/rolux/gtadb.org
*/
import * as G from './city-gen.js';
import { createTextures } from './textures.js';
import { createSky, createSkyEnvironment, SUN_DIR } from './atmosphere.js';
import { createLandMask } from './land-mask.js';
import { buildNetwork, planBridges, findNodes, buildJunctions, buildBridge, createGroundIndex } from './road-network.js';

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

/* ---------- rendering helpers ---------- */

function mergeGeometries(THREE, geometries) {
  const positions = [], normals = [], uvs = [], indices = [];
  let offset = 0;
  for (const geometry of geometries) {
    const p = geometry.getAttribute('position'), n = geometry.getAttribute('normal'), uv = geometry.getAttribute('uv');
    for (let i = 0; i < p.count; i++) {
      positions.push(p.getX(i), p.getY(i), p.getZ(i));
      if (n) normals.push(n.getX(i), n.getY(i), n.getZ(i));
      if (uv) uvs.push(uv.getX(i), uv.getY(i));
    }
    const index = geometry.getIndex();
    if (index) for (let i = 0; i < index.count; i++) indices.push(index.getX(i) + offset);
    else for (let i = 0; i < p.count; i++) indices.push(offset + i);
    offset += p.count;
    geometry.dispose();
  }
  if (!positions.length) return null;
  const merged = new THREE.BufferGeometry();
  merged.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  if (normals.length) merged.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  if (uvs.length) merged.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  merged.setIndex(new THREE.BufferAttribute(new Uint32Array(indices), 1));
  merged.computeBoundingSphere();
  return merged;
}

/* Compact vertex format for mobile memory: float32 position + uv, int8 normals, uint8 colours,
   uint16 indices whenever a mesh has < 65,536 vertices. ~26 bytes/vertex instead of 44. */
function bucketToGeometry(THREE, b, { colors = true } = {}) {
  if (!b.idx.length) return null;
  const g = new THREE.BufferGeometry(), vc = b.pos.length / 3;
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Int8BufferAttribute(Int8Array.from(b.nrm, v => Math.round(Math.max(-1, Math.min(1, v)) * 127)), 3, true));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  if (colors) g.setAttribute('color', new THREE.Uint8BufferAttribute(Uint8Array.from(b.col, v => Math.round(Math.max(0, Math.min(1, v)) * 255)), 3, true));
  g.setIndex(new THREE.BufferAttribute(vc < 65536 ? new Uint16Array(b.idx) : new Uint32Array(b.idx), 1));
  g.computeBoundingSphere();
  return g;
}

function addLand(THREE, scene, land, tex) {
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
  tex.grass.repeat.set(1 / 30, 1 / 30);
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    color: 0xd8e0c8, map: tex.grass, roughness: 1, metalness: 0, side: THREE.DoubleSide
  }));
  mesh.receiveShadow = true;
  scene.add(mesh);
}

function addSurfaces(THREE, scene, surfaceFeatures, tex) {
  tex.sand.repeat.set(1 / 20, 1 / 20);
  tex.concrete.repeat.set(1 / 12, 1 / 12);
  const palette = {
    shallow: { color: 0x3ba9b0, roughness: 0.25, metalness: 0.05, y: -0.035 },
    park: { color: 0xc8dcb8, map: tex.grass, roughness: 0.96, metalness: 0, y: 0.025 },
    urban: { color: 0xc4c2b4, map: tex.concrete, roughness: 0.98, metalness: 0, y: 0.035 },
    paved: { color: 0xc8c8c4, map: tex.concrete, roughness: 0.86, metalness: 0.02, y: 0.06 },
    sand: { color: 0xffffff, map: tex.sand, roughness: 0.98, metalness: 0, y: 0.045 }
  };
  const groups = {};
  for (const feature of surfaceFeatures) {
    const layer = feature.properties?.layer;
    if (!palette[layer]) continue;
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
    const { y, ...m } = palette[layer];
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ ...m, side: THREE.DoubleSide }));
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
}

/* ---------- districts ---------- */

const dist = (x, y, c) => Math.sqrt(distance2([x, y], c));
const VICE = [503.9, 489.7], BEACH = [558.6, 485.3], PORT = [305.8, 379.8], AMBROSIA = [415.8, 380.8];

/* Decide architectural family, style and height for a footprint (map coords x, y; area in m²). */
function planBuilding(x, y, area) {
  const r = hash(x, y), r2 = hash(x * 3.3, y * 1.9), r3 = hash(x * 7.1, y * 2.3);
  if (dist(x, y, VICE) < 23) {
    if (r2 < 0.5) { const h = 30 + Math.pow(r, 1.5) * 70; return { style: 'glass', kind: h >= 45 && area > 400 ? 'tower' : 'office', height: h }; }
    if (r2 < 0.68) return { style: 'stone', kind: 'hotel', height: 25 + r * 30 };
    return { style: 'deco', kind: 'deco', height: 12 + r * 28 };
  }
  if (dist(x, y, BEACH) < 18) return r2 > 0.9 ? { style: 'stone', kind: 'hotel', height: 25 + r * 15 } : { style: 'deco', kind: 'deco', height: 8 + r * 16 };
  if (dist(x, y, PORT) < 15 || dist(x, y, AMBROSIA) < 14) {
    if (area > 250) return { style: 'indus', kind: r3 < 0.15 ? 'factory' : 'warehouse', height: 7 + r * 6 };
    return r2 < 0.5 ? { style: 'brick', kind: 'retail', height: 6 + r * 8 } : { style: 'resid', kind: 'house', height: 3.5 + r * 4 };
  }
  if (area < 230) return { style: 'resid', kind: 'house', height: 3.5 + r * 4 };
  if (area > 700 && r3 < 0.1) return { style: 'indus', kind: 'warehouse', height: 7 + r * 5 };
  if (r2 < 0.35) return { style: 'brick', kind: 'retail', height: 8 + r * 8 };
  return { style: 'resid', kind: 'apartment', height: 9 + r * 11 };
}

const BASE_NAMES = ['glass', 'deco', 'deco2', 'resid', 'resid2', 'indus', 'brick', 'stone', 'shop', 'roof'];

/* One shared material per surface type. Emissive maps carry the night-time window/sign light. */
function createBuildingMaterials(THREE, tex) {
  const M = o => new THREE.MeshStandardMaterial(o);
  const fac = (name, o) => M({ map: tex.facade[name], vertexColors: true, emissive: 0xffffff, emissiveMap: tex.facadeEmissive[name], emissiveIntensity: 0, ...o });
  const stucco = new THREE.Vector2(0.45, 0.45);
  const mats = {
    glass: fac('glass', { roughness: 0.18, metalness: 0.55, envMapIntensity: 1.1 }),
    deco: fac('deco', { roughness: 0.85, normalMap: tex.normal.stucco, normalScale: stucco }),
    deco2: fac('deco2', { roughness: 0.85, normalMap: tex.normal.stucco, normalScale: stucco }),
    resid: fac('resid', { roughness: 0.9, normalMap: tex.normal.stucco, normalScale: stucco }),
    resid2: fac('resid2', { roughness: 0.9, normalMap: tex.normal.stucco, normalScale: stucco }),
    brick: fac('brick', { roughness: 0.92, normalMap: tex.normal.brick, normalScale: new THREE.Vector2(0.8, 0.8) }),
    stone: fac('stone', { roughness: 0.5, metalness: 0.05, normalMap: tex.normal.stucco, normalScale: new THREE.Vector2(0.25, 0.25), envMapIntensity: 0.8 }),
    indus: M({ map: tex.facade.indus, vertexColors: true, roughness: 0.55, metalness: 0.45, normalMap: tex.normal.corrugated, normalScale: new THREE.Vector2(0.9, 0.9) }),
    shop: M({ map: tex.shop, vertexColors: true, emissive: 0xffffff, emissiveMap: tex.shopEmissive, emissiveIntensity: 0, roughness: 0.45, metalness: 0.1 }),
    roof: M({ vertexColors: true, roughness: 0.93 }),
    detail: M({ vertexColors: true, roughness: 0.7, metalness: 0.15 }),
    sign: M({ map: tex.signs, emissive: 0xffffff, emissiveMap: tex.signsEmissive, emissiveIntensity: 0.12, roughness: 0.5 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true })
  };
  return mats;
}

function bucketsToMeshes(THREE, scene, buckets, names, mats, base) {
  const out = [];
  for (const name of names) {
    const geometry = bucketToGeometry(THREE, buckets[name]);
    if (!geometry) continue;
    const mesh = new THREE.Mesh(geometry, mats[name]);
    mesh.castShadow = base; mesh.receiveShadow = true;
    scene.add(mesh); out.push(mesh);
  }
  return out;
}

const CHUNK = 320;

/* Builds the base shell of every building (always cheap) into spatial chunks.
   Street-level detail (balconies, awnings, signs, props...) is built per chunk on demand near the player. */
function addBuildings(THREE, scene, surfaceFeatures, tex, grid) {
  const mats = createBuildingMaterials(THREE, tex);
  const chunks = new Map();
  let accepted = 0, rejected = 0;
  for (const feature of surfaceFeatures) {
    if (feature.properties?.layer !== 'building') continue;
    const outer = feature.geometry?.coordinates?.[0];
    if (!Array.isArray(outer) || outer.length < 3) { rejected++; continue; }
    let cx = 0, cy = 0;
    for (const p of outer) { cx += p[0]; cy += p[1]; }
    cx /= outer.length; cy /= outer.length;
    const pts = outer.map(p => { const q = mapPoint(p); return [q.x, q.z]; });
    const plan = planBuilding(cx, cy, Math.abs(G.signedArea(pts)));
    const desc = { pts, height: plan.height, style: plan.style, kind: plan.kind, seed: hash(cx * 1.7, cy * 2.1) };
    const c0 = G.centroid(pts), key = Math.floor(c0[0] / CHUNK) + ',' + Math.floor(c0[1] / CHUNK);
    let chunk = chunks.get(key);
    if (!chunk) chunks.set(key, chunk = { x: (Math.floor(c0[0] / CHUNK) + 0.5) * CHUNK, z: (Math.floor(c0[1] / CHUNK) + 0.5) * CHUNK, items: [], buckets: G.newBuckets(), baseMeshes: [], detailMeshes: null });
    const res = G.generateBuilding(chunk.buckets, { ...desc, detail: false });
    if (res) { grid.add(res.pts); chunk.items.push(desc); accepted++; } else rejected++;
  }
  for (const chunk of chunks.values()) {
    chunk.baseMeshes = bucketsToMeshes(THREE, scene, chunk.buckets, BASE_NAMES, mats, true);
    chunk.buckets = null;
  }
  return { accepted, rejected, chunks: [...chunks.values()], mats };
}

function buildChunkDetail(THREE, scene, chunk, mats) {
  const b = G.newBuckets();
  for (const d of chunk.items) G.generateBuilding(b, { ...d, detail: true });
  chunk.detailMeshes = bucketsToMeshes(THREE, scene, b, G.DETAIL_BUCKETS, mats, false);
}

function dropChunkDetail(scene, chunk) {
  for (const m of chunk.detailMeshes || []) { scene.remove(m); m.geometry.dispose(); }
  chunk.detailMeshes = null;
}

/* ---------- roads, sidewalks, street furniture ---------- */

export const ROAD = {
  // total asphalt width in metres, tiny per-class lift (the real separation is polygonOffset), sidewalk strip each side
  minor: { w: 5, y: 0.0, walk: 0, rank: 1 },
  street: { w: 7, y: 0.003, walk: 3, rank: 2 },
  main: { w: 10, y: 0.006, walk: 3.2, rank: 3 },
  highway: { w: 15, y: 0.009, walk: 0, rank: 4 }
};
const ROAD_WIDTHS = Object.fromEntries(Object.entries(ROAD).map(([k, v]) => [k, v.w]));
const ROAD_BASE_Y = 0.12;

function roadWorldPoints(feature) {
  let points = feature.geometry?.coordinates;
  if (!Array.isArray(points) || points.length < 2) return null;
  const step = points.length > 500 ? 3 : points.length > 220 ? 2 : 1;
  if (step > 1) points = points.filter((_, i) => i % step === 0 || i === points.length - 1);
  return points.map(p => { const q = mapPoint(p); return [q.x, q.z]; });
}

/* Coastline polygons (map coords) -> flat list of rings in world metres for the land mask. */
function landRings(land) {
  const rings = [];
  for (const poly of land || []) for (const ring of poly || []) if (Array.isArray(ring) && ring.length >= 3) rings.push(ring.map(p => { const q = mapPoint(p); return [q.x, q.z]; }));
  return rings;
}

/* Repairs the raw road polylines into one connected network, raises bridges over water, and builds:
   road ribbons (with elevation), junction asphalt + crosswalks + stop lines, bridge decks/parapets/piers, sidewalks. */
function addRoadNetwork(THREE, scene, roadFeatures, tex, mask) {
  const input = [];
  for (const f of roadFeatures) { const pts = roadWorldPoints(f); if (pts) input.push({ kind: ROAD[f.properties?.kind] ? f.properties.kind : 'street', pts }); }
  const net = buildNetwork(input, { snap: 6, tjoin: 5 });
  net.roads.forEach(r => planBridges(r, mask));
  const nodes = findNodes(net.roads, ROAD_WIDTHS);
  const kinds = { minor: G.newBucket(), street: G.newBucket(), main: G.newBucket(), highway: G.newBucket() }, walks = G.newBucket(), patch = G.newBucket(), marks = G.newBucket(), bridge = G.newBucket();
  let decks = 0, piers = 0;
  for (const r of net.roads) {
    const R = ROAD[r.kind];
    G.buildRibbon(kinds[r.kind], r.pts, R.w, ROAD_BASE_Y + R.y, { vTile: 12, ys: r.ys });
    if (R.walk) {                                                    // sidewalks only on the ground, never under a raised deck
      let run = [];
      const flush = () => { if (run.length >= 2) G.buildRibbon(walks, run, R.w + R.walk * 2, 0.09, { vTile: 4 }); run = []; };
      r.pts.forEach((p, i) => { if (r.ys[i] < 0.05) run.push(p); else flush(); }); flush();
    }
    const info = buildBridge(r, R.w, ROAD_BASE_Y + R.y, bridge); decks += info.decks; piers += info.piers;
  }
  const junction = buildJunctions(nodes, patch, marks, ROAD_BASE_Y + 0.022);
  const add = (bucket, material, shadow = false, colors = false) => {
    const geometry = bucketToGeometry(THREE, bucket, { colors }); if (!geometry) return;
    const mesh = new THREE.Mesh(geometry, material); mesh.receiveShadow = true; mesh.castShadow = shadow; scene.add(mesh);
  };
  for (const kind of Object.keys(kinds)) add(kinds[kind], new THREE.MeshStandardMaterial({ map: tex.road[kind], roughness: 0.9, metalness: 0.02, polygonOffset: true, polygonOffsetFactor: -ROAD[kind].rank, polygonOffsetUnits: -ROAD[kind].rank }));
  add(patch, new THREE.MeshStandardMaterial({ map: tex.road.plain, roughness: 0.9, metalness: 0.02, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }));
  add(marks, new THREE.MeshStandardMaterial({ color: 0xe6e4dc, roughness: 0.75, polygonOffset: true, polygonOffsetFactor: -8, polygonOffsetUnits: -8 }));
  add(bridge, new THREE.MeshStandardMaterial({ color: 0xb4b2aa, vertexColors: true, roughness: 0.92 }), true, true);
  const wg = bucketToGeometry(THREE, walks, { colors: false });
  if (wg) {
    tex.sidewalk.repeat.set(1, 1);
    const uv = wg.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 3);       // u spans road + both sidewalks: tile the pavement across it
    const mesh = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ map: tex.sidewalk, roughness: 0.95 })); mesh.receiveShadow = true; scene.add(mesh);
  }
  const ground = createGroundIndex(net.roads, ROAD_WIDTHS, ROAD_BASE_Y);
  return { roads: net.roads, nodes, ground, stats: { ...net.stats, junctions: nodes.length, bridges: decks, piers, crosswalks: junction.crosswalks, stopLines: junction.stopLines } };
}

function addStreetProps(THREE, scene, roads, grid, focus, caps, skip = () => false) {
  const palms = [], lamps = [];
  const f = [focus.x, focus.z];
  for (const { kind, pts } of roads) {
    if (kind === 'minor') continue;
    const R = ROAD[kind], mid = pts[pts.length >> 1];
    const dFocus = Math.hypot(mid[0] - f[0], mid[1] - f[1]);
    if (dFocus > 900) continue;
    const lit = kind !== 'highway' ? 1 : 0;
    G.walkPolyline(pts, kind === 'highway' ? 60 : 17, (x, z, dx, dz, n) => {
      const side = n % 2 ? 1 : -1, nx = -dz * side, nz = dx * side;
      const off = R.w / 2 + (R.walk ? R.walk + 1.3 : 4);
      const px = x + nx * off, pz = z + nz * off;
      if (hash(px * 0.37, pz * 0.37) > (kind === 'highway' ? 0.5 : 0.8)) return;
      if (grid.inside(px, pz, 3) || skip(px, pz)) return;
      palms.push({ x: px, z: pz, rot: hash(px, pz) * Math.PI * 2, s: 0.85 + hash(pz, px) * 0.5, d: Math.hypot(px - f[0], pz - f[1]) });
    });
    if (lit) G.walkPolyline(pts, 36, (x, z, dx, dz, n) => {
      const side = n % 2 ? 1 : -1, nx = -dz * side, nz = dx * side, off = R.w / 2 + (R.walk ? R.walk * 0.5 : 1.2);
      const px = x + nx * off, pz = z + nz * off;
      if (grid.inside(px, pz, 2) || skip(px, pz)) return;
      lamps.push({ x: px, z: pz, yaw: Math.atan2(nz, -nx), d: Math.hypot(px - f[0], pz - f[1]) });
    }, 9);
  }
  const obstacles = [];                                  // camera-collision circles: palm trunks and light poles (metres)
  const place = (list, cap, geomBucket, material, shadow, r) => {
    list.sort((a, b) => a.d - b.d);
    const items = list.slice(0, cap);
    obstacles.push(...items.map(it => ({ x: it.x, z: it.z, r })));
    if (!items.length) return 0;
    const mesh = new THREE.InstancedMesh(bucketToGeometry(THREE, geomBucket), material, items.length);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
    items.forEach((it, i) => {
      e.set(0, it.yaw !== undefined ? it.yaw : it.rot, 0); q.setFromEuler(e);
      p.set(it.x, 0.1, it.z); const k = it.s || 1; s.set(k, k, k);
      mesh.setMatrixAt(i, m.compose(p, q, s));
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.castShadow = shadow; mesh.receiveShadow = false;
    mesh.frustumCulled = false; // instances span the whole map; bounding sphere would be wrong
    scene.add(mesh);
    return items.length;
  };
  const palmCount = place(palms, caps.palms, G.buildPalmGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), true, 0.4);
  const lampCount = place(lamps, caps.lamps, G.buildStreetLightGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.6 }), false, 0.2);
  return { palms: palmCount, lamps: lampCount, obstacles };
}

/* ---------- optional debug labels (off by default: the HUD should stay clean) ---------- */

function addRegionLabel(THREE, scene, name, x, y) {
  const canvas = document.createElement('canvas');
  canvas.width = 768; canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = 'rgba(8,18,22,.76)'; ctx.strokeStyle = 'rgba(255,255,255,.48)'; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.roundRect(8, 8, 752, 112, 18); ctx.fill(); ctx.stroke();
  ctx.fillStyle = '#f4f0e7'; ctx.font = '700 43px Arial, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText(name.toUpperCase(), 384, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false }));
  const p = mapPoint([x, y]);
  sprite.position.set(p.x, 35, p.z);
  sprite.scale.set(68, 11.3, 1);
  scene.add(sprite);
}

function nearestSpawn(THREE, roadFeatures) {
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

/* createLeonidaWorld(THREE, scene, renderer?, { mobile, labels, hour })
   Returns { start, carStart, carYaw, counts, bounds, collide(x,z,r), update(dt, focus, camera), setTimeOfDay(hour) } */
export async function createLeonidaWorld(THREE, scene, renderer = null, options = {}) {
  const mobile = !!options.mobile;
  const [land, roads, surface, places] = await Promise.all([
    loadJson('land'), loadJson('roads'), loadJson('surface'), loadJson('places')
  ]);
  const tex = createTextures(THREE, { anisotropy: mobile ? 2 : 6, mobile });

  // Atmosphere: haze, sky dome, sun and image-based lighting.
  const sunDir = new THREE.Vector3(...SUN_DIR).normalize();
  scene.background = new THREE.Color(0xbcd3dc);
  scene.fog = new THREE.FogExp2(0xbcd3dc, 0.00042);
  const sky = createSky(THREE, 0.4);
  scene.add(sky);
  const env = renderer ? createSkyEnvironment(THREE, renderer) : null;
  if (env) scene.environment = env;
  const hemi = new THREE.HemisphereLight(0xdcecff, 0x59624e, env ? 0.45 : 1.6);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d6, env ? 2.6 : 2.9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  const sc = sun.shadow.camera;
  sc.left = -170; sc.right = 170; sc.top = 170; sc.bottom = -170; sc.near = 10; sc.far = 1400;
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target);

  // Ocean: environment-reflecting surface with scrolling ripple normals.
  tex.waterNormal.repeat.set(6000 / 22, 6000 / 22);
  const oceanMat = new THREE.MeshStandardMaterial({ color: 0x137489, roughness: 0.07, metalness: 0.0, normalMap: tex.waterNormal, normalScale: new THREE.Vector2(0.55, 0.55), envMapIntensity: 1.35 });
  const ocean = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), oceanMat);
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = -0.22;
  scene.add(ocean);

  addLand(THREE, scene, land, tex);
  addSurfaces(THREE, scene, surface.features || [], tex);
  const grid = G.createCollisionGrid(48);
  const built = addBuildings(THREE, scene, surface.features || [], tex, grid);
  const landMask = createLandMask(landRings(land), 6);
  const network = addRoadNetwork(THREE, scene, roads.features || [], tex, landMask);
  const roadList = network.roads;

  const spawn = nearestSpawn(THREE, roads.features || []);
  const props = addStreetProps(THREE, scene, roadList, grid, spawn.position,
    mobile ? { palms: 500, lamps: 300 } : { palms: 1400, lamps: 800 }, (x, z) => network.ground.raised(x, z, 0.6) || landMask.isWaterStrict(x, z));
  for (const o of props.obstacles) grid.addCircle(o.x, o.z, o.r * 0.9);      // trunks and poles are solid

  const regions = [
    ['VICE CITY', 503.9, 489.7], ['LEONIDA KEYS', 437, 700.4], ['GRASSRIVERS', 358.9, 619.5],
    ['PORT GELLHORN', 305.8, 379.8], ['AMBROSIA', 415.8, 380.8], ['MOUNT KALAGA', 404.8, 312.9]
  ];
  if (options.labels) for (const region of regions) addRegionLabel(THREE, scene, ...region);

  /* ---- chunk LOD: distance culling, shadow budget, street-level detail built on demand ---- */
  const LOD = mobile ? { detail: 200, max: 1100, shadow: 300 } : { detail: 340, max: 2600, shadow: 500 };
  let detailChunks = 0;
  const updateLod = (fx, fz, unlimited) => {
    let budget = unlimited ? 1e9 : 1;
    for (const ch of built.chunks) {
      const d = Math.hypot(ch.x - fx, ch.z - fz);
      for (const m of ch.baseMeshes) { m.visible = d < LOD.max + CHUNK; m.castShadow = d < LOD.shadow + CHUNK; }
      if (d < LOD.detail + CHUNK * 0.6) {
        if (!ch.detailMeshes && budget > 0) { buildChunkDetail(THREE, scene, ch, built.mats); budget--; detailChunks++; }
        for (const m of ch.detailMeshes || []) m.visible = d < LOD.detail + CHUNK * 0.5;
      } else if (ch.detailMeshes && d > LOD.detail + CHUNK * 1.5) { dropChunkDetail(scene, ch); detailChunks--; }
    }
  };
  updateLod(spawn.position.x, spawn.position.z, true);

  /* ---- time of day: sun path, sky, haze, emissive windows / signs / neon ---- */
  const az0 = Math.atan2(SUN_DIR[2], SUN_DIR[0]);
  const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const envMats = [oceanMat, built.mats.glass, built.mats.stone];
  const envBase = envMats.map(m => m.envMapIntensity);
  const windowMats = ['glass', 'deco', 'deco2', 'resid', 'resid2', 'brick', 'stone', 'shop'].map(k => built.mats[k]);
  let hour = options.hour ?? 11;
  function setTimeOfDay(h) {
    hour = ((h % 24) + 24) % 24;
    const se = Math.sin((hour - 6) / 12 * Math.PI);                 // sun elevation proxy, 1 at noon
    const e = Math.max(-0.25, se) * 1.18, az = az0 + (hour - 12) * 0.22;
    sunDir.set(Math.cos(e) * Math.cos(az), Math.sin(e), Math.cos(e) * Math.sin(az)).normalize();
    const day = smooth(-0.04, 0.2, se), night = 1 - day, warm = day * (1 - smooth(0.12, 0.55, se));
    sun.intensity = (env ? 2.6 : 2.9) * day;
    sun.color.setRGB(1, 0.94 - warm * 0.3, 0.84 - warm * 0.5);
    sun.castShadow = se > 0.06;
    hemi.intensity = (env ? 0.45 : 1.6) * (0.25 + 0.75 * day) + 0.12 * night;
    const lerp = (a, b, t) => a + (b - a) * t;
    const fog = [lerp(0.05, 0.74, day) + warm * 0.2, lerp(0.07, 0.83, day) - warm * 0.12, lerp(0.12, 0.86, day) - warm * 0.3];
    scene.fog.color.setRGB(fog[0], fog[1], fog[2]); scene.background.setRGB(fog[0], fog[1], fog[2]);
    sky.material.uniforms.sunDir.value.copy(sunDir);
    sky.material.uniforms.dayness.value = day; sky.material.uniforms.warm.value = warm;
    envMats.forEach((m, i) => { m.envMapIntensity = envBase[i] * (0.2 + 0.8 * day); });
    for (const m of windowMats) m.emissiveIntensity = night * 1.7;
    built.mats.sign.emissiveIntensity = 0.12 + night * 1.3;
    built.mats.glow.color.setScalar(0.5 + 0.5 * night);
  }
  setTimeOfDay(hour);

  const carStart = spawn.position.clone().add(new THREE.Vector3(3.5, 0, 1.2));
  let clock = 0, lodTimer = 0;
  return {
    start: spawn.position,
    carStart,
    carYaw: spawn.yaw,
    counts: {
      roads: roads.features?.length || 0,
      buildings: built.accepted,
      buildingsSkipped: built.rejected,
      buildingChunks: built.chunks.length,
      detailChunksBuilt: detailChunks,
      palms: props.palms,
      streetLights: props.lamps,
      places: places.length || 0,
      regions: regions.length
    },
    bounds: WORLD_LIMITS,
    roads: roadList,
    groundAt: (x, z, refY = 0) => network.ground.at(x, z, refY),   // walkable height: bridge decks and ramps (0 elsewhere)
    roadStats: network.stats,
    obstacles: props.obstacles,                        // [{x,z,r}] trunks and poles for camera collision                                   // [{kind, pts:[[x,z]...]}] in world metres, consumed by the HUD minimap
    collide: (x, z, r) => grid.resolve(x, z, r),
    raycast: (x0, z0, x1, z1) => grid.raycast(x0, z0, x1, z1),
    setTimeOfDay,
    get hour() { return hour; },
    update(dt, focus, camera) {
      clock += dt; lodTimer += dt;
      tex.waterNormal.offset.x = (clock * 0.012) % 1;
      tex.waterNormal.offset.y = (clock * 0.007) % 1;
      sky.material.uniforms.time.value = clock;
      if (camera) sky.position.copy(camera.position);
      if (focus) {
        const fx = Math.round(focus.x / 6) * 6, fz = Math.round(focus.z / 6) * 6;
        sun.target.position.set(fx, 0, fz);
        sun.position.set(fx + sunDir.x * 600, Math.max(sunDir.y, 0.05) * 600, fz + sunDir.z * 600);
        if (lodTimer > 0.35) { lodTimer = 0; updateLod(focus.x, focus.z, false); }
      }
    }
  };
}
