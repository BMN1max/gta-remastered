# GTA Remastered — Open-World Prototype

An original browser-based 3D open-world game prototype, designed for static hosting and mobile landscape play.

## Current build
- Three.js 3D scene
- Expanded procedural coastal landmass with varied terrain and an irregular shoreline
- Large ocean, offshore island and beach
- Early road network with long arterial routes
- Initial downtown skyline, residential districts and industrial zone
- Vegetation, palms, harbour props and placeholder vehicles
- CC0 realistic, rigged human player model with idle and walk animations
- Four additional human pedestrians with idle animation
- Close over-the-shoulder third-person follow camera
- Touch joystick, jump and reset
- PWA manifest and service-worker shell

## Development status
This is an early playable world-foundation blockout, not a finished GTA-scale game. It does not yet include drivable vehicles, pedestrians, police, missions, enterable interiors, a save system, full-map streaming, multiplayer or a photorealistic asset pipeline. The current city uses procedural geometry and placeholder assets.

## Design direction
Build an original fictional coastal region with the broad atmosphere of a modern subtropical open-world setting. Do not reproduce Rockstar's exact GTA VI map, named locations, characters, logos, dialogue, music or extracted assets.

## Run and deploy
Static hosting: serve the repository root. The Three.js library loads from jsDelivr, so first launch requires internet. On iPhone, open the HTTPS deployment in Safari, rotate to landscape, then use Share → Add to Home Screen.

## Controls
- Left joystick: move
- JUMP: jump
- RESET: return to the starting point


## GTA V-inspired world-design checklist

The project uses the broad design principles of a varied, connected open-world state, while keeping its own geography, names, layout, models and art direction.

### Current procedural world additions
- A dense central city core with mixed-height buildings.
- Lower-rise residential districts and separate industrial blocks.
- Coastal beaches and palm-lined shoreline.
- An inland lake and a winding river with crossing bridges.
- A long-distance expressway network connecting the city, airport, port and rural areas.
- A civilian airport with runway, taxiway, apron and hangars.
- A separate secured airfield compound.
- A freight-rail corridor and industrial port with container yards, cranes, warehouses and piers.
- Small rural settlements and roadside service stops.
- Tree belts and greener outskirts.
- Existing third-person follow camera, touch joystick, jump and reset controls remain in place.

### Remaining work before this can be called a GTA-scale world
- Replace procedural placeholder buildings with authored, varied architecture and proper facades/interiors.
- Build a coherent, surveyed road graph with lane widths, intersections, traffic lights, signs, curbs, sidewalks and collision meshes.
- Add detailed topography, cliffs, canyons, hills, forest biomes, drainage, coast shaping and beaches.
- Add a real navigation/radar map and named original districts/points of interest.
- Add drivable vehicles, traffic AI, pedestrians, public transport, police/emergency services and ambient life.
- Add mission locations, shops, garages, hospitals, fuel stations, safehouses and enterable interiors.
- Add world streaming/LOD, occlusion, instancing, baked lighting, optimized mobile assets and save data.
- Validate on actual iPhone Safari and desktop browsers; no performance or gameplay test is claimed by this source edit.

This is an original early-stage browser prototype, not a reproduction of GTA V's map or proprietary game assets.


## Realistic character asset
- Player and pedestrian model: Casual Walker by tevy.dev, pinned v1 GLB.
- License: CC0 1.0; model includes a 56-bone humanoid rig and idle, walk, wave and look-around animations.
- Source: https://tevy.dev/models/casual-walker
- Runtime asset: https://tevy.dev/models/casual-walker/v1/lod0.glb
- The GLB is loaded at runtime from its original host; first launch requires internet access.

## Visual upgrade status
The blockout capsule player has been replaced with a textured, rigged human model and animated pedestrian instances. The surrounding city still contains procedural placeholder buildings and vehicles; those need a separate authored-asset replacement pass before the world can be described as GTA V-level realism.


## World map and navigation pass
- Added a live minimap with player heading and position.
- Added a full-screen world map with named districts, airport, harbour, lake, river and major road connections; open with MAP or the M key.
- Expanded city streetscape with streetlights, traffic signals, pedestrian crossings, pocket parks, a sports court and a coastal promenade.
- Map labels and fictional geography are original to this project.

- Added selectable map waypoints with a gold marker, direction line and live straight-line distance readout.
- The expanded streetscape now includes marked crossings, traffic-signal props, streetlights, pocket parks, a sports court and a coastal promenade.


## 2D-only build
The game now uses a lightweight top-down 2D canvas renderer. It does not load Three.js, WebGL, GLB character models, or remote runtime assets. The main view, minimap and selectable waypoint map are drawn locally in the browser. The RUN button increases movement speed.
