# Character asset pipeline

Each protagonist loads `assets/characters/<id>/<id>.glb` (ids: `eli`, `mara`). If the file is missing the game
falls back to a shared rigged stand-in, and finally to a labelled placeholder (console warning).

## Delivery spec for a finished character GLB
| Item | Requirement |
|---|---|
| Format | glTF 2.0 binary (.glb), Y-up, facing +Z, origin at the feet |
| Height | Any scale; it is normalised to the roster height (Eli 1.82 m, Mara 1.70 m) |
| Skeleton | Humanoid skin with ≥ 55 bones incl. 3 joints per finger; Mixamo/UE-style naming is fine |
| Mesh budget | LOD0 ≤ 45k tris (desktop), LOD1 ≤ 15k tris (mobile / distance). Ship LOD1 as `<id>.lod1.glb` |
| Face | Eyes, teeth, tongue as separate materials; ≥ 20 ARKit-style blend shapes for expressions |
| Hair | Alpha-tested cards (no alpha-blend sorting issues), ≤ 6k tris |
| Textures | 2k albedo / normal / ORM per body part, KTX2 (Basis UASTC) compressed; 1k for LOD1 |
| Animations (clip names matched by regex) | `idle`, `walk`, `run`, `sprint`, `jump`, `fall`, `turn` — looping except jump/fall |
| Clip speeds | Report authored m/s of walk/run/sprint in `roster.js → clipSpeeds` so foot sliding is avoided |
| Licence | Must permit commercial redistribution in a web game; record it in `ASSETS.md` before merging |

## Acceptable sources
1. Original commissioned or in-house work (preferred for the two protagonists).
2. CC0 / CC-BY character bases (e.g. generated with licence-clean tools) — record author and URL.
3. Licensed marketplace assets whose licence allows web redistribution.

Do **not** use extracted game assets, photographs of real people as face textures, or likenesses of existing
fictional characters from other franchises.
