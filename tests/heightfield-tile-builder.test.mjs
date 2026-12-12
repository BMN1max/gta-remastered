import assert from 'node:assert/strict';
import { parseAsciiGrid, buildHeightfieldTiles } from '../tools/build-heightfield-tiles.mjs';

const asc = `ncols 5
nrows 5
xllcorner 0
yllcorner 0
cellsize 1
NODATA_value -9999
0 1 2 3 4
5 6 7 8 9
10 11 12 13 14
15 16 17 18 19
20 21 22 23 24
`;
const grid = parseAsciiGrid(asc);
assert.equal(grid.ncols,5);
const result = buildHeightfieldTiles(grid,{
  tileSize:2,segmentsPerTile:2,worldOriginX:0,worldNorthZ:5,
  minGX:0,maxGX:1,minGZ:0,maxGZ:1,verticalDatum:'TEST-DATUM'
});
assert.equal(result.payloads.length,4);
const byId = new Map(result.payloads.map(tile=>[tile.gx+','+tile.gz,tile]));
const nw = byId.get('0,0');
const ne = byId.get('1,0');
const sw = byId.get('0,1');
assert.deepEqual(
  [nw.heights[2],nw.heights[5],nw.heights[8]],
  [ne.heights[0],ne.heights[3],ne.heights[6]],
  'east/west neighbours must share identical edge samples'
);
assert.deepEqual(
  [nw.heights[6],nw.heights[7],nw.heights[8]],
  [sw.heights[0],sw.heights[1],sw.heights[2]],
  'north/south neighbours must share identical edge samples'
);
assert.throws(()=>buildHeightfieldTiles(grid,{
  tileSize:2,segmentsPerTile:1,worldOriginX:0,worldNorthZ:5,
  minGX:0,maxGX:0,minGZ:0,maxGZ:0,verticalDatum:'TEST'
}),/sample spacing/);
assert.throws(()=>parseAsciiGrid(asc.replace('ncols 5','ncols 4')),/sample count/);
const nodata = parseAsciiGrid(asc.replace('0 1 2 3 4','-9999 1 2 3 4'));
assert.throws(()=>buildHeightfieldTiles(nodata,{
  tileSize:2,segmentsPerTile:2,worldOriginX:0,worldNorthZ:5,
  minGX:0,maxGX:0,minGZ:0,maxGZ:0,verticalDatum:'TEST'
}),/NODATA/);
console.log('heightfield tile builder tests passed');
