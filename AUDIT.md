# Phase 1 audit — why the world looked like a shapes game

Audited files: `leonida-world.js`, `game.js`, `index.html`, `style.css`, `sw.js` (as of the uploaded `main`).

## Visual problems (original code → cause)
| Symptom | Cause in the original code |
|---|---|
| Buildings are blocks | `ExtrudeGeometry` of each footprint, one flat colour, no windows, doors, roofs or details |
| Flat "map" look | One `MeshStandardMaterial` colour per layer, no textures, no normal/detail maps |
| Roads like paint strips | Roads were 3.2 m (street) wide at world scale, no lane markings, no sidewalks, no curbs |
| Dead water | Flat plane, constant colour, no normals, no sky to reflect |
| Weak lighting | Hemisphere + one directional light; no sky, no environment map; a 1,800 m shadow frustum at 2048² (≈1 px per metre — blurry) and buildings did not cast shadows |
| Empty streets | No vegetation or street furniture |
| Floating UI | 3D region-name sprites hovering over the city |

## Functional bugs found
- **`colliders[]` in `game.js` was never populated** — the player and car passed straight through every building.
- Same-class road ribbons were exactly coplanar → z-fighting where they cross.
- Camera near plane 0.1 with far 5000 → poor depth precision at distance.
- Road ribbons were built from independent quads (gaps on bends, no continuous texture coordinate).

## Performance concerns (not all fixed in this change)
- All map geometry is built up-front on the main thread (no chunking/streaming) — **still open**.
- Shadow pass includes every building mesh (single merged draw per material) — acceptable on desktop, **unmeasured on phones**.
- Map JSON is fetched from `raw.githubusercontent.com` on first launch (offline-after-first-load only).

## Missing (still open)
Terrain elevation (the dataset has none), GLB architecture/vehicle/character assets, traffic, pedestrians, wildlife, audio, weather, night lighting, pause menu, crosswalks/traffic lights, bridge elevation, camera collision.
