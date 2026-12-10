# GTA Remastered — 3D Third-Person Prototype

An original browser-based 3D open-world prototype built with Three.js and WebGL.

## Current playable prototype
- Perspective third-person camera following the walking character or active vehicle.
- Full mouse-look on desktop (click the world to capture the pointer; Escape releases it).
- Touch-drag camera look on mobile, plus a virtual movement joystick.
- A walkable third-person character with simple limb animation and jump.
- A drivable car with acceleration, braking/reverse, steering, rolling wheels, enter/exit interaction.
- Vice City-inspired boulevard, tropical palms, sidewalks, shopfronts, street furniture, building facades, windows, AC units, rooftop details, wet asphalt, puddles and distant skyline.
- Physically based Three.js materials, directional shadows, fog, tone mapping and reflective vehicle paint.
- Service-worker cache versioned for this 3D build and configured to activate updates immediately.

## Controls
- Desktop: WASD / arrow keys to move; E to enter/exit the nearby car; click the scene for mouse-look; Escape releases pointer lock.
- Mobile: left joystick to move; drag the scene to rotate the camera; DRIVE / EXIT CAR button to enter or leave the nearby car.
- JUMP works while walking; RESET returns to the starting position.

## Visual direction
Photorealism is the target. This first prototype uses procedural PBR geometry and materials to establish the camera, scale, street composition, vehicle handling and playable loop. It is not yet a finished photorealistic asset pipeline: authored high-resolution textures, scanned character/vehicle models, detailed interiors, traffic AI, missions, streaming and optimization remain future work. The game uses an original fictional city layout and original assets rather than Rockstar proprietary content or an exact GTA VI map.

## Runtime
The Three.js module is loaded from jsDelivr, so first launch requires an internet connection. Serve the repository root over HTTPS. Test on desktop and iPhone Safari before calling the build production-ready.
