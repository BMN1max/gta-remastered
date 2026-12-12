# World slice attribution

The nine projected vector-data tiles in this folder were generated from the pinned Open GTA 6 Map dataset:

- Source: https://github.com/fbritoferreira/gta6
- Source commit: `0ca313cea7669f199317cad818b9499f43aa8b26`
- Licence: Creative Commons Attribution 4.0 International (CC BY 4.0)
- Licence text: https://creativecommons.org/licenses/by/4.0/
- Suggested credit: “Map data from Open GTA 6 Map (fbritoferreira), CC BY 4.0”
- Changes: coordinates projected into the GTA Remastered local X/Z metre grid, clipped into nine 512 m cells, and normalized into GeoJSON FeatureCollections.

This licence covers the source repository's original data and material only. It does not license Rockstar Games or Take-Two Interactive names, logos, map art, screenshots, game geometry, textures, or extracted game files. The slice contains geographic vector data, not Rockstar assets.

The nine files are an initial data-pipeline slice around the existing Vice City prototype origin. They are not the complete 60 × 60 km world, are not GLB render assets, and are not yet wired into the live game runtime.
