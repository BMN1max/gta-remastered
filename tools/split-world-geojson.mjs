#!/usr/bin/env node
/**
 * Split projected GeoJSON into clipped 512m world tiles.
 *
 * Input coordinates are metres in the game's X/Z plane. The script deliberately
 * does not download data or assume a real-world origin: source acquisition,
 * projection and licensing remain explicit upstream steps.
 *
 * Usage:
 *   node tools/split-world-geojson.mjs input.geojson public/world-data
 *     --tile-size 512 --min-x -256 --min-z -256 --max-x 1280 --max-z 1280
 */
import fs from 'node:fs/promises';
import path from 'node:path';

function parseArgs(argv) {
  const positional = [], opts = { tileSize: 512 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2).replace(/-([a-z])/g, (_, c) => c.toUpperCase());
      const value = Number(argv[++i]);
      if (!Number.isFinite(value)) throw new Error('Expected numeric value after ' + a);
      opts[key] = value;
    } else positional.push(a);
  }
  if (positional.length !== 2) throw new Error('Usage: node tools/split-world-geojson.mjs input.geojson output-dir [--tile-size 512 --min-x N --min-z N --max-x N --max-z N]');
  if (!(opts.tileSize > 0)) throw new Error('--tile-size must be positive');
  return { input: positional[0], output: positional[1], opts };
}
const inside = (p, b) => p[0] >= b.minX && p[0] <= b.maxX && p[1] >= b.minZ && p[1] <= b.maxZ;
function clipSegment(a, c, b) {
  const dx = c[0] - a[0], dz = c[1] - a[1];
  let t0 = 0, t1 = 1;
  const p = [-dx, dx, -dz, dz], q = [a[0]-b.minX, b.maxX-a[0], a[1]-b.minZ, b.maxZ-a[1]];
  for (let i=0;i<4;i++) {
    if (p[i] === 0) { if (q[i] < 0) return null; continue; }
    const r = q[i] / p[i];
    if (p[i] < 0) { if (r > t1) return null; if (r > t0) t0 = r; }
    else { if (r < t0) return null; if (r < t1) t1 = r; }
  }
  return [[a[0]+t0*dx,a[1]+t0*dz], [a[0]+t1*dx,a[1]+t1*dz]];
}
function clipLine(line, b) {
  const parts=[]; let current=[];
  for (let i=1;i<line.length;i++) {
    const seg=clipSegment(line[i-1],line[i],b);
    if (!seg) { if(current.length>1) parts.push(current); current=[]; continue; }
    const [a,c]=seg;
    if (!current.length) current=[a,c];
    else if (Math.abs(current[current.length-1][0]-a[0])<1e-7 && Math.abs(current[current.length-1][1]-a[1])<1e-7) current.push(c);
    else { if(current.length>1) parts.push(current); current=[a,c]; }
  }
  if(current.length>1) parts.push(current);
  return parts;
}
function clipRing(ring,b) {
  let pts=ring.slice(0,-1);
  const edges=[
    { inside:p=>p[0]>=b.minX, hit:(a,c)=>[b.minX,a[1]+(c[1]-a[1])*(b.minX-a[0])/(c[0]-a[0])]},
    { inside:p=>p[0]<=b.maxX, hit:(a,c)=>[b.maxX,a[1]+(c[1]-a[1])*(b.maxX-a[0])/(c[0]-a[0])]},
    { inside:p=>p[1]>=b.minZ, hit:(a,c)=>[a[0]+(c[0]-a[0])*(b.minZ-a[1])/(c[1]-a[1]),b.minZ]},
    { inside:p=>p[1]<=b.maxZ, hit:(a,c)=>[a[0]+(c[0]-a[0])*(b.maxZ-a[1])/(c[1]-a[1]),b.maxZ]}
  ];
  for(const e of edges){
    const input=pts; pts=[]; if(!input.length) break;
    let prev=input[input.length-1], prevIn=e.inside(prev);
    for(const cur of input){
      const curIn=e.inside(cur);
      if(curIn){if(!prevIn) pts.push(e.hit(prev,cur));pts.push(cur);}
      else if(prevIn) pts.push(e.hit(prev,cur));
      prev=cur;prevIn=curIn;
    }
  }
  if(pts.length<3) return null;
  const out=[...pts,pts[0]];
  return out;
}
function clipGeometry(g,b) {
  if(!g) return null;
  const point=p=>inside(p,b)?p:null;
  switch(g.type){
    case 'Point': {const p=point(g.coordinates);return p?{type:'Point',coordinates:p}:null;}
    case 'MultiPoint': {const c=g.coordinates.filter(p=>inside(p,b));return c.length?{type:'MultiPoint',coordinates:c}:null;}
    case 'LineString': {const parts=clipLine(g.coordinates,b);return parts.length===1?{type:'LineString',coordinates:parts[0]}:parts.length?{type:'MultiLineString',coordinates:parts}:null;}
    case 'MultiLineString': {const c=g.coordinates.flatMap(l=>clipLine(l,b));return c.length?{type:'MultiLineString',coordinates:c}:null;}
    case 'Polygon': {const rings=g.coordinates.map(r=>clipRing(r,b)).filter(Boolean);return rings.length?{type:'Polygon',coordinates:rings}:null;}
    case 'MultiPolygon': {const polys=g.coordinates.map(poly=>poly.map(r=>clipRing(r,b)).filter(Boolean)).filter(p=>p.length);return polys.length?{type:'MultiPolygon',coordinates:polys}:null;}
    case 'GeometryCollection': {const geometries=g.geometries.map(x=>clipGeometry(x,b)).filter(Boolean);return geometries.length?{type:'GeometryCollection',geometries}:null;}
    default: return null;
  }
}
function bboxOf(g) {
  let minX=Infinity,minZ=Infinity,maxX=-Infinity,maxZ=-Infinity;
  const visit=c=>{if(Array.isArray(c)&&typeof c[0]==='number'){minX=Math.min(minX,c[0]);maxX=Math.max(maxX,c[0]);minZ=Math.min(minZ,c[1]);maxZ=Math.max(maxZ,c[1]);}else if(Array.isArray(c)) c.forEach(visit);};
  if(g.type==='GeometryCollection') g.geometries.forEach(x=>{const b=bboxOf(x);minX=Math.min(minX,b.minX);minZ=Math.min(minZ,b.minZ);maxX=Math.max(maxX,b.maxX);maxZ=Math.max(maxZ,b.maxZ);});
  else visit(g.coordinates);
  return {minX,minZ,maxX,maxZ};
}
function transformGeometry(g, transform) {
  if(!g)return g;
  const map=p=>[p[0]*transform.scale-transform.originX,p[1]*transform.scale-transform.originZ,...p.slice(2)];
  const walk=c=>Array.isArray(c)&&typeof c[0]==='number'?map(c):c.map(walk);
  if(g.type==='GeometryCollection')return {...g,geometries:g.geometries.map(x=>transformGeometry(x,transform))};
  return {...g,coordinates:walk(g.coordinates)};
}
export async function splitGeoJSON(collection, outputDir, options={}) {
  if(!collection||collection.type!=='FeatureCollection'||!Array.isArray(collection.features))throw new TypeError('Input must be a GeoJSON FeatureCollection');
  const tileSize=options.tileSize??512;
  const bounds={minX:options.minX??-30000,minZ:options.minZ??-30000,maxX:options.maxX??30000,maxZ:options.maxZ??30000};
  if(!(tileSize>0)||!(bounds.maxX>bounds.minX)||!(bounds.maxZ>bounds.minZ))throw new RangeError('Invalid tile size or world bounds');
  const transform={scale:options.scale??1,originX:options.originX??0,originZ:options.originZ??0};
  const buckets=new Map();
  for(const raw of collection.features){
    if(!raw.geometry)continue;
    const feature={...raw,geometry:transformGeometry(raw.geometry,transform)};
    const bb=bboxOf(feature.geometry);
    if(!Number.isFinite(bb.minX))continue;
    const gx0=Math.floor((Math.max(bb.minX,bounds.minX)-bounds.minX)/tileSize);
    const gz0=Math.floor((Math.max(bb.minZ,bounds.minZ)-bounds.minZ)/tileSize);
    const clippedMaxX=Math.min(bb.maxX,bounds.maxX);
    const clippedMaxZ=Math.min(bb.maxZ,bounds.maxZ);
    // Treat a non-zero extent ending exactly on a tile edge as belonging to
    // the preceding tile too, but avoid creating a zero-width extra tile.
    const edgeEpsilon=1e-9;
    const gx1=Math.floor(((clippedMaxX>bb.minX?clippedMaxX-edgeEpsilon:clippedMaxX)-bounds.minX)/tileSize);
    const gz1=Math.floor(((clippedMaxZ>bb.minZ?clippedMaxZ-edgeEpsilon:clippedMaxZ)-bounds.minZ)/tileSize);
    for(let gx=gx0;gx<=gx1;gx++)for(let gz=gz0;gz<=gz1;gz++){
      const tileBounds={minX:bounds.minX+gx*tileSize,minZ:bounds.minZ+gz*tileSize,maxX:Math.min(bounds.maxX,bounds.minX+(gx+1)*tileSize),maxZ:Math.min(bounds.maxZ,bounds.minZ+(gz+1)*tileSize)};
      const geometry=clipGeometry(feature.geometry,tileBounds);
      if(!geometry)continue;
      const id=gx+'_'+gz;
      if(!buckets.has(id))buckets.set(id,{id,gx,gz,x:(tileBounds.minX+tileBounds.maxX)/2,z:(tileBounds.minZ+tileBounds.maxZ)/2,features:[]});
      buckets.get(id).features.push({...feature,geometry});
    }
  }
  await fs.mkdir(outputDir,{recursive:true});
  const tiles=[];
  for(const tile of buckets.values()){
    const file=path.join(outputDir,tile.id+'.geojson');
    await fs.writeFile(file,JSON.stringify({type:'FeatureCollection',features:tile.features}));
    tiles.push({id:tile.id,gx:tile.gx,gz:tile.gz,x:tile.x,z:tile.z,url:path.basename(file),featureCount:tile.features.length});
  }
  const index={version:1,tileSize,bounds,coordinateSystem:'projected-metres-xz',tiles};
  await fs.writeFile(path.join(outputDir,'tile-index.json'),JSON.stringify(index,null,2));
  return index;
}
if(import.meta.url===new URL(process.argv[1], 'file:').href){
  const {input,output,opts}=parseArgs(process.argv.slice(2));
  const source=JSON.parse(await fs.readFile(input,'utf8'));
  const index=await splitGeoJSON(source,output,opts);
  console.log('Wrote '+index.tiles.length+' clipped GeoJSON tiles to '+output);
}
