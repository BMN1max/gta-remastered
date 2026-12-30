# Stage 1 audit — why the characters looked small, and what was changed

Method: GLB headers read with `tools/gltf-lite.mjs`; camera maths with `frameCharacter()` (pinhole projection of a standing person); all numbers re-runnable with `node tools/report-character-assets.mjs`, `node tools/validate-scale.mjs`, `node tests/camera-framing.test.mjs`. Nothing here was rendered.

## Root cause (checked against the six candidates in the brief)
| # | Candidate | Finding |
|---|---|---|
| 1 | Wrong GLB scale | **No.** Marcus measures 1.849 m, Rosa 1.786 m, in real metres, no unit scale; feet within 1 cm of the ground; hip/height 0.52 / 0.53 (normal adult). |
| 2 | Wrong world scale | **Partly.** Roads/lanes/floors were fine, but two props were not: the sedan was **2.17 m tall** on **0.78 m** wheels (a real sedan is ~1.45 m), and entrance doors were **2.6 m** tall (real: ~2.1-2.2 m). Oversized props make people look small. |
| 3 | Camera distance | **Yes, the main cause.** Pivot 1.55 m; camera 6.4 m behind AND 3.55 m above (at the default pitch), i.e. **7.3 m from the character**. |
| 4 | FOV | **Contributing.** 68° vertical. |
| 5 | Root transforms | No. The avatar was scaled by `def.height / bbox` but not grounded (feet sank ~1 cm). |
| 6 | Animation/model bounds | No. Retargeted clips keep foot contact within -2..+5 cm (before the ground fix) of the source. |

Result: with the old camera a 1.84 m character filled **15 % of the screen height**.

## Changes
- `camera-settings.js` / `camera-rig.js`: three on-foot profiles (close 3.0 m / 60°, **standard 4.0 m / 62°**, wide 5.6 m / 66°), separate vehicle profiles (6.6 / 8.2 / 10.6 m), spherical positioning around a chest-height pivot that scales with the character, independent height offset, shoulder side, subtle optional shake, speed-based vehicle distance and FOV. Mobile defaults to *close*. Settings persist in `localStorage` (`gtvi.camera.v1`) and survive corrupt data, hostile values and unavailable storage.
- UI: **CAM** pill (tap = next distance, long-press or **C** = options panel with distance, height, shoulder side, shake); **V** cycles distance.
- Collision: building footprints (unchanged), plus circular obstacles (palm trunks, light poles, the parked car). Trunks and poles are now also **solid for the player** (previously you could walk through them).
- `character-scale.js`: one standard (1 unit = 1 m), `fitScale()` that reports instead of hiding unit mistakes, `npcHeight()` for natural, deterministic NPC variation.
- `characters-view.js`: fits to roster height and grounds the soles exactly; exposes `window.__gta.scale()`.
- `roster.js`: heights 1.84 m (Eli/Marcus model) and 1.72 m (Mara/Rosa model), inside 1.65-1.90 m.
- `vehicle-spec.js`: sedan rebuilt to 4.7 x 2.02 x 1.56 m, 0.33 m wheels, 0.20 m clearance (data-driven, validated). Wheel rotation uses the real radius.
- `arch.js`: entrance doors 2.2 m (was 2.6 m).
- `tools/validate-scale.mjs` + `tests/scale.test.mjs`: 22 checks of lanes, sidewalks, floors, doors, car, wheels, people, camera.

## Before / after (measured with the projection test)
| | Before | Close | Standard | Wide |
|---|---|---|---|---|
| Marcus (1.84 m) share of screen height | 15 % | 50 % | 36 % | 24 % |

## Bugs found by the new tests and fixed
1. Shoulder offset could land exactly on a wall line and leave the camera inside the building.
2. The camera safety clamp used a fixed fraction of the ray, which left the camera inside a tree trunk when the trunk was close.
3. `saveSettings` reported success when storage was unavailable.
4. Economy: starting business cash was not counted in the money supply (conservation check failed).

## What the models are (and are not)
The Marrow bodies are generic base figures ("MI_Superhero_Male/Female"): correct scale and rig, but not individually detailed faces, hair or clothing. Realistic faces/hands/clothing need authored character assets; none exist in the repo.
