# GTA Remastered — 3D Leonida Prototype

An original browser-based 3D third-person open-world prototype built with Three.js and WebGL. The playable world is now generated from real GTA VI / Leonida community map geometry rather than a made-up street grid.

## Real map foundation

- Coastline and land polygons from the Open GTA 6 Map dataset.
- 6,337 road centerlines, rendered as drivable 3D road surfaces.
- 2,634 building footprints extruded into 3D structures.
- 862 mapped park, urban, paved, beach and shallow-water surface polygons.
- 1,021 named places available in the source place dataset.
- Region labels for Vice City, Leonida Keys, Grassrivers, Port Gellhorn, Ambrosia and Mount Kalaga.
- Player and starter car spawn near the mapped Vice City street network.
- The original road and building coordinates are preserved when projected into the 3D world; building heights are procedural, not Rockstar-authored.

## Gameplay

- Perspective third-person camera following the walking character or active vehicle.
- Full mouse-look on desktop (click the world to capture the pointer; Escape releases it).
- Touch-drag camera look on mobile, plus a virtual movement joystick.
- Walkable third-person character with simple limb animation and jump.
- Drivable starter car with acceleration, braking/reverse, steering, rolling wheels, enter/exit interaction.
- Three.js physically based materials, directional lighting, fog and tone mapping.

## Controls

- Desktop: WASD / arrow keys to move; E to enter/exit the nearby car; click the scene for mouse-look; Escape releases pointer lock.
- Mobile: left joystick to move; drag the scene to rotate the camera; DRIVE / EXIT CAR button to enter or leave the nearby car.
- JUMP works while walking.

## Map data, attribution and limitations

This is an unofficial fan-made project, not affiliated with Rockstar Games or Take-Two Interactive. It does not contain Rockstar's proprietary 3D assets or game engine. The map layout is based on the Open GTA 6 Map project and its published community geometry. The data is attributed to **Open GTA 6 Map contributors; GTADB.ORG and all contributors**, under **Creative Commons Attribution 4.0 International (CC BY 4.0)**.

Sources:
- https://github.com/fbritoferreira/gta6
- https://github.com/rolux/gtadb.org
- https://creativecommons.org/licenses/by/4.0/

The current build uses authentic mapped coastline, road, surface and building-footprint geometry. Terrain elevations, building heights, facades, interiors, traffic, pedestrians, vegetation density, collisions, missions and many world details still need to be developed. It is a real-map foundation, not a finished GTA VI-scale production.

## Runtime

The Three.js module is loaded from jsDelivr. The map JSON is loaded from the pinned Open GTA 6 Map GitHub revision and cached by the service worker after the first successful download. First launch requires an internet connection. Serve the repository root over HTTPS and test on desktop and iPhone Safari.

## Phase 1 world rebuild (this branch)

Implemented (see `AUDIT.md` for the reasoning):
- `city-gen.js` — dependency-free generator: footprint → textured facade walls, podium/tower/crown setbacks for tall buildings, shopfront ground floors, parapets, rooftop equipment, hip roofs for small houses; four district styles (glass, Art Deco, residential, industrial). Also road ribbons, instanced palm/street-light geometry and a spatial-hash building collision grid.
- `textures.js` — original procedural textures (facades, shopfronts, lane-marked asphalt per road class, pavement, grass/sand/concrete, water ripples). No third-party images.
- `atmosphere.js` — shader sky with clouds and a baked environment map so glass, paint and water reflect the sky.
- `leonida-world.js` — uses the above; roads widened to realistic metre widths with sidewalks, ocean with scrolling normals, sun shadow frustum that follows the player, region labels off by default.
- `game.js` — player and car now collide with building footprints.

Tests: `npm test` (geometry winding, indices, collision, generation speed, end-to-end world build with a stub renderer).
**Not yet verified:** real WebGL rendering, framerate on phones, appearance against the real Open GTA 6 dataset. Test in a browser before merging.

## Phase 2A (architecture & paintwork)
See `PHASE2A.md` for the file list, feature summary, tests and limitations. Press **N** in game to cycle time of day.

## Phase 2B (characters, switching, movement, camera)
See `AUDIT.md`, `ASSETS.md` and `assets/characters/README.md`.
Controls — desktop: WASD move, Shift sprint, Space jump, mouse look (click to capture), E enter/exit vehicle, **Tab / Q / 1 / 2 switch protagonist**, N time of day.
Mobile: joystick (edge = sprint), drag to look, JUMP, DRIVE/EXIT, SWITCH.

## Cinematic loading and offline startup
The loading gallery is wired through `index.html`, with a bundled fallback image so it appears even when remote artwork is unavailable. The progress indicator reports map-data and world-build stages. Map-data requests have an 18-second timeout, and the world builder yields between expensive stages so the browser can paint progress updates. The service worker shell includes the gallery, fallback art, all local runtime modules, the animation manifest, and the core animation pack.
A full source ZIP is also generated as a GitHub Actions artifact after the project test suite passes.
