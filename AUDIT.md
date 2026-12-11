# AUDIT — Phase 2B (read first) 

Scope reviewed: Phase 1 + Phase 2A code as delivered (`leonida-world.js`, `city-gen.js`, `arch.js`, `geom.js`, `textures.js`,
`atmosphere.js`, `game.js`, `index.html`, `style.css`, `sw.js`) and the tests. Nothing here was verified in a running 3D
browser session: this environment has no WebGL/Three.js and no network. Findings below come from reading code and running unit tests.

## 1. Status against the Phase 2B brief
| Brief item | Status |
|---|---|
| Two original playable protagonists | **Implemented as a system** (roster, manager, per-character state). **Not finished as art**: no authored human models exist yet. |
| Realistic human faces / hands / clothing / hair / facial expressions | **Not implemented.** Needs authored GLBs (pipeline in `assets/characters/README.md`). Cannot be produced by code. |
| Rigged skeleton + idle/walk/run/sprint/jump/turn animation | **Implemented**: clip loader, regex clip mapping, weight blending by real speed, stride-matched playback, animation LOD. **Untested with a real rigged asset** (the stand-in may only contain idle+walk; missing clips are remapped). |
| Character switching (desktop + mobile) | **Implemented and unit-tested** (Tab / Q / 1 / 2, on-screen SWITCH button showing the other protagonist's name). Not tested on a device. |
| Inactive protagonist stays in the world; state preserved | **Implemented, tested** (position, yaw, speed, seat all stored per character). |
| Both can enter / exit vehicles | **Implemented, tested** (one driver per car, exit beside the car and never inside a building). |
| Smooth camera transition on switch | **Implemented, tested** (speed-capped glide; clean cut beyond 150 m). |
| Realistic movement (acceleration, turning, no sliding) | **Implemented, tested** (see §3). |
| Camera collision | **Implemented, tested** against building footprints (see §4). Not against props/cars/trees. |
| Part 1 ground & road realism (crosswalks, manholes, drains, repairs, puddles, wet reflections, dirt/gravel/mud, transitions) | **Not implemented in this pass.** Audit in §2. |
| Part 1 building realism beyond Phase 2A (recessed window geometry, chipped paint, AO maps, arches/columns) | **Not implemented in this pass.** Audit in §2. |
| Texture compression (KTX2) | **Not implemented** — needs offline tooling. |
| Screenshots from the running game | **Not possible here** (no WebGL). None are provided; none of the reference images are screenshots of this game. |

## 2. Why the world still does not look AAA (code-level audit)
**Ground / roads**
- Asphalt is a single 256² canvas texture per road class tiled every 12 m: no macro-variation, so long roads show visible repetition.
- No crosswalks, stop lines, manholes, drains, patched asphalt, kerbs as geometry or junction markings. Intersections are overlapping ribbons.
- Sidewalks are a lower ribbon under the road, i.e. no kerb height or kerb face geometry.
- Land is one flat grass texture; there is no soil/gravel/mud/dirt-road material, no splat blending between asphalt/pavement/grass/sand, no terrain elevation (the dataset has none).
- No puddles, no wet-road roughness/reflection response; rain is not implemented.

**Buildings**
- Windows are texture cells; recess depth is faked with sills, ledges and fins. From grazing angles they read as flat.
- Weathering is baked into the albedo tile plus a vertex-colour grime band; no chipped paint, no ambient-occlusion map, no per-building decals.
- Footprints come from the dataset, so many are small rectangles; the generator varies style/height but the underlying plan shapes repeat.
- Arches and free-standing columns exist only as entrance columns; no arcaded storefronts.

**Lighting / atmosphere**
- Sky, haze, PMREM reflections and shadows exist but have never been seen rendered; exposure and bloom-free look are unverified.
- Streetlights do not emit light at night. No volumetric/cloud shadows.

**Characters (the biggest gap)**
- Before this phase the player was a primitive mannequin with a remote stand-in GLB on top. Both protagonists now share that stand-in until authored models arrive. **They do not look like finished human characters.**

## 3. Movement findings and changes
- Old behaviour: heading snapped instantly to input, speed was a constant, no sprint input on touch, no Space jump, keyboard S walked backwards while facing the camera.
- New: `movement.js` — velocity-based, accel 12 m/s², decel 16 m/s², turn rate 14→5.5 rad/s with speed, braking before a 180° reversal, speed scaled by heading alignment, jump with gravity and a landing state, collision with sliding. Touch: stick <55 % walks, up to full run, ≥93 % sprints.
- Verified by 10 unit tests including a lateral-slide check (movement stays along facing).

## 4. Camera findings and changes
- Old: lerp towards a fixed offset; no collision, no shoulder offset, fixed FOV.
- New: `camera-rig.js` — over-the-shoulder offset (shortened if it would poke into a wall), footprint raycast pulls the camera in (snap in / ease out), final safety re-cast after damping, speed FOV, vehicle yaw auto-follow, slower blend on switch.
- Verified over 16,000 randomised camera steps (random positions, yaws, movement): the camera never ended inside a building.
- Limitation: collision is 2-D against footprints; it ignores building height, props, vehicles and trees.

## 5. Performance and memory notes
- Characters: one `AnimationMixer` per character; the inactive one updates at 15 Hz beyond 40 m and not at all beyond 120 m.
- Inactive characters cost one collision query per frame.
- Unchanged from 2A: chunked buildings, on-demand detail, quantised vertex format (~22 MB base shell estimate).
- Legacy dead code removed from `game.js` (unused asphalt/stucco canvas generators, `addRoad`, `addBuilding`, `palm`, the primitive `createPerson`): ~5 KB less and no wasted start-up canvas drawing.

## 6. Reference-image policy
The four attached images show named characters from an existing commercial game. I did **not** build 3D likenesses of those characters or copy their designs; doing so would be reproducing someone else's copyrighted characters. The roster contains two original protagonists. The images were used only as a general mood/style direction (modern, warm, coastal, casual streetwear).

---

# Earlier audit (Phase 1)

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
