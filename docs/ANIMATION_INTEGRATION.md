# Animation library — integration notes

## Files
**New:** `anim-pack.js`, `anim-retarget.js`, `anim-library.js`, `tools/gltf-lite.mjs`, `tools/build-anim-library.mjs`, `tools/validate-retarget.mjs`,
`assets/animations/{manifest.json,core,social,reactions,interact,combat,swim}.pack`, licence copies, `tests/anim.test.mjs`, `docs/*`, `CREDITS.md`.
**Modified (small, additive):**
- `characters-view.js` — optional 4th argument `library`; fills only the idle/walk/run/sprint/jump/fall slots a model lacks; one-shot jump restart; uses `view.clipSpeeds`. Falls back to the previous behaviour on any error.
- `game.js` — imports `createAnimationLibrary`, creates it with `{baseUrl:'assets/animations/', maxResident:2}`, passes it to `createCharacterView`.
- `sw.js` — cache `v5`, three new modules in the shell. (Packs are not precached; fetched lazily.)
- `package.json` — adds `tests/anim.test.mjs`.
Nothing was deleted. Source GLB/FBX files are untouched and not in the repo.

## IMPORTANT: baseline
I could not read the live repository (GitHub blocks my fetch; no network here). These changes were made on my last local copy (Phase 2B), which **predates PR #9/#10** (HUD, minimap, orientation, render-loop protection). The edits above are small and independent of those PRs; apply them to current `main` by hand or with a cherry-pick, then run `npm test`. I have not verified they merge cleanly.

## Behaviour with Marcus and Rosa
Their own GLBs ship one non-locomotion clip each, so today they would have no walk/run. With the library they get idle, walk, jog, sprint, jump, fall from UAL, retargeted per character on first use.

## Known issues / decisions for you
1. **Walk speed mismatch.** UAL's walk clip is authored at 0.975 m/s; the game's `SPEED.walk` is 1.9 m/s, so the walk clip plays at ~1.95x. Options: lower `SPEED.walk` to ~1.3 (gameplay change, needs your approval) or accept faster steps. Jog (5.36 vs game 4.4) and sprint (8.25 vs 7.6) are within 20 %.
2. Blending walk↔jog has no foot-phase sync, so slight foot sliding mid-blend is expected.
3. Combat/swim/sitting/interaction packs load via `library.ensureCategory(name)` but **no game system calls them yet** (the game has no combat, water or seating systems); wiring them is future work.
4. `Driving_Loop` is packed but the car code does not play it (the driver is hidden while driving).
5. Textures/pistol/prop attachment are out of scope.
