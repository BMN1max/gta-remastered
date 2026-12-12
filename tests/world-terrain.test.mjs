import assert from 'node:assert/strict';
import { createTerrainTile } from '../world-terrain.js';

class Attribute {
  constructor(array, itemSize) { this.array = array; this.itemSize = itemSize; this.count = array.length / itemSize; }
}
class Geometry {
  attributes = {};
  setAttribute(name, value) { this.attributes[name] = value; }
  setIndex(value) { this.index = value; }
  computeVertexNormals() { this.normalsComputed = true; }
  computeBoundingSphere() { this.boundsComputed = true; }
}
class Material { constructor(options) { Object.assign(this, options); } }
class Mesh {
  constructor(geometry, material) {
    this.geometry = geometry; this.material = material;
    this.position = { set: (x, y, z) => { this.position.x = x; this.position.y = y; this.position.z = z; } };
    this.userData = {};
  }
}
const THREE = {
  BufferGeometry: Geometry,
  Float32BufferAttribute: Attribute,
  MeshStandardMaterial: Material,
  Mesh
};

const flat = createTerrainTile({
  THREE, heights: [1, 1, 1, 1, 1, 1, 1, 1, 1],
  segmentsX: 2, segmentsZ: 2, tileSize: 512, worldX: -256, worldZ: 768
});
assert.equal(flat.geometry.attributes.position.count, 9);
assert.equal(flat.geometry.attributes.uv.count, 9);
assert.equal(flat.geometry.attributes.color.count, 9);
assert.equal(flat.geometry.index.length, 24);
assert.equal(flat.geometry.normalsComputed, true);
assert.equal(flat.geometry.boundsComputed, true);
assert.deepEqual([flat.position.x, flat.position.y, flat.position.z], [-256, 0, 768]);
assert.equal(flat.userData.minElevation, 1);
assert.equal(flat.userData.maxElevation, 1);
assert.equal(flat.material.vertexColors, true);
assert.equal(flat.material.roughness, 0.96);

// A ridge must produce higher centre elevation and a rockier vertex colour than flat grass.
const ridge = createTerrainTile({
  THREE, heights: [0, 0, 0, 0, 40, 0, 0, 0, 0],
  segmentsX: 2, segmentsZ: 2, tileSize: 20, seaLevel: -10, rockSlope: 0.2
});
assert.equal(ridge.geometry.attributes.position.array[13], 40);
const centerColor = ridge.geometry.attributes.color.array.slice(3, 6);
const flatColor = flat.geometry.attributes.color.array.slice(0, 3);
assert.ok(centerColor[0] < flatColor[0], 'steep terrain blends away from the sandy lowland colour toward rock');

assert.throws(() => createTerrainTile({ THREE, heights: [0], segmentsX: 1, segmentsZ: 1, tileSize: 10 }), /sample count/);
assert.throws(() => createTerrainTile({ THREE, heights: [0, 0, 0, 0], segmentsX: 1, segmentsZ: 1, tileSize: 0 }), /tileSize/);
assert.throws(() => createTerrainTile({ THREE, heights: [0, 0, NaN, 0], segmentsX: 1, segmentsZ: 1, tileSize: 10 }), /finite/);
console.log('world terrain tests passed');
