# PlayStation-style mobile controls — additive merge

This update is layered onto Claude Stage 1. The Stage 1 world, economy, characters, animation packs, camera system, and their source files remain the base.

## Added interface
- Four-way D-pad (up/down/left/right)
- Square, Triangle, Cross, Circle
- Rectangular touchpad and Options button
- L1, L2, R1, R2 shoulder controls
- Existing analog stick and camera-distance control retained

## Input mapping
- On foot: D-pad/analog stick move; Square switches protagonist; Triangle enters a nearby vehicle; Cross jumps; Circle sprints.
- Driving: D-pad/analog stick steer and select forward/reverse; R2 accelerates; L2 reverses/brakes; L1/R1 and Square apply handbrake; Triangle exits; Circle brakes.
- Touchpad toggles the minimap. Options opens the existing camera settings panel until a dedicated pause menu is implemented.

## Loading and layout
The controller starts hidden and receives `game-controls-ready` only after world initialization completes. The map stays in its upper-left HUD area; the D-pad/joystick and face buttons are positioned in separate lower screen zones. Safe-area insets and short-landscape sizing are included.

## Scope
This is the controller UI and initial input wiring only. No audio assets or new audio system are added in this pass.
