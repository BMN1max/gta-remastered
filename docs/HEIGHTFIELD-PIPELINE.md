# Elevation tile build pipeline

This tool converts a preprocessed ESRI ASCII Grid (.asc) into independently loadable bmn-heightfield-v1 tiles.

## Coordinate rule

The source map in leonida-world.js uses fictional/game coordinates. They are not longitude/latitude and are not automatically aligned to Florida DEM grids. Do not treat real-world DEM coordinates as Leonida coordinates.

Before production terrain, establish and review a georeferencing transform from the DEM projected CRS into the fictional world coordinate system. Record dataset, URL, CRS, vertical datum, transform/control points, resolution, date and licence in tile-pack metadata. The converter requires explicit projected origins and vertical datum; it does not guess.

## Input preparation

1. Obtain a DEM whose licence permits the intended distribution; verify horizontal CRS and vertical datum.
2. Reproject/resample offline to a square projected-metre grid at the desired sample spacing. For 512 m tiles with 16 m samples, use 32 segments (33 × 33 height samples).
3. Export as ESRI ASCII Grid. Fill or mask NODATA before conversion; the builder fails rather than inventing heights.
4. Define the raster-to-world mapping. worldOriginX is the western raster edge; worldNorthZ is the northern raster edge. World Z increases southward.
5. Set tile bounds and a verified vertical datum. Do not label ellipsoidal heights as NAVD88, or vice versa.

## Run

Example config:

```json
{
  "tileSize": 512,
  "segmentsPerTile": 32,
  "worldOriginX": 0,
  "worldNorthZ": 6144,
  "minGX": 0,
  "maxGX": 2,
  "minGZ": 0,
  "maxGZ": 2,
  "verticalDatum": "REPLACE_WITH_VERIFIED_DATUM"
}
```

Run:

```sh
node tools/build-heightfield-tiles.mjs input.asc heightfield-config.json public/world/heightfield
```

The output contains one JSON payload per tile and manifest.json. Adjacent tiles evaluate the same global sample coordinates at shared edges, so boundary heights match exactly. The builder rejects mismatched sample spacing, out-of-raster tiles and NODATA intersections.

## Current scope

This is an offline converter and payload-format pipeline. It does not download DEM data, establish the fictional-world georeference, generate a complete 60 km elevation surface, upload tile packs to R2, or connect the heightfield renderer to the live game scene. Those are separate milestones.