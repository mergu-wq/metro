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
- The current 2D query is limited to the 10th Street & Ocean Drive area in South Beach and is used only to fill gaps not represented in the 3D layer. BLDG_HEIGHT is treated as US survey feet and converted to metres; FLOORS provides a conservative fallback when no positive height is supplied.
- Unit evidence: the county layer uses ESRI:103022 / EPSG:6438, NAD83(2011) StatePlane Florida East (US survey feet), and a public Miami building-data description identifies BLDG_HEIGHT as feet. The build also compares matched UNIQUEID records against the 2015 LOD2 geometry's Z ranges. The machine-readable report at assets/geo/south-beach-height-unit-audit.json records sample counts, median ratios and whether the local comparison confirms the unit. A low sample or vintage mismatch is marked inconclusive, not described as proof.
- Map origin reference: 10th St. & Ocean Dr., Miami Beach, coordinates 25.78050, -80.13053 (Florida public beach access record).

## Project code

Original game code in this repository is maintained for the MIAMI — After Hours project. Third-party assets and libraries remain subject to their respective licenses. Do not remove this file or the upstream license/attribution terms.


## Miami-Dade 3D LOD2 MultiPatch buildings

- Miami-Dade County, MiamiBeach_3DModel_WSL1, Buildings3D_MiamiBeach layer 1: https://services.arcgis.com/dVL5xxth19juhrDY/ArcGIS/rest/services/MiamiBeach_3DModel_WSL1/FeatureServer/1
- The layer is a Z-enabled esriGeometryMultiPatch model of Miami Beach planimetric buildings from 2015. The service documentation describes roof forms including eaves, gables and slopes; SOURCE values distinguish LiDAR-derived (L) and Miami-Dade planimetric (P) source features. The source spatial reference is Web Mercator with metre units.
- The query is clipped to the South Beach game block around 10th Street & Ocean Drive. Geometry is requested as GeoJSON with Z coordinates, converted into batched Three.js triangle geometry and a matching static Rapier trimesh. The model is LOD2 building geometry, not a complete photo-textured aerial city mesh.
- Attribution: Miami-Dade County Information Technology Department.
- Official layer documentation: https://services.arcgis.com/dVL5xxth19juhrDY/ArcGIS/rest/services/MiamiBeach_3DModel_WSL1/FeatureServer/1
