import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { splitGeoJSON } from '../tools/split-world-geojson.mjs';

const dir=await mkdtemp(path.join(os.tmpdir(),'bmn-world-'));
try {
  const input={type:'FeatureCollection',features:[
    {type:'Feature',properties:{kind:'road'},geometry:{type:'LineString',coordinates:[[-10,10],[1030,10]]}},
    {type:'Feature',properties:{kind:'building'},geometry:{type:'Polygon',coordinates:[[[20,20],[80,20],[80,80],[20,80],[20,20]]]}},
    {type:'Feature',properties:{kind:'poi'},geometry:{type:'Point',coordinates:[600,600]}}
  ]};
  const index=await splitGeoJSON(input,dir,{tileSize:512,minX:0,minZ:0,maxX:1024,maxZ:1024});
  assert.equal(index.tiles.length,3,'cross-tile road and point create three tile payloads');
  const west=JSON.parse(await readFile(path.join(dir,'0_0.geojson'),'utf8'));
  const east=JSON.parse(await readFile(path.join(dir,'1_0.geojson'),'utf8'));
  assert.equal(west.features.length,2);
  assert.equal(east.features.length,1);
  assert.deepEqual(west.features.find(f=>f.properties.kind==='road').geometry.coordinates[0],[0,10]);
  assert.deepEqual(east.features.find(f=>f.properties.kind==='road').geometry.coordinates.at(-1),[1024,10]);
  const indexFile=JSON.parse(await readFile(path.join(dir,'tile-index.json'),'utf8'));
  assert.equal(indexFile.tiles.length,3);
  console.log('world GeoJSON tile pipeline tests passed');
} finally { await rm(dir,{recursive:true,force:true}); }
