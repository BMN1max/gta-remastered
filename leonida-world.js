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

function bucketToGeometry(THREE, b, { colors = true } = {}) {
  if (!b.idx.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nrm, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2));
  if (colors) g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(b.idx), 1));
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

/* Decide architectural style + height for a footprint centred at map coords (x, y). */
function planBuilding(x, y) {
  const r = hash(x, y), r2 = hash(x * 3.3, y * 1.9);
  if (dist(x, y, VICE) < 23) return r2 < 0.55 ? { style: 'glass', height: 30 + Math.pow(r, 1.5) * 70 } : { style: 'deco', height: 12 + r * 34 };
  if (dist(x, y, BEACH) < 18) return { style: 'deco', height: 10 + r * 38 };
  if (dist(x, y, PORT) < 15 || dist(x, y, AMBROSIA) < 14) return r2 < 0.65 ? { style: 'indus', height: 6 + r * 14 } : { style: 'resid', height: 5 + r * 18 };
  return { style: r2 < 0.1 ? 'indus' : 'resid', height: 3 + r * 12 };
}

function addBuildings(THREE, scene, surfaceFeatures, tex, grid) {
  const buckets = G.newBuckets();
  let accepted = 0, rejected = 0;
  for (const feature of surfaceFeatures) {
    if (feature.properties?.layer !== 'building') continue;
    const outer = feature.geometry?.coordinates?.[0];
    if (!Array.isArray(outer) || outer.length < 3) { rejected++; continue; }
    let cx = 0, cy = 0;
    for (const p of outer) { cx += p[0]; cy += p[1]; }
    cx /= outer.length; cy /= outer.length;
    const plan = planBuilding(cx, cy);
    const pts = outer.map(p => { const q = mapPoint(p); return [q.x, q.z]; });
    const res = G.generateBuilding(buckets, { pts, height: plan.height, style: plan.style, seed: hash(cx * 1.7, cy * 2.1) });
    if (res) { grid.add(res.pts); accepted++; } else rejected++;
  }
  const mk = (name, extra) => {
    const geometry = bucketToGeometry(THREE, buckets[name]);
    if (!geometry) return;
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ vertexColors: true, ...extra }));
    mesh.castShadow = true; mesh.receiveShadow = true;
    scene.add(mesh);
  };
  mk('glass', { map: tex.facade.glass, roughness: 0.2, metalness: 0.55, envMapIntensity: 1.1 });
  mk('deco', { map: tex.facade.deco, roughness: 0.82 });
  mk('resid', { map: tex.facade.resid, roughness: 0.88 });
  mk('indus', { map: tex.facade.indus, roughness: 0.6, metalness: 0.3 });
  mk('shop', { map: tex.shop, roughness: 0.5, metalness: 0.1 });
  mk('roof', { roughness: 0.93 });
  return { accepted, rejected };
}

/* ---------- roads, sidewalks, street furniture ---------- */

const ROAD = {
  // total asphalt width in metres, deck height, sidewalk strip each side
  minor: { w: 5, y: 0.10, walk: 0 },
  street: { w: 7, y: 0.16, walk: 3 },
  main: { w: 10, y: 0.22, walk: 3.2 },
  highway: { w: 15, y: 0.28, walk: 0 }
};

function roadWorldPoints(feature) {
  let points = feature.geometry?.coordinates;
  if (!Array.isArray(points) || points.length < 2) return null;
  const step = points.length > 500 ? 3 : points.length > 220 ? 2 : 1;
  if (step > 1) points = points.filter((_, i) => i % step === 0 || i === points.length - 1);
  return points.map(p => { const q = mapPoint(p); return [q.x, q.z]; });
}

function addRoadNetwork(THREE, scene, roadFeatures, tex) {
  const buckets = { minor: G.newBucket(), street: G.newBucket(), main: G.newBucket(), highway: G.newBucket() };
  const walks = G.newBucket();
  const roads = [];
  roadFeatures.forEach((feature, i) => {
    const kind = ROAD[feature.properties?.kind] ? feature.properties.kind : 'street';
    const pts = roadWorldPoints(feature);
    if (!pts) return;
    const R = ROAD[kind];
    // small per-feature height jitter prevents coplanar z-fighting where same-class roads cross
    G.buildRibbon(buckets[kind], pts, R.w, R.y + (i % 4) * 0.015, { vTile: 12 });
    if (R.walk) G.buildRibbon(walks, pts, R.w + R.walk * 2, 0.09, { vTile: 4 });
    roads.push({ kind, pts });
  });
  tex.sidewalk.repeat.set(1, 1);
  for (const kind of ['minor', 'street', 'main', 'highway']) {
    const geometry = bucketToGeometry(THREE, buckets[kind], { colors: false });
    if (!geometry) continue;
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({ map: tex.road[kind], roughness: 0.9, metalness: 0.02 }));
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  const wg = bucketToGeometry(THREE, walks, { colors: false });
  if (wg) {
    // u spans the whole ribbon (road + sidewalks), so tile the pavement across it
    const uv = wg.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setX(i, uv.getX(i) * 3);
    const mesh = new THREE.Mesh(wg, new THREE.MeshStandardMaterial({ map: tex.sidewalk, roughness: 0.95 }));
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
  return roads;
}

function addStreetProps(THREE, scene, roads, grid, focus, caps) {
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
      if (grid.inside(px, pz, 3)) return;
      palms.push({ x: px, z: pz, rot: hash(px, pz) * Math.PI * 2, s: 0.85 + hash(pz, px) * 0.5, d: Math.hypot(px - f[0], pz - f[1]) });
    });
    if (lit) G.walkPolyline(pts, 36, (x, z, dx, dz, n) => {
      const side = n % 2 ? 1 : -1, nx = -dz * side, nz = dx * side, off = R.w / 2 + (R.walk ? R.walk * 0.5 : 1.2);
      const px = x + nx * off, pz = z + nz * off;
      if (grid.inside(px, pz, 2)) return;
      lamps.push({ x: px, z: pz, yaw: Math.atan2(nz, -nx), d: Math.hypot(px - f[0], pz - f[1]) });
    }, 9);
  }
  const place = (list, cap, geomBucket, material, shadow) => {
    list.sort((a, b) => a.d - b.d);
    const items = list.slice(0, cap);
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
  const palmCount = place(palms, caps.palms, G.buildPalmGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }), true);
  const lampCount = place(lamps, caps.lamps, G.buildStreetLightGeometry(), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.6 }), false);
  return { palms: palmCount, lamps: lampCount };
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

/* createLeonidaWorld(THREE, scene, renderer?, { mobile, labels })
   Returns { start, carStart, carYaw, counts, bounds, collide(x,z,r), update(dt, focus, camera) } */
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
  scene.add(new THREE.HemisphereLight(0xdcecff, 0x59624e, env ? 0.45 : 1.6));
  const sun = new THREE.DirectionalLight(0xfff0d6, env ? 2.6 : 2.9);
  sun.castShadow = true;
  sun.shadow.mapSize.set(mobile ? 1024 : 2048, mobile ? 1024 : 2048);
  const sc = sun.shadow.camera;
  sc.left = -170; sc.right = 170; sc.top = 170; sc.bottom = -170; sc.near = 10; sc.far = 1400;
  sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.6;
  scene.add(sun, sun.target);

  // Ocean: environment-reflecting surface with scrolling ripple normals.
  tex.waterNormal.repeat.set(6000 / 22, 6000 / 22);
  const ocean = new THREE.Mesh(
    new THREE.PlaneGeometry(6000, 6000),
    new THREE.MeshStandardMaterial({ color: 0x137489, roughness: 0.07, metalness: 0.0, normalMap: tex.waterNormal, normalScale: new THREE.Vector2(0.55, 0.55), envMapIntensity: 1.35 })
  );
  ocean.rotation.x = -Math.PI / 2;
  ocean.position.y = -0.22;
  scene.add(ocean);

  addLand(THREE, scene, land, tex);
  addSurfaces(THREE, scene, surface.features || [], tex);
  const grid = G.createCollisionGrid(48);
  const built = addBuildings(THREE, scene, surface.features || [], tex, grid);
  const roadList = addRoadNetwork(THREE, scene, roads.features || [], tex);

  const spawn = nearestSpawn(THREE, roads.features || []);
  const props = addStreetProps(THREE, scene, roadList, grid, spawn.position,
    mobile ? { palms: 500, lamps: 300 } : { palms: 1400, lamps: 800 });

  const regions = [
    ['VICE CITY', 503.9, 489.7], ['LEONIDA KEYS', 437, 700.4], ['GRASSRIVERS', 358.9, 619.5],
    ['PORT GELLHORN', 305.8, 379.8], ['AMBROSIA', 415.8, 380.8], ['MOUNT KALAGA', 404.8, 312.9]
  ];
  if (options.labels) for (const region of regions) addRegionLabel(THREE, scene, ...region);

  const carStart = spawn.position.clone().add(new THREE.Vector3(3.5, 0, 1.2));
  let clock = 0;
  return {
    start: spawn.position,
    carStart,
    carYaw: spawn.yaw,
    counts: {
      roads: roads.features?.length || 0,
      buildings: built.accepted,
      buildingsSkipped: built.rejected,
      palms: props.palms,
      streetLights: props.lamps,
      places: places.length || 0,
      regions: regions.length
    },
    bounds: WORLD_LIMITS,
    collide: (x, z, r) => grid.resolve(x, z, r),
    update(dt, focus, camera) {
      clock += dt;
      tex.waterNormal.offset.x = (clock * 0.012) % 1;
      tex.waterNormal.offset.y = (clock * 0.007) % 1;
      sky.material.uniforms.time.value = clock;
      if (camera) sky.position.copy(camera.position);
      if (focus) {
        // snap to a coarse grid so shadows do not shimmer as the focus moves
        const fx = Math.round(focus.x / 6) * 6, fz = Math.round(focus.z / 6) * 6;
        sun.target.position.set(fx, 0, fz);
        sun.position.set(fx + sunDir.x * 600, sunDir.y * 600, fz + sunDir.z * 600);
      }
    }
  };
}
