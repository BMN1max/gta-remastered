import assert from 'node:assert/strict';
import { createWorldStreamer } from '../world-streamer.js';

const makeRoot = id => ({
  id,
  disposed: false,
  traverse(fn) { fn(this); },
  geometry: { dispose() { this.disposed = true; } },
  material: { dispose() { this.disposed = true; } }
});

const scene = {
  children: [],
  add(root) { if (!this.children.includes(root)) this.children.push(root); },
  remove(root) { this.children = this.children.filter(x => x !== root); }
};
const loaded = [];
const loader = {
  async loadAsync(url) {
    const root = makeRoot(url);
    loaded.push(root);
    return { scene: root };
  }
};
const manifest = {
  version: 1,
  tileSize: 512,
  tiles: [
    { id: '0_0', x: 0, z: 0, url: '/world/0_0.glb' },
    { id: '1_0', x: 512, z: 0, url: '/world/1_0.glb' },
    { id: '2_0', x: 1024, z: 0, url: '/world/2_0.glb' },
    { id: '5_5', x: 2560, z: 2560, url: '/world/5_5.glb' }
  ]
};

const streamer = createWorldStreamer({
  scene, loader, manifest, loadRadius: 600, unloadRadius: 900, maxConcurrent: 2
});
streamer.update({ x: 0, z: 0 }, true);
await new Promise(resolve => setImmediate(resolve));
await new Promise(resolve => setImmediate(resolve));
assert.equal(streamer.getStats().loaded, 2, 'loads nearby tiles but not distant tiles');
assert.equal(scene.children.length, 2, 'adds loaded GLBs to the scene');

streamer.update({ x: 1600, z: 0 }, true);
await new Promise(resolve => setImmediate(resolve));
await new Promise(resolve => setImmediate(resolve));
assert.equal(streamer.getStats().loaded, 1, 'unloads old tiles and loads the newly nearby tile');
assert.ok(loaded.some(root => root.id === '/world/0_0.glb' && root.geometry.disposed), 'unloaded tile geometry is disposed');

// A queued tile that becomes stale before its turn must not be fetched.
const staleLoads = [];
let releaseFirst;
const gatedLoader = {
  loadAsync(url) {
    staleLoads.push(url);
    if (url === '/world/0_0.glb') return new Promise(resolve => { releaseFirst = () => resolve({ scene: makeRoot(url) }); });
    return Promise.resolve({ scene: makeRoot(url) });
  }
};
const staleStreamer = createWorldStreamer({
  scene: { add() {}, remove() {} }, loader: gatedLoader,
  manifest: { version: 1, tileSize: 512, tiles: [
    { id: 'a', x: 0, z: 0, url: '/world/0_0.glb' },
    { id: 'b', x: 512, z: 0, url: '/world/1_0.glb' }
  ] },
  loadRadius: 600, unloadRadius: 900, maxConcurrent: 1
});
staleStreamer.update({ x: 0, z: 0 }, true);
await new Promise(resolve => setImmediate(resolve));
staleStreamer.update({ x: 2000, z: 0 }, true);
releaseFirst();
await new Promise(resolve => setImmediate(resolve));
await new Promise(resolve => setImmediate(resolve));
assert.deepEqual(staleLoads, ['/world/0_0.glb'], 'stale queued tile is discarded without a network request');
staleStreamer.dispose();

assert.throws(() => createWorldStreamer({ scene, loader, manifest, loadRadius: 900, unloadRadius: 800 }), /positive loadRadius/);
streamer.dispose();
assert.equal(streamer.getStats().loaded, 0, 'dispose removes all loaded tiles');
assert.equal(scene.children.length, 0, 'dispose removes roots from the scene');

assert.throws(() => createWorldStreamer({ scene, loader, manifest: { version: 2, tileSize: 512, tiles: [] } }), /Invalid world tile manifest/);
console.log('world-streamer tests passed');
