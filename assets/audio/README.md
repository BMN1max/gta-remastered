# GTA Remastered audio starter pack

This folder begins the original audio layer. The current starter implementation synthesizes provisional effects locally with Web Audio so it works without network downloads and does not ship copyrighted GTA audio.

Current procedural sounds:
- soft outdoor ambience bed
- engine idle/rev tone while driving
- footstep cadence (walk/run)
- jump cue
- dual-tone vehicle horn
- UI click cue

Next asset pass should replace/augment these with recorded or CC0 WAV/OGG assets: Leonida neighbourhood ambience, traffic pass-bys, tyre/road loops, vehicle-specific engines, doors, footsteps by surface, clothing foley, weapons only after a real combat system exists, and interior/exterior reverb zones. Record source, author, licence, and attribution in `ASSETS.md` for every imported file. Do not import extracted GTA audio.

Audio unlocks on the first user gesture to comply with iOS Safari autoplay rules.