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
- Miami-Dade Building Footprints metadata: https://gdsc.idsc.miami.edu/detail/mdc_building_footprints — footprint records include height, source and year metadata. The layer is now wired into the South Beach build/runtime as extruded building massing.

## Miami-Dade building footprint data

- Miami-Dade County, 2024 Building_Footprints FeatureServer, layer 32: https://services2.arcgis.com/UZV34z5ThV88pF5T/ArcGIS/rest/services/Building_Footprints/FeatureServer/32
- The county layer exposes polygon footprints and the BLDG_HEIGHT, FLOORS, YEAR_BUILT, BLDG_TYPE and SOURCE fields. The service was updated in December 2025 and describes its source as the county BuildingFootprint2D data, with 2018 LiDAR-derived features and a 2024 planimetric update. See the [official layer metadata](https://services2.arcgis.com/UZV34z5ThV88pF5T/ArcGIS/rest/services/Building_Footprints/FeatureServer/32) and the [Miami-Dade dataset record](https://gdsc.idsc.miami.edu/detail/mdc_building_footprints).
- The current query is limited to the 10th Street & Ocean Drive area in South Beach. The mesh is an extrusion of county 2D footprints, not a photogrammetric scan or full LOD2 model. BLDG_HEIGHT is converted from feet to metres; FLOORS provides a conservative fallback when no positive height is supplied.
- A secondary public data description identifies Miami BLDG_HEIGHT as a height-in-feet field; the layer's projected spatial reference is also reported in feet. The field unit should still be reconfirmed before scaling this pipeline across every district.
- Map origin reference: 10th St. & Ocean Dr., Miami Beach, coordinates 25.78050, -80.13053 (Florida public beach access record).

## Project code

Original game code in this repository is maintained for the MIAMI — After Hours project. Third-party assets and libraries remain subject to their respective licenses. Do not remove this file or the upstream license/attribution terms.
