# World Architecture — 60 × 60 km Photoreal Leonida

## Goal

Build an original, commercially distributable open-world environment for the existing Three.js game. Target footprint: 60,000 × 60,000 metres (3,600 km²). This is a streamed world, not a single scene or a single giant GLB.

The visual target is photorealistic coastal-America/Florida-inspired scenery. The world must remain original: no Rockstar meshes, textures, maps, logos, named characters, or extracted game files.

## Repository audit (current main)

The current game already has a useful prototype foundation:

- Three.js 0.160.0 browser renderer and existing mobile controls.
- Existing Leonida community map data: 6,337 road features, 3,496 surface features (including 2,634 building footprints), 762 land polygons, and 1,021 places.
- Procedural architecture in city-gen.js / arch.js.
- Procedural PBR-style canvas textures in textures.js.
- Shader sky/cloud layer and PMREM sky reflections in atmosphere.js.
- Scrolling water normal map, day/night lighting, building collision grid, and distance-based building detail.

Important measured limitation: the pinned source data coordinates span approximately 377.88 × 546.25 map units. At the current MAP_SCALE of 4.4, that is about 1.66 × 2.40 km. WORLD_LIMITS is about 1.78 × 2.50 km. This is a small prototype region, not a 60 × 60 km world.

Important implementation limitation: the current code builds the full land, road network, building base shells, and street props up front. It hides distant building chunks and lazily creates nearby building details, but it is not yet true world-tile streaming.

## Coordinate and tile standard

- World footprint: 60,000 × 60,000 metres.
- Local origin: world centre (0, 0, 0); Three.js Y is up.
- Tile edge: 512 metres; nominal grid: 118 × 118 tiles (13,924 tiles, with edge tiles clipped to the world boundary).
- Tile identity: stable integer grid coordinates, not array indices.
- Tile payloads are independent and versioned. A tile must load or fail without blocking neighbouring tiles.
- Use a manifest as the source of truth; never hard-code a list of thousands of assets in game.js.

## Tile payload contract

Each tile should eventually contain:

1. terrain.glb or quantized height data plus material layers;
2. structures.glb with static building shells grouped by material and LOD;
3. streets.glb with roads, sidewalks, kerbs, junction markings, bridges and tunnels;
4. nature.glb or instance data for trees, bushes, grass, rocks and debris;
5. water.glb or water polygons/flow vectors for rivers, canals, lakes, beaches and shoreline;
6. collision.bin (or compact JSON during development) for driving and walking collision;
7. navigation data for roads, pedestrian paths and later NPC routing;
8. POI metadata for shops, homes, police, hospitals, airport, ports, fire stations and mission locations;
9. a tile metadata file recording source attribution, licences, build version and content hashes.

Large textures should be shared atlases or KTX2/Basis files, not duplicated per tile. Static geometry should be merged by material within each tile. Repeated props should use InstancedMesh.

## Runtime streaming policy

- Mobile initial target: 3 × 3 nearby tiles, with a small prefetch ring; 2 concurrent tile loads.
- Desktop initial target: 5 × 5 nearby tiles; 4 concurrent tile loads.
- Keep a wider unload radius than load radius to prevent edge thrashing.
- Prioritise tiles in the direction of travel and nearer to the camera.
- LOD0: near-player hero buildings and street detail.
- LOD1: simplified building and vegetation geometry at medium range.
- LOD2: merged silhouettes / impostors at long range.
- Horizon: low-cost terrain silhouette and atmosphere; no full-detail geometry.
- Evict tile GPU resources when outside the retention radius; dispose geometries, materials and textures.
- Never create thousands of meshes or shadow casters in one frame. Build a bounded number of tiles per frame.
- Shadows are local to the player/camera; distant tiles do not cast real-time shadows.
- Mobile quality adapts to device pixel ratio, GPU timing, memory pressure and thermal slowdown.

## Visual systems

### Terrain and ground
Use real elevation data where available, then blend original terrain layers: grass, scrub, sand, rock, mud, marsh, gravel and asphalt shoulders. Add slope-aware material selection, macro-colour variation, normal/detail maps, and terrain LOD. Keep collision height sampling consistent with rendered terrain.

### Roads and structures
Build continuous road ribbons with lane markings, junctions, kerbs, drains, pothole/patch decals, wetness response and correct bridge/tunnel elevation. Procedural buildings need varied footprints, rooflines, facade modules, glass/roughness variation, balconies, AC units, signs, grime and window emissive states. Hero buildings and landmarks should use authored GLB assets with explicit redistribution licences.

### Water
Use a separate water system for ocean, beaches, rivers, canals, lakes and marshes. Ocean uses multi-scale normals, Fresnel reflection, depth colour and shoreline foam. Rivers use per-segment flow direction/speed, scrolling normal maps and foam near banks. Water effects are runtime shaders; a static map file cannot supply flowing water by itself.

### Atmosphere and weather
Extend the existing sky shader with cloud layers, sun/moon path, fog, humidity and weather presets. Rain, storms, lightning, dust, sand gusts, smoke, leaves and spray should be pooled particle systems with strict mobile budgets. Glass uses physically based roughness/metalness and reflection probes/environment maps; avoid expensive screen-space effects on mobile.

### Ecology and ambience
Use biome-specific vegetation palettes and instanced trees/grass. Add wind deformation, shoreline plants, mangroves, forest undergrowth, rocks, birds and ambient audio. Wildlife and traffic are separate simulation systems with distance-based activation.

## Geographic and asset sources

- OpenStreetMap: roads, building footprints, land use and POIs. ODbL attribution and share-alike obligations must be reviewed and documented.
- USGS 3DEP / equivalent public elevation sources: terrain heights; verify the chosen dataset's geographic coverage and resolution.
- Natural Earth: public-domain small-scale geography for coastlines and regional context.
- Original commissioned or CC0/appropriately licensed GLB assets for detailed buildings, vehicles, vegetation and props.
- Every asset must have a source URL, author, exact licence, attribution text and redistribution permission recorded in ASSETS.md.

Do not use Rockstar game rips or map textures as distributable game assets. Community map layouts can be used only within the exact terms of their source licence and must not be represented as official Rockstar assets.

## District plan

1. Central business district: dense towers, hotels, offices, civic plazas and transit.
2. Beachfront city: hotels, promenade, boardwalk, marina and high-rise coast.
3. Luxury coast: gated estates, villas, golf course and private docks.
4. Older residential city: apartments, row houses, schools, shops and alleys.
5. Low-income district: dense mixed-use streets, workshops and markets.
6. Industrial port: container yards, warehouses, cranes, refineries and rail sidings.
7. Airport corridor: terminals, runways, hangars, cargo apron and access highways.
8. Military / government district: controlled-access facilities, emergency services and prison.
9. Rural belt: farms, villages, roadside businesses and two-lane highways.
10. Forest and uplands: dense forest, hills, lakes, trails and waterfalls.
11. Wetlands: mangroves, marsh, swamp channels, mud tracks and small islands.
12. Outer coast and islands: beaches, cliffs, bridges, ferries and offshore rocks.

## Delivery phases

### Phase 0 — foundation (this branch)
- Record the actual current map extent and the architectural target.
- Add a renderer-agnostic GLB tile streamer and stale-request handling.
- Add a projected-GeoJSON clipping pipeline for independent 512 m tile payloads.
- Add regression tests for both systems; execute them in a Node environment before calling the phase verified.
- Do not change current gameplay or replace the working map yet.

### Phase 1 — data pipeline
- [x] Add a projected-GeoJSON tile splitter with line and polygon clipping.
- [x] Generate a first 3 × 3 (1,536 m × 1,536 m) vector-data slice from the pinned Open GTA 6 Map source; nine tiles contain 9,176 clipped features.
- [x] Record the exact CC BY 4.0 source commit and attribution in the slice folder.
- [ ] Select and build the full 60 km world geography beyond this initial prototype-centred slice.
- Extend the offline pipeline to include terrain, roads/buildings/land use and water into 512 m tiles.
- Generate manifest, attribution metadata, collision and navigation data.
- Produce one representative 3 × 3 tile pack before scaling to all 13,924 cells.

### Phase 2 — visual vertical slice
- Replace one current district with a photorealistic 3 × 3 tile area.
- Include elevation, detailed roads, varied buildings, trees, beach/water, collisions and day/night.
- Compare on desktop and a real iPhone before expanding.

### Phase 3 — full world
- Generate all world regions and tile LODs.
- Add airport, port, forests, swamp, rural towns, estates and industrial areas.
- Integrate traffic, pedestrians, wildlife, weather and mission POIs.

### Phase 4 — optimisation and QA
- Profile draw calls, GPU memory, download size and frame time.
- Verify tile seams, collision, road continuity, water flow, offline cache and recovery after failed tile loads.
- Do not claim photoreal or 60 km coverage until the corresponding assets exist and have been tested in a real browser.

## Acceptance criteria

- Player can drive continuously between districts without world-boundary jumps.
- Only nearby tile payloads are resident.
- A failed tile does not stop the game or block other tiles.
- Terrain, road and collision heights agree.
- Water flow direction is continuous across tile boundaries.
- Every distributed asset has recorded redistribution rights.
- iPhone performance is measured on device; emulation is not treated as device verification.
