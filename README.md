# BMN Drive — Realistic Open-World Driving Simulator

**BMN Drive** is a mobile-first, browser-based open-world driving simulator built with Three.js and WebGL. The project is evolving from its original third-person prototype into a dedicated vehicle and environment simulation.

## World foundation
- Uses the existing mapped coastal-city and Leonida road/building geometry as the starting environment.
- Preserves the source road and building-footprint data and its attribution.
- Procedural buildings, roads, vegetation, ocean, sky and time-of-day lighting are retained as the current world foundation.
- The existing city will be upgraded incrementally; a replacement map is not assumed until the current data and streaming architecture have been evaluated.

## Driving foundation
- A vehicle-dynamics module now provides frame-rate-independent acceleration, service braking, reverse, neutral and park selection.
- Speed-sensitive steering uses a bicycle-model approximation with a defined wheelbase and steering angle.
- Automatic forward gear indication and an engine-RPM estimate feed the vehicle HUD.
- Existing enter/exit vehicle and third-person camera systems remain in place.
- Mobile controls expose steering, accelerator, brake and a P/R/N/D selector.

This is an initial simulation foundation, not a finished professional vehicle simulator. Tyre-force curves, suspension geometry, drivetrain torque maps, ABS/traction control, deformable damage, detailed interiors, vehicle lighting, traffic and pedestrians remain future development stages.

## Controls
- **Mobile:** left virtual joystick to steer while driving or move while on foot; GAS and BRAKE shoulder controls; P/R/N/D selector; vehicle interaction button; drag the world to look around.
- **Desktop:** WASD / arrow keys; W accelerates, S brakes; A/D steer; G toggles Drive/Reverse; P selects Park; E enters or exits the nearby car; N cycles time of day.
- The gear selector prevents an immediate direction reversal: the car must brake down before it can accelerate in the opposite direction.

## Atmosphere and graphics
The current world already includes a procedural sky with cloud layers, a sun path, warm sunrise/sunset transitions, fog, environment reflections, ocean normal animation, shadowing and tone mapping. Rain, wet-road shaders, puddles, storm lighting, volumetric effects and richer night lighting are planned additions, not yet claimed as implemented.

## Runtime
The project is an installable web app/PWA. Three.js is loaded from jsDelivr. The world map data is fetched from its pinned upstream source and cached by the service worker after first use. First launch requires an internet connection. Test on current iPhone Safari and desktop browsers.

## Credits and map attribution
This is an independent fan-made project and is not affiliated with Rockstar Games or Take-Two Interactive. It does not contain Rockstar proprietary game assets. Existing community map geometry attribution is retained: **Open GTA 6 Map contributors; GTADB.ORG and all contributors**, under **Creative Commons Attribution 4.0 International (CC BY 4.0)**.

Sources:
- https://github.com/fbritoferreira/gta6
- https://github.com/rolux/gtadb.org
- https://creativecommons.org/licenses/by/4.0/

## Development
- `npm test` runs the automated project checks.
- Validate actual WebGL appearance, controls and frame pacing on physical mobile devices before calling a release production-ready.
