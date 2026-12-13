# Animation inventory — Quaternius Universal Animation Library [Standard]

Source: `Universal_Animation_Library_Standard_.zip` (15.9 MB). Licence: **CC0 1.0** (text preserved in `assets/animations/LICENSE-QUATERNIUS-UAL.txt`).

## What the ZIP contains (verified)

| File | Size | Used? |
|---|---|---|
| `Unreal-Godot/UAL1_Standard.glb` | 7.6 MB | **Yes** — clip source (root motion off) |
| `Unreal-Godot/UAL1_Standard_RM.glb` | 7.6 MB | Read once by the build tool to measure each locomotion clip's authored ground speed; not shipped |
| `Unity/UAL1_Standard.fbx`, `UAL1_Standard_RM.fbx` | 23.8 MB each | No — same animations in Unity-oriented FBX; not needed for three.js |
| `Unreal_Setup.png`, `Unity_Setup.png`, `Godot_Setup.png` | images | No — engine setup screenshots, not animations |
| `README.txt`, `License.txt` | text | Preserved |

All 43 clips are **humanoid**, on one 65-joint skeleton (`root`, `pelvis`, 3 spine, neck, head, both arms with 5 fingers x 4 joints, both legs with foot and ball), sampled at a uniform **30 fps** (max timing deviation 4.5e-7 s). No creature/quadruped clips. Total playing time 66.2 s. Only `pelvis` has animated translation; 58 % of rotation tracks are constant.

**Totals:** 43 discovered, **38 packed**, 5 rejected.

## Clips
| Clip | Category | Pack | Length | Keys | Loop | Authored speed | Status |
|---|---|---|---|---|---|---|---|
| A_TPose | 12 Other | — | 2.50 s | 76 | — | | **rejected:** reference pose, not an animation (single static pose) |
| Crouch_Fwd_Loop | 5 Crouching & stealth | core | 2.00 s | 61 | loop | 0.75 m/s | packed |
| Crouch_Idle_Loop | 5 Crouching & stealth | core | 2.93 s | 89 | loop |  | packed |
| Dance_Loop | 12 Other | social | 1.00 s | 31 | loop |  | packed |
| Death01 | 8 Falling & death | reactions | 2.40 s | 73 | once |  | packed |
| Driving_Loop | 10 Interactions & objects | core | 1.67 s | 51 | loop |  | packed |
| Fixing_Kneeling | 10 Interactions & objects | interact | 5.20 s | 157 | once |  | packed |
| Hit_Chest | 7 Reactions & getting hit | reactions | 0.33 s | 11 | once |  | packed |
| Hit_Head | 7 Reactions & getting hit | reactions | 0.43 s | 14 | once |  | packed |
| Idle_Loop | 1 Idle & breathing | core | 2.50 s | 76 | loop |  | packed |
| Idle_Talking_Loop | 1 Idle & breathing | social | 2.93 s | 89 | loop |  | packed |
| Idle_Torch_Loop | 1 Idle & breathing | social | 1.27 s | 39 | loop |  | packed |
| Interact | 10 Interactions & objects | interact | 2.00 s | 61 | once |  | packed |
| Jog_Fwd_Loop | 2 Walking & running | core | 0.93 s | 29 | loop | 5.357 m/s | packed |
| Jump_Land | 4 Jumping & landing | core | 1.27 s | 39 | once |  | packed |
| Jump_Loop | 4 Jumping & landing | core | 2.50 s | 76 | loop |  | packed |
| Jump_Start | 4 Jumping & landing | core | 1.33 s | 41 | once |  | packed |
| PickUp_Table | 10 Interactions & objects | interact | 0.83 s | 26 | once |  | packed |
| Pistol_Aim_Down | 6 Fighting & combat | combat | 0.17 s | 6 | once |  | packed |
| Pistol_Aim_Neutral | 6 Fighting & combat | combat | 0.17 s | 6 | once |  | packed |
| Pistol_Aim_Up | 6 Fighting & combat | combat | 0.17 s | 6 | once |  | packed |
| Pistol_Idle_Loop | 6 Fighting & combat | combat | 1.67 s | 51 | loop |  | packed |
| Pistol_Reload | 6 Fighting & combat | combat | 1.67 s | 51 | once |  | packed |
| Pistol_Shoot | 6 Fighting & combat | combat | 0.63 s | 20 | once |  | packed |
| Punch_Cross | 6 Fighting & combat | combat | 1.00 s | 31 | once |  | packed |
| Punch_Jab | 6 Fighting & combat | combat | 0.87 s | 27 | once |  | packed |
| Push_Loop | 10 Interactions & objects | interact | 2.67 s | 81 | loop |  | packed |
| Roll | 4 Jumping & landing | reactions | 1.47 s | 45 | once |  | packed |
| Sitting_Enter | 9 Sitting & standing | social | 1.30 s | 40 | once |  | packed |
| Sitting_Exit | 9 Sitting & standing | social | 1.03 s | 32 | once |  | packed |
| Sitting_Idle_Loop | 9 Sitting & standing | social | 1.67 s | 51 | loop |  | packed |
| Sitting_Talking_Loop | 9 Sitting & standing | social | 2.93 s | 89 | loop |  | packed |
| Spell_Simple_Enter | 12 Other | — | 0.53 s | 17 | — | | **rejected:** fantasy spell-casting; no use in a crime game |
| Spell_Simple_Exit | 12 Other | — | 0.43 s | 14 | — | | **rejected:** fantasy spell-casting; no use in a crime game |
| Spell_Simple_Idle_Loop | 12 Other | — | 2.10 s | 64 | — | | **rejected:** fantasy spell-casting; no use in a crime game |
| Spell_Simple_Shoot | 12 Other | — | 0.50 s | 16 | — | | **rejected:** fantasy spell-casting; no use in a crime game |
| Sprint_Loop | 3 Sprinting | core | 0.67 s | 21 | loop | 8.25 m/s | packed |
| Swim_Fwd_Loop | 11 Swimming | swim | 1.33 s | 41 | loop | 2.175 m/s | packed |
| Swim_Idle_Loop | 11 Swimming | swim | 3.33 s | 101 | loop |  | packed |
| Sword_Attack | 6 Fighting & combat | combat | 1.53 s | 47 | once |  | packed |
| Sword_Idle | 6 Fighting & combat | combat | 1.67 s | 51 | loop |  | packed |
| Walk_Formal_Loop | 2 Walking & running | social | 1.33 s | 41 | loop | 0.975 m/s | packed |
| Walk_Loop | 2 Walking & running | core | 1.33 s | 41 | loop | 0.975 m/s | packed |

## Packs (load groups)
| Pack | Size | Gzip (served) | Clips | Loaded |
|---|---|---|---|---|
| core | 117.3 KB | 75.0 KB | 10 | at start, pinned |
| social | 117.8 KB | 73.4 KB | 8 | on first sitting / talking / dance |
| reactions | 57.2 KB | 33.8 KB | 4 | on first hit / death / roll |
| interact | 93.1 KB | 53.3 KB | 4 | on first interaction |
| combat | 54.6 KB | 34.1 KB | 10 | on first weapon / melee use |
| swim | 42.5 KB | 25.5 KB | 2 | on entering water |

All packs: 482 KB raw (from 15.9 MB). Only `core` (117 KB) is needed to play; at most 2 other packs stay resident (LRU).
