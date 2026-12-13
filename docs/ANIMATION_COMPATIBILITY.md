# Character compatibility (measured)

Method: `tools/validate-retarget.mjs`, reading the real `marcus-undead-awaken-floor.glb` and `rosa-idle.glb` and the UAL skeleton, plus forward-kinematics checks. Nothing here was rendered.

## Correction to the brief
Both files are from **Marrow by bxzex** (asset metadata: "Rigged and animated with Marrow by bxzex (marrowrig.com)"), **not Mixamo**. Their rigs are UAL/UE-style, not Mixamo's `mixamorig:` rigs. Rosa was found in the upload (`rosa-idle.zip`); I have assumed she is the female character — please confirm.

| | Marcus | Rosa |
|---|---|---|
| Joints / names matching UAL | 65 / **65 of 65 exact** | 65 / **65 of 65 exact** |
| Hierarchy identical to UAL | yes | yes |
| Skins / meshes / triangles | 4 / 4 / 15,619 | 4 / 4 / 17,966 |
| Embedded clips | 1: "Undead awaken floor" (2.3 s) | 1: "Idle" (2.5 s) |
| Rest-pose rotation difference vs UAL | up to 17.1° (neck_01); 40 of 65 bones differ > 1° | up to 23.2° (neck_01); 28 of 65 differ > 1° |
| Bone length vs UAL | 0.72x – 1.24x (19 bones differ > 15 %, mostly fingers, neck, clavicles) | 0.64x – 1.15x (28 bones differ > 15 %, fingers, upper arm) |
| Hip height | 0.949 m (UAL 0.917) | 0.932 m |
| **Verdict** | **Direct bind by name works, but needs retargeting** for correct poses | same |

## What retargeting does and why
- Names match, so no bone-name mapping and no skeleton edits are required.
- Rest rotations and lengths differ, so binding UAL's tracks directly would pose limbs wrongly and stretch them. The library therefore (1) drops all per-bone translation tracks except the pelvis, (2) retargets rotations in world space relative to each rig's own rest pose, (3) scales pelvis motion by hip height, (4) applies a ground-contact correction on locomotion clips.
- Verified: swing relative to rest is identical to the source for all 65 bones on randomised rigs (unit test), and on the real rigs the lowest-foot height matches the source clip after the fix:

| Clip | Source foot clearance | Marcus (raw → fixed) | Rosa (raw → fixed) |
|---|---|---|---|
| Walk_Loop | 0.0 cm | -0.2 → 0.0 | +0.6 → 0.0 |
| Jog_Fwd_Loop | +2.7 cm | +4.2 → +2.7 | +5.4 → +2.7 |
| Sprint_Loop | +0.6 cm | +2.2 → +0.6 | +4.0 → +0.6 |
| Crouch_Fwd_Loop | -0.5 cm | +2.5 → -0.5 | +3.7 → -0.5 |

## Counts
| | Clips |
|---|---|
| Discovered | 43 |
| Usable on Marcus and Rosa (packed) | 38 — all need retargeting (none can be bound raw) |
| Needing skeleton adjustment | 0 |
| Rejected | 5: `A_TPose` (a single reference pose, not an animation); 4x `Spell_Simple_*` (fantasy casting, no use in a crime game) |

## Not verified
- How it looks. No frame has been rendered; foot sliding, hand/prop alignment (pistol, steering wheel) and finger poses are untested visually.
- Facial animation: UAL has none and the characters' faces are not driven.
- A finger or neck pose could look off on Rosa (largest rest differences). Needs eyes-on review on a device.
- The female character's final model: if it is not Rosa, run `node tools/validate-retarget.mjs assets/animations <her.glb>` — it must report `match=true`.
