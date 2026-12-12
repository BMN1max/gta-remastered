import assert from 'node:assert/strict';
import { buildHeightfieldTile, validateHeightfieldTile, HEIGHTFIELD_FORMAT } from '../world-heightfield.js';

class Attribute { constructor(array, itemSize) { this.array=array; this.itemSize=itemSize; this.count=array.length/itemSize; } }
class Geometry {
  attributes={};
  setAttribute(k,v){this.attributes[k]=v;}
  setIndex(v){this.index=v;}
  computeVertexNormals(){this.normalsComputed=true;}
  computeBoundingSphere(){this.boundsComputed=true;}
}
class Material { constructor(options){Object.assign(this,options);} }
class Mesh {
  constructor(geometry,material){this.geometry=geometry;this.material=material;this.position={set:(x,y,z)=>Object.assign(this.position,{x,y,z})};this.userData={};}
}
const THREE={BufferGeometry:Geometry,Float32BufferAttribute:Attribute,MeshStandardMaterial:Material,Mesh};
const payload={
  format:HEIGHTFIELD_FORMAT,version:1,tileSize:512,segmentsX:2,segmentsZ:2,
  gx:4,gz:7,x:2048,z:3584,coordinateSystem:'projected-metres-xz',
  units:'metres',verticalDatum:'NAVD88',heights:[0,1,2,1,2,3,2,3,4]
};
const valid=validateHeightfieldTile(payload,{tileSize:512,gx:4,gz:7,x:2048,z:3584});
assert.equal(valid.minElevation,0);
assert.equal(valid.maxElevation,4);
const mesh=buildHeightfieldTile(THREE,payload);
assert.equal(mesh.userData.terrainTile,true);
assert.deepEqual([mesh.position.x,mesh.position.z],[2048,3584]);
assert.equal(mesh.userData.minElevation,0);
assert.equal(mesh.userData.maxElevation,4);
assert.throws(()=>validateHeightfieldTile({...payload,verticalDatum:''}),/vertical datum/);
assert.throws(()=>validateHeightfieldTile({...payload,heights:[0]}),/sample count/);
assert.throws(()=>validateHeightfieldTile({...payload,heights:[0,1,2,1,2,3,2,3,Infinity]}),/non-finite/);
assert.throws(()=>validateHeightfieldTile(payload,{gx:3}),/gx/);
assert.throws(()=>validateHeightfieldTile({...payload,coordinateSystem:'lat-long'}),/projected metre/);
console.log('world heightfield payload tests passed');
