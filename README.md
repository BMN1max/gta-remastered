# GTA Remastered — Open-World Prototype

An original browser-based 3D open-world game prototype, designed for static hosting and mobile landscape play.

## Current build
- Three.js 3D scene
- Expanded procedural coastal landmass with varied terrain and an irregular shoreline
- Large ocean, offshore island and beach
- Early road network with long arterial routes
- Initial downtown skyline, residential districts and industrial zone
- Vegetation, palms, harbour props and placeholder vehicles
- Third-person placeholder character with touch joystick, jump and reset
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
