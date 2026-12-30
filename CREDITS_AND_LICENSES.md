# Credits and licenses

Only no-cost assets are requested by the build script. Asset download endpoints and license claims are external dependencies and should be rechecked before redistribution.

## 3D models — Mint free 3D models

The following individual model pages advertise CC0 licensing and GLB downloads:

- Art Deco Apartment Building — https://mint.gg/free-3d-models/art-deco-apartment-building
- Art Deco House — https://mint.gg/free-3d-models/art-deco-house
- Art Deco Skyscraper — https://mint.gg/free-3d-models/art-deco-skyscraper
- Palm Tree — https://mint.gg/free-3d-models/palm-tree
- Realistic Modern Car — https://mint.gg/free-3d-models/realistic-modern-car
- Walking Pedestrian Man — https://mint.gg/free-3d-models/walking-pedestrian-man

Direct GLB endpoints are declared in scripts/fetch-assets.mjs. These are generic CC0 model assets and are not exact Miami building scans or branded vehicles. The pedestrian asset is a static visual model; no rigged walk cycle is claimed.

## PBR materials — ambientCG

- Asphalt001 1K JPG — https://ambientcg.com/view?id=Asphalt001
- Concrete047A 1K JPG — https://ambientcg.com/view?id=Concrete047A

The asset pages publish the materials under CC0. ZIP downloads are requested by scripts/fetch-assets.mjs; selected Color, NormalGL, Roughness and AmbientOcclusion maps are stored in assets/materials/ when present.

## Runtime libraries

- Three.js — https://github.com/mrdoob/three.js — MIT License.
- Rapier 3D — https://github.com/dimforge/rapier — Apache-2.0 / MIT dual license.
- Three.js post-processing examples and Reflector are part of the Three.js repository and use its license.

## Geographic data research

- Miami-Dade County Open Data Hub: https://opendata.miamidade.gov/ — public machine-readable spatial and tabular datasets.
- Miami-Dade Building Footprints metadata: https://gdsc.idsc.miami.edu/detail/mdc_building_footprints — footprint records include height, source and year metadata. This is a researched future district source, not yet integrated into the playable scene.

## Miami-Dade building footprint data

- Miami-Dade County, BuildingFootprint2D FeatureServer: https://services.arcgis.com/8Pc9XBTAsYuxx9Ny/arcgis/rest/services/BuildingFootprint2D_gdb/FeatureServer/0
- Layer metadata describes polygon building footprints and the UNIQUEID, SOURCE, YEARUPDATE, TYPE and HEIGHT attributes. The dataset includes LiDAR-derived and county planimetric sources; see the [University of Miami dataset record](https://gdsc.idsc.miami.edu/detail/mdc_building_footprints) and [ArcGIS layer metadata](https://services.arcgis.com/8Pc9XBTAsYuxx9Ny/arcgis/rest/services/BuildingFootprint2D_gdb/FeatureServer/0).
- The current query is limited to the 10th Street & Ocean Drive area in South Beach. The mesh is an extrusion of 2D footprints, not a photogrammetric scan. The HEIGHT field is interpreted as US feet for this pass and should be verified before wider district use.
- Map origin reference: 10th St. & Ocean Dr., Miami Beach, coordinates 25.78050, -80.13053 (Florida public beach access record).

## Project code

Original game code in this repository is maintained for the MIAMI — After Hours project. Third-party assets and libraries remain subject to their respective licenses. Do not remove this file or the upstream license/attribution terms.
