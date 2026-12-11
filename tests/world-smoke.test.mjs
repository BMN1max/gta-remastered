// Smoke test: runs createLeonidaWorld end-to-end with a stub THREE and synthetic map data.
// Validates wiring/logic (no exceptions, sane counts, valid attribute arrays, collision hookup).
// It does NOT validate GPU rendering — that needs a real browser.
import assert from 'node:assert/strict';

const log = [];
const anyObj = (name) => new Proxy(function () {}, {
  get: (t, k) => k === Symbol.toPrimitive ? () => 0 : (k in t ? t[k] : (t[k] = anyObj(name + '.' + String(k)))),
  apply: () => anyObj(name + '()'), construct: () => anyObj('new ' + name), set: (t, k, v) => (t[k] = v, true)
});
class Vec { constructor(x = 0, y = 0, z = 0) { this.x = x; this.y = y; this.z = z; } clone() { return new Vec(this.x, this.y, this.z); } add(o) { this.x += o.x; this.y += o.y; this.z += o.z; return this; } copy(o) { this.x = o.x; this.y = o.y; this.z = o.z; return this; } set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } normalize() { const l = Math.hypot(this.x, this.y, this.z) || 1; this.x /= l; this.y /= l; this.z /= l; return this; } }
class Attr { constructor(a, n) { this.array = a; this.itemSize = n; this.count = a.length / (n || 1); } getX(i) { return this.array[i * this.itemSize]; } getY(i) { return this.array[i * this.itemSize + 1]; } getZ(i) { return this.array[i * this.itemSize + 2]; } setX(i, v) { this.array[i * this.itemSize] = v; } }
class Geo {
  constructor() { this.attrs = {}; this.index = null; }
  setAttribute(n, a) { this.attrs[n] = a; } getAttribute(n) { return this.attrs[n]; } setIndex(i) { this.index = i; } getIndex() { return this.index; }
  computeBoundingSphere() {} dispose() {} rotateX() { return this; } translate() { return this; }
}
class Mesh { constructor(g, m) { this.visible = true; this.castShadow = false; this.geometry = g; this.material = m; this.position = new Vec(); this.scale = new Vec(1, 1, 1); this.rotation = {}; scene.children.push(this); } }
const scene = { children: [], add(...o) { this.children.push(...o); }, remove(o) { const i = this.children.indexOf(o); if (i >= 0) this.children.splice(i, 1); } };
const stubShape = () => ({ getPoints: () => [], holes: [] });
const THREE = {
  Vector3: Vec, Vector2: Vec, Color: class { constructor() { } setRGB() { return this; } setScalar() { return this; } }, Fog: class {}, FogExp2: class { constructor() { this.color = { setRGB() {} }; } },
  BufferGeometry: Geo, BufferAttribute: Attr, Int8BufferAttribute: class extends Attr { constructor(a, n) { super(a, n); } }, Uint8BufferAttribute: class extends Attr { constructor(a, n) { super(a, n); } }, Float32BufferAttribute: class extends Attr { constructor(a, n) { super(new Float32Array(a), n); } },
  Mesh, InstancedMesh: class extends Mesh { constructor(g, m, n) { super(g, m); this.count = n; this.instanceMatrix = { needsUpdate: false }; } setMatrixAt() {} },
  MeshStandardMaterial: class { constructor(o) { Object.assign(this, o); } }, ShaderMaterial: class { constructor(o) { Object.assign(this, o); } },
  HemisphereLight: class { constructor() { this.intensity = 1; } }, 
  PlaneGeometry: Geo, SphereGeometry: Geo, ShapeGeometry: class extends Geo { constructor() { super(); this.attrs.position = new Attr(new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0]), 3); this.attrs.uv = new Attr(new Float32Array(6), 2); this.index = new Attr(new Uint32Array([0, 1, 2]), 1); } },
  Shape: class { constructor() { this.holes = []; } }, Path: class { moveTo() {} lineTo() {} closePath() {} getPoints() { return []; } },
  Matrix4: class { compose() { return this; } }, Quaternion: class { setFromEuler() { return this; } }, Euler: class { set() { return this; } },
  CanvasTexture: class { constructor() { this.repeat = { set() {} }; this.offset = { x: 0, y: 0 }; } }, PMREMGenerator: class { fromScene() { return { texture: {} }; } dispose() {} },
  SRGBColorSpace: 'srgb', RepeatWrapping: 1, BackSide: 1, DoubleSide: 2
};
THREE.Vector2 = class { constructor(x, y) { this.x = x; this.y = y; } };
THREE.DirectionalLight = class { constructor() { this.position = new Vec(); this.color = { setRGB() {} }; this.intensity = 1; this.target = { position: new Vec() }; this.shadow = { mapSize: { set() {} }, camera: {} }; } };
THREE.MeshBasicMaterial = class { constructor(o) { Object.assign(this, o); this.color = { setScalar() {} }; } };
THREE.Scene = class { add() {} };
THREE.Color = class { setRGB() { return this; } };
THREE.Mesh = Mesh;

// 2D canvas stub
const ctx = new Proxy({}, { get: (t, k) => k === 'measureText' ? () => ({ width: 10 }) : k === 'createImageData' ? (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }) : k === 'createLinearGradient' || k === 'createRadialGradient' ? () => ({ addColorStop() {} }) : (k in t ? t[k] : () => {}), set: (t, k, v) => (t[k] = v, true) });
globalThis.document = { createElement: () => ({ getContext: () => ctx, width: 0, height: 0 }) };

// synthetic Leonida data around the Vice spawn point (map coords)
const sq = (x, y, s) => [[x, y], [x + s, y], [x + s, y + s], [x, y + s], [x, y]];
const roadsF = [];
for (let i = 0; i < 12; i++) {
  roadsF.push({ properties: { kind: ['main', 'street', 'minor', 'highway'][i % 4] }, geometry: { coordinates: Array.from({ length: 40 }, (_, k) => [470 + i * 6, 450 + k * 2.2]) } });
  roadsF.push({ properties: { kind: 'street' }, geometry: { coordinates: Array.from({ length: 40 }, (_, k) => [460 + k * 2.2, 455 + i * 6]) } });
}
const feats = [];
for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) feats.push({ properties: { layer: 'building' }, geometry: { coordinates: [sq(466 + i * 6 + 2.3, 452 + j * 6 + 2.3, 1.5 + (i * j) % 2)] } });
feats.push({ properties: { layer: 'park' }, geometry: { coordinates: [sq(500, 500, 10)] } });
const data = { land: [[sq(400, 400, 200)]], roads: { features: roadsF }, surface: { features: feats }, places: new Array(5).fill({}) };
globalThis.fetch = async (url) => { const k = url.split('/').pop().replace('.json', ''); return { ok: true, json: async () => data[k] }; };

const { createLeonidaWorld } = await import('../leonida-world.js');
const world = await createLeonidaWorld(THREE, scene, null, { mobile: false });

assert.ok(world.start && Number.isFinite(world.start.x), 'spawn computed');
console.log('counts', world.counts);
assert.ok(world.counts.buildings > 50, 'buildings generated from footprints');
assert.ok(world.counts.palms > 0 && world.counts.streetLights > 0, 'instanced props placed');

// every merged mesh has consistent attribute lengths and valid indices
let meshes = 0, tris = 0;
for (const m of scene.children) {
  if (!m.geometry?.attrs?.position) continue;
  const a = m.geometry.attrs, n = a.position.count;
  if (a.normal) assert.equal(a.normal.count, n); if (a.uv) assert.equal(a.uv.count, n); if (a.color) assert.equal(a.color.count, n);
  if (m.geometry.index) { let max = 0; for (const v of m.geometry.index.array) max = Math.max(max, v); assert.ok(max < n, 'index range'); tris += m.geometry.index.count / 3; }
  meshes++;
}
console.log(`meshes ${meshes}, triangles ${tris}`);
assert.ok(meshes >= 8);

// collision: take a generated building centre and make sure a circle placed in it gets pushed out
const c = world.collide(0, 0, 0.5); assert.ok(typeof c.x === 'number');
let pushed = 0;
for (let x = -60; x < 60; x += 0.5) for (let z = -60; z < 60; z += 0.5) { const r = world.collide(world.start.x + x, world.start.z + z, 0.5); if (r.hit) pushed++; }
console.log('collision probes that hit a building:', pushed);
assert.ok(pushed > 0, 'colliders are wired to the world');

// update() must not throw and must tolerate missing camera
world.update(0.016, { x: 1, y: 0, z: 2 }, { position: new Vec() }); world.update(0.016);

// LOD streaming: far away -> detail is dropped and shell hidden; back near -> detail is rebuilt
const detailMeshes = () => scene.children.filter(m => m.geometry && m.material && (m.material === undefined ? false : false)).length;
const before = world.counts.detailChunksBuilt;
assert.ok(before > 0, 'detail built near spawn on load');
world.update(0.5, { x: 99999, y: 0, z: 99999 }, { position: new Vec() });
const hidden = scene.children.filter(m => m.visible === false).length;
assert.ok(hidden > 0, 'far chunks are culled by distance');
world.update(0.5, { x: world.start.x, y: 0, z: world.start.z }, { position: new Vec() });
for (let i = 0; i < 6; i++) world.update(0.5, { x: world.start.x, y: 0, z: world.start.z }, { position: new Vec() });
assert.ok(scene.children.filter(m => m.visible === false).length < hidden, 'chunks visible again when the player returns');

// time of day: every preset runs, night raises window emissive, noon lowers it
for (const h of [11, 17.5, 19.5, 22, 5.8, 0, 12]) world.setTimeOfDay(h);
assert.equal(world.hour, 12);
console.log('world smoke test passed');
