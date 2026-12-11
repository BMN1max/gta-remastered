# Assets and licences (Phase 2B)

## New third-party assets added in Phase 2B
**None.** No models, textures or sounds were added. The environment used to build this phase had no network access,
so nothing could be downloaded, and I will not claim assets that are not in the repository.

## Assets referenced at runtime
| Asset | Where | Licence status |
|---|---|---|
| Three.js r160 + GLTFLoader (CDN) | `game.js` | MIT |
| `https://tevy.dev/models/casual-walker/v1/lod0.glb` | `roster.js → STAND_IN_MODEL` (interim stand-in for both protagonists) | Carried over from the existing project, where it was described as CC0. **Not independently verified — confirm before any public release.** Remote fetch; may be removed by the host. |
| Leonida map data (Open GTA 6 Map) | `leonida-world.js` | CC BY 4.0 as per existing attribution in README (unchanged) |
| Procedural textures, sky, sign atlas, geometry | `textures.js`, `atmosphere.js`, `city-gen.js`, `arch.js` | Original, generated in code |
| Fictional shop brand names | `textures.js → BRANDS` | Original; run a trademark search before release |

## Characters
- **Eli Navarro** and **Mara Quinn** are original roster entries (name, height, clip speeds, model slot). They are not
  based on, and must not be modelled on, characters from any existing game.
- Model slots: `assets/characters/eli/eli.glb`, `assets/characters/mara/mara.glb` — **empty**. See
  `assets/characters/README.md` for the delivery spec. Until real models exist both use the shared stand-in, which looks the same on both.
- No reference artwork is bundled, displayed in the game, or used as a texture.
