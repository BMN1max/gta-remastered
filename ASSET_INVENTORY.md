# Asset inventory — supplied Sketchfab downloads (inspected, NOT integrated)

Method: `node tools/inspect-glb.mjs <file>[:character|vehicle|prop]` reads each GLB's JSON header (no WebGL needed).
Licence/author/source below are the values Sketchfab embedded in each file's `asset.extras`.
Nothing was rendered: this environment has no WebGL, so no visual claims are made about these files.

| File | Contents (measured) | Embedded licence | Technical verdict |
|---|---|---|---|
| `jason_duval.glb` (17.6 MB) | 3 static meshes, 243,500 tris, 4 textures, **no skeleton, no animations**, bounds 1.5 × 0.44 × 2.29 m (long axis is Z, i.e. lying down / wrong up-axis) | CC-BY-4.0, "Lil Mesh" | Not playable: cannot be animated without a full manual rig; 4× over the mobile triangle budget. |
| `lucia_caminos_gta_vi.glb` (33.5 MB) | 5 static meshes, 193,340 tris, 2 textures, **no skeleton, no animations**, `KHR_materials_unlit`, bounds 0.95 × 1.14 × 0.26 m (not a full-height figure) | CC-BY-4.0, "zeyadmohabdullah" | Not playable: static, unlit (ignores scene lighting), partial/odd scale, 3× over budget. |
| `benefactor_schutzen_-_gta_6.glb` (30.5 MB) | 531 nodes, 54 meshes, **1 skin with 370 joints**, 244,165 tris, 22 textures, no clips, bounds 2.1 × 1.32 × 5.64 m | CC-BY-4.0, "RCLAM" | Technically the closest to usable (real car scale, separate parts such as `chassis_0`, so wheel pivots could be derived), but 3× over the vehicle budget and 22 textures; needs decimation/atlasing. |
| `jasons_house_gta_6_no_ai_wip.glb` (12.9 MB) | 1 mesh, 40,497 tris, 1 texture, bounds 60 × 17 × 60 m (a **60 m square base plate with terrain**, not a standalone house) | **CC-BY-NC-4.0**, "abhayexe" | Non-commercial licence: not usable in a game that may be monetised or publicly redistributed. Also a WIP scene, not a clean building. |
| `map_gta_5_detailed.glb` (65.6 MB) | 4 meshes, 186,286 tris, 1 material, 2 textures, bounds 1.34 × 2.0 × 0.15 (unitless relief slab) | CC-BY-4.0, "FrontSphynx553" | A single textured relief slab, **not a world**: no roads/buildings/water as separate geometry, no collision data, no real scale. Cannot serve as navigable 3D world. Also 65 MB. |

Not supplied: no ZIP archives were attached (only the five GLBs), so there were no separate texture/FBX/OBJ files to extract.

## Decision
- **Not integrated:** all five. The two character files depict the named GTA VI protagonists; the vehicle, house and map reproduce
  Rockstar Games' copyrighted designs and environments (the house and map are labelled GTA 6 / GTA 5). A Sketchfab CC licence only
  covers the uploader's own contribution; it cannot grant rights over the underlying game IP. Shipping them in a public game is a
  legal risk I will not build in. Technically the characters also fail (static, no rig) and the house is NC-licensed.
- **Kept:** the existing original roster, the existing fallback character and the existing Leonida world.
- **Built instead:** `tools/inspect-glb.mjs`, an intake gate that any future licensed asset must pass (licence, skeleton, clips, triangle and texture budgets).

## Path to a playable result with licence-clean assets
1. Characters: authored/commissioned rigged humans (or CC0 bases) per `assets/characters/README.md`; run them through the intake gate.
2. Vehicle: any original or CC0/CC-BY car with separable wheel meshes; target ≤ 80k tris, ≤ 12 textures. Wheel pivots are derived from wheel node bounds.
3. House/props: original or properly licensed (CC0/CC-BY, not NC) single buildings with collision hull from their footprint.
4. World: keep the existing Leonida data and procedural city; expand regions with the same generator.
