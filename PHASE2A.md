# Phase 2A — architecture, paintwork and detail

## Changed / new files
| File | Status | What |
|---|---|---|
| `geom.js` | new | Geometry primitives split out of `city-gen.js` (walls with grime gradient + per-building UV offsets, roofs, parapets, boxes) |
| `arch.js` | new | Edge-aligned architectural detail: entrances, balconies, awnings, signs, fins, ledges/cornices, fire escapes, gable roofs, rounded/chamfered corners, rooftop terraces, water tanks, street furniture |
| `city-gen.js` | rewritten | Building families (tower, office, deco, hotel, house, apartment, retail, warehouse, factory) composed from the above; roads, props, collision unchanged |
| `textures.js` | extended | Brick, stone/marble, 2 paint variants (deco, residential), weathering stains, stucco/brick/corrugated normal maps, night window emissive maps, fictional-brand sign atlas |
| `atmosphere.js` | extended | Sunset/sunrise horizon glow, night sky with stars, day/night blend |
| `leonida-world.js` | changed | District planner (area-aware), shared PBR materials, spatial chunks with distance culling, on-demand street-level detail, time of day, compact vertex format |
| `game.js` | changed | `N` key cycles time of day (11:00 → sunset → dusk → night → pre-dawn). Debug control, no UI |
| `sw.js` | changed | New modules added to the offline shell |
| `tests/*` | changed | 23 geometry/architecture tests + end-to-end world smoke test |
| `README.md`, `PHASE2A.md` | docs | |

## Architectural features
- **Silhouettes:** podium/tower/crown setbacks, rounded corners (Art Deco, hotels), chamfered corners (glass towers), cornices, plinths, parapets, gable roofs on warehouses, hip roofs on houses, chimney + silo on factories.
- **Depth:** cornices and stringcourses, pilasters/mullion fins on bay boundaries, per-floor ledges on glass towers, window sills/eyebrows on low and mid-rise, projecting balconies with glass balustrades, fire escapes on brick buildings.
- **Ground level:** entrances with frames, canopies, columns and steps; shopfront bands with awnings; fictional-brand signs; wall lights; garage doors, porches and fences on houses; parking entrances on large buildings; bins, electrical boxes, planters, security cameras, outdoor seating.
- **Roofs:** AC units, water tanks, vents, stair bulkheads, antennas, terrace railings.
- **Identity by district:** Downtown = glass towers/hotels/Deco; beachfront ("Ocean Drive" style) = low pastel Art Deco with neon trim; outskirts = houses, brick retail, apartment blocks; Port/Ambrosia = warehouses, factories, brick.
- **Materials:** painted stucco, brick, stone/marble, glass curtain wall, corrugated metal; separate roughness/metalness/normal scale per family; grime band on the lowest 3 m; per-building tint, paint variant and texture offset so repeats are hidden.
- **Night:** emissive windows, backlit/neon signs, neon trim, wall lights (`N` key).

## Performance design
- 13 shared materials; geometry merged per (chunk × material). No per-window meshes.
- 320 m chunks, frustum culled per mesh; distance-hidden beyond 1.1 km (mobile) / 2.6 km (desktop).
- Street-level detail is generated per chunk only within 200 m (mobile) / 340 m (desktop) and freed when the player leaves.
- Shadow casting limited to chunks within 300 m / 500 m.
- Compact vertex format (int8 normals, uint8 colours, uint16 indices): measured **~22 MB of vertex data for a 2,634-building base shell** (was ~41 MB).
- Estimated procedural texture memory on mobile: ~10 MB (192² facades).

## Test results
- `npm test`: 23 unit tests + world smoke test pass.
- Covered: triangle winding vs normals for every bucket of every building kind, wall normals face outward, doors/signs lie inside their wall edge, sign quads lie on the wall plane, details never float (≤ 4 m from a footprint, or on the roof), rounded corners keep CCW order and stay inside the footprint, gable roof accepted/rejected correctly, detail-LOD flag, anti-repetition, grime gradient, 3,000-building generation in ~0.7 s, collision still wired to the new footprints, LOD cull/rebuild, all time-of-day presets.
- Textures were rendered in headless Chromium and inspected (canvas only).

## Known limitations (read before judging the look)
- **Not visually verified in 3D.** No WebGL/Three.js in the build environment: I have not seen the lit, shaded city. All lighting, shadow, reflection, tone-mapping and night-look claims are untested.
- Not tested on iPhone/Android, no framerate or memory measurement on a device.
- Real map data was not available offline; the district planner and heights are tuned blind.
- No texture compression (KTX2/Basis) — requires offline tooling; textures are small procedural canvases with mipmaps.
- No ambient-occlusion maps: AO is approximated by the baked ground-grime gradient only.
- Window *geometry recesses* are not modelled; depth comes from sills, eyebrows, ledges, fins plus normal-mapped plaster. Windows are texture cells aligned to bays.
- Curtains/interior variation is texture-level (blinds, half-drawn curtains, lit windows), not geometry.
- Not built: pools, driveways, gardens, gas-station canopies/pumps, supermarkets as distinct types, sidewalk transitions/ramps, street-light night illumination.
- Detail near the player is built on demand per chunk (≤ 1 chunk per 0.35 s) so a brief pop-in is expected when moving fast.
- Fictional brands are original names; check them against trademark searches before any public release.
