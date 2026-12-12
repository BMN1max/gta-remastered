/* GTA Remastered — manifest-driven GLB world tile streamer.
   This module is intentionally independent of the current map renderer so it can be
   tested without WebGL and integrated incrementally once real tile payloads exist. */

function keyOf(tile) {
  return tile.id || (tile.gx + ',' + tile.gz);
}

function disposeTree(root) {
  if (!root || typeof root.traverse !== 'function') return;
  const geometries = new Set();
  const materials = new Set();
  const textures = new Set();
  root.traverse(object => {
    if (object.geometry) geometries.add(object.geometry);
    const list = Array.isArray(object.material) ? object.material : object.material ? [object.material] : [];
    for (const material of list) {
      materials.add(material);
      for (const value of Object.values(material)) {
        if (value && value.isTexture) textures.add(value);
      }
    }
  });
  for (const texture of textures) texture.dispose?.();
  for (const material of materials) material.dispose?.();
  for (const geometry of geometries) geometry.dispose?.();
}

function validateManifest(manifest) {
  if (!manifest || manifest.version !== 1 || !Number.isFinite(manifest.tileSize) || manifest.tileSize <= 0 || !Array.isArray(manifest.tiles)) {
    throw new TypeError('Invalid world tile manifest: expected version 1, positive tileSize and tiles array');
  }
  const seen = new Set();
  for (const tile of manifest.tiles) {
    if (!tile || typeof tile.url !== 'string' || !tile.url || !Number.isFinite(tile.x) || !Number.isFinite(tile.z)) {
      throw new TypeError('Invalid world tile: each tile needs url, x and z');
    }
    const key = keyOf(tile);
    if (seen.has(key)) throw new TypeError('Duplicate world tile id: ' + key);
    seen.add(key);
  }
}

/**
 * @param {object} options
 * @param {object} options.scene Three.js scene or compatible scene object.
 * @param {object} options.loader GLTFLoader-compatible object with loadAsync(url).
 * @param {object} options.manifest { version: 1, tileSize: metres, tiles: [{id,x,z,url}] }.
 * @param {boolean} [options.mobile]
 * @param {number} [options.loadRadius]
 * @param {number} [options.unloadRadius]
 * @param {number} [options.maxConcurrent]
 * @param {function} [options.onTileState]
 */
export function createWorldStreamer(options) {
  const { scene, loader, manifest } = options || {};
  if (!scene || typeof scene.add !== 'function' || typeof scene.remove !== 'function') throw new TypeError('World streamer needs a scene with add/remove');
  if (!loader || typeof loader.loadAsync !== 'function') throw new TypeError('World streamer needs a GLTFLoader-compatible loadAsync');
  validateManifest(manifest);

  const mobile = !!options.mobile;
  const tileSize = manifest.tileSize;
  const loadRadius = options.loadRadius ?? (mobile ? 900 : 1450);
  const unloadRadius = options.unloadRadius ?? (mobile ? 1450 : 2200);
  const maxConcurrent = options.maxConcurrent ?? (mobile ? 2 : 4);
  const retryDelayMs = options.retryDelayMs ?? 5000;
  if (!Number.isFinite(loadRadius) || loadRadius <= 0 ||
      !Number.isFinite(unloadRadius) || unloadRadius <= loadRadius ||
      !Number.isInteger(maxConcurrent) || maxConcurrent < 1 ||
      !Number.isFinite(retryDelayMs) || retryDelayMs < 0) {
    throw new RangeError('Expected positive loadRadius, larger unloadRadius, positive integer maxConcurrent and non-negative retryDelayMs');
  }

  const cells = new Map();
  const entries = new Map();
  const queue = [];
  const queued = new Set();
  let activeLoads = 0;
  let disposed = false;
  let focus = { x: 0, z: 0 };
  let lastSchedule = 0;

  for (const tile of manifest.tiles) {
    const id = keyOf(tile);
    const cell = Math.floor(tile.x / tileSize) + ',' + Math.floor(tile.z / tileSize);
    if (!cells.has(cell)) cells.set(cell, []);
    cells.get(cell).push(tile);
    entries.set(id, { id, tile, state: 'idle', root: null, error: null, retryAt: 0, distance: Infinity });
  }

  const emit = (entry, state, error = null) => {
    entry.state = state;
    entry.error = error;
    options.onTileState?.({ id: entry.id, state, error });
  };

  const unload = entry => {
    if (entry.root) {
      scene.remove(entry.root);
      disposeTree(entry.root);
      entry.root = null;
    }
    emit(entry, 'idle');
  };

  const pump = () => {
    if (disposed) return;
    while (activeLoads < maxConcurrent && queue.length) {
      queue.sort((a, b) => a.distance - b.distance);
      const entry = queue.shift();
      if (!entry) continue;
      queued.delete(entry.id);
      if (entry.state === 'loading' || entry.state === 'loaded') continue;
      // A queued tile may have become stale while another request was in flight.
      // Do not spend bandwidth loading it unless it is still inside the load radius.
      if (entry.distance > loadRadius) continue;
      emit(entry, 'loading');
      activeLoads++;
      Promise.resolve().then(() => loader.loadAsync(entry.tile.url)).then(gltf => {
        const root = gltf?.scene || gltf?.scenes?.[0];
        if (!root) throw new Error('Tile GLB has no scene: ' + entry.tile.url);
        const d = Math.hypot(entry.tile.x - focus.x, entry.tile.z - focus.z);
        if (disposed || d > unloadRadius) {
          disposeTree(root);
          emit(entry, 'idle');
          return;
        }
        entry.root = root;
        scene.add(root);
        emit(entry, 'loaded');
      }).catch(error => {
        entry.retryAt = Date.now() + retryDelayMs;
        emit(entry, 'failed', error);
      }).finally(() => {
        activeLoads--;
        pump();
      });
    }
  };

  function update(nextFocus, force = false) {
    if (disposed) return getStats();
    if (!nextFocus || !Number.isFinite(nextFocus.x) || !Number.isFinite(nextFocus.z)) return getStats();
    focus = { x: nextFocus.x, z: nextFocus.z };
    const now = Date.now();
    if (!force && now - lastSchedule < 180) return getStats();
    lastSchedule = now;

    const cellRadius = Math.ceil(unloadRadius / tileSize) + 1;
    const cx = Math.floor(focus.x / tileSize);
    const cz = Math.floor(focus.z / tileSize);
    const candidates = [];
    for (let gx = cx - cellRadius; gx <= cx + cellRadius; gx++) {
      for (let gz = cz - cellRadius; gz <= cz + cellRadius; gz++) {
        const bucket = cells.get(gx + ',' + gz);
        if (bucket) candidates.push(...bucket);
      }
    }

    const candidateIds = new Set();
    // Drop stale queued work before adding this frame's priorities.
    for (let i = queue.length - 1; i >= 0; i--) {
      const queuedEntry = queue[i];
      if (Math.hypot(queuedEntry.tile.x - focus.x, queuedEntry.tile.z - focus.z) > loadRadius) {
        queue.splice(i, 1);
        queued.delete(queuedEntry.id);
      }
    }
    for (const tile of candidates) {
      const id = keyOf(tile);
      candidateIds.add(id);
      const entry = entries.get(id);
      const d = Math.hypot(tile.x - focus.x, tile.z - focus.z);
      entry.distance = d;
      if (d > unloadRadius) {
        if (entry.state === 'loaded') unload(entry);
        continue;
      }
      if (d <= loadRadius && entry.state !== 'loaded' && entry.state !== 'loading' && !queued.has(id) && (entry.state !== 'failed' || now >= entry.retryAt)) {
        queue.push(entry);
        queued.add(id);
      }
    }

    // A tile can leave the local candidate cells after a long teleport.
    for (const entry of entries.values()) {
      if (!candidateIds.has(entry.id) && entry.state === 'loaded') unload(entry);
    }
    pump();
    return getStats();
  }

  function getStats() {
    let loaded = 0, loading = 0, failed = 0, queuedCount = 0;
    for (const entry of entries.values()) {
      if (entry.state === 'loaded') loaded++;
      else if (entry.state === 'loading') loading++;
      else if (entry.state === 'failed') failed++;
    }
    queuedCount = queued.size;
    return { total: entries.size, loaded, loading, failed, queued: queuedCount, activeLoads, disposed };
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    queue.length = 0;
    queued.clear();
    for (const entry of entries.values()) if (entry.root) unload(entry);
  }

  return { update, dispose, getStats };
}
