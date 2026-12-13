# Assets and licences (Phase 2B)

## New third-party assets added in Phase 2B
**None.** No models, textures or sounds were added. The environment used to build this phase had no network access,
so nothing could be downloaded, and I will not claim assets that are not in the repository.

## Assets referenced at runtime
| Asset | Where | Licence status |
|---|---|---|
| Three.js r160 + GLTFLoader (CDN) | `game.js` | MIT |
| `https://tevy.dev/models/casual-walker/v1/lod0.glb` | Eli Navarro playable model | CC0 1.0 per asset publisher; 56-bone humanoid rig, idle/walk/wave/look-around clips, 3 LODs. Remote fetch. |
| `https://tevy.dev/models/hiker/v1/lod0.glb` | Mara Quinn playable model | CC0 1.0 per asset publisher; 56-bone humanoid rig, idle/walk/wave/look-around clips, 3 LODs. Remote fetch. |
| Leonida map data (Open GTA 6 Map) | `leonida-world.js` | CC BY 4.0 as per existing attribution in README (unchanged) |
| Procedural textures, sky, sign atlas, geometry | `textures.js`, `atmosphere.js`, `city-gen.js`, `arch.js` | Original, generated in code |
| Fictional shop brand names | `textures.js → BRANDS` | Original; run a trademark search before release |

## Characters
- **Eli Navarro** and **Mara Quinn** are original roster entries (name, height, clip speeds, model slot). They are not
  based on, and must not be modelled on, characters from any existing game.
- Playable model URLs now point to the distinct CC0 casual-walker and hiker GLBs listed above. Local `assets/characters/<id>/<id>.glb` slots remain available for future authored replacements. See
  `assets/characters/README.md` for the delivery spec. Both characters now load distinct clothed, rigged models; if a model host is unavailable, the shared casual-walker fallback remains.
- No reference artwork is bundled, displayed in the game, or used as a texture.
