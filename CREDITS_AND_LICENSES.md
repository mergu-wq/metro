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
- Metal Plates 006 1K JPG — https://ambientcg.com/view?id=MetalPlates006

The asset pages publish the materials under CC0. ZIP downloads are requested by scripts/fetch-assets.mjs; selected Color, NormalGL, Roughness, Metalness, AmbientOcclusion and Displacement maps are stored in assets/materials/ when present. Metal Plates 006 supplies mapped metallic response and relief for instanced street hardware; unavailable optional channels remain absent rather than being fabricated.

## Runtime libraries

- Three.js — https://github.com/mrdoob/three.js — MIT License.
- Rapier 3D — https://github.com/dimforge/rapier — Apache-2.0 / MIT dual license.
- Three.js post-processing examples and Reflector are part of the Three.js repository and use its license.

## Geographic data research

- Miami-Dade County Open Data Hub: https://opendata.miamidade.gov/ — public machine-readable spatial and tabular datasets.
- Miami-Dade Building Footprints metadata: https://gdsc.idsc.miami.edu/detail/mdc_building_footprints — footprint records include height, source and year metadata. The layer is now wired into the South Beach build/runtime as extruded building massing.

## Miami-Dade 2D building footprint data

- Miami-Dade County, BuildingFootprint2D FeatureServer, layer 0: https://services.arcgis.com/8Pc9XBTAsYuxx9Ny/arcgis/rest/services/BuildingFootprint2D_gdb/FeatureServer/0
- The county-wide polygon layer has a 2018 planimetric update, a Web Mercator (EPSG:3857) extent that includes Miami Beach, and fields UNIQUEID, SOURCE, YEARUPDATE, TYPE and HEIGHT. Official layer metadata: https://services.arcgis.com/8Pc9XBTAsYuxx9Ny/arcgis/rest/services/BuildingFootprint2D_gdb/FeatureServer/0; county dataset record: https://gdsc.idsc.miami.edu/detail/mdc_building_footprints.
- The current 2D query is clipped to the 10th Street & Ocean Drive block and only fills buildings absent from the 2015 LOD2 layer. It is not represented as LOD2 or photogrammetry.
- The 2018 layer HEIGHT field is audited independently against 2018 features matched by UNIQUEID to 2015 LOD2 records. The current South Beach extract has zero matched IDs, so this layer's unit remains inconclusive and runtime uses 8.5m for 2D-only buildings. The 2015 LOD2 unit result is not borrowed or applied to this separate vintage.

## Miami-Dade 3D LOD2 MultiPatch buildings

- Miami-Dade County, MiamiBeach_3DModel_WSL1, Buildings3D_MiamiBeach layer 1: https://services.arcgis.com/dVL5xxth19juhrDY/ArcGIS/rest/services/MiamiBeach_3DModel_WSL1/FeatureServer/1
- The layer is a Z-enabled esriGeometryMultiPatch model of Miami Beach planimetric buildings from 2015. The county describes roof forms including eaves, gables and slopes; SOURCE values distinguish LiDAR-derived (L) and Miami-Dade planimetric (P) features. The source spatial reference is Web Mercator with metre units.
- Geometry is queried around the South Beach game block as native `f=json` MultiPatch binary surfaces. The build decompresses the 12-byte-wrapped zlib payload and decodes part offsets/types, XY vertices and the per-vertex Z array; those real surfaces are converted into batched Three.js geometry and a matching static Rapier trimesh.
- In the current live extract, the 2015 LOD2 `HEIGHT` field is confirmed as metres from 10 same-feature comparisons (median geometry/attribute ratio 1.0039).
- Rendering note: the importer separates roof planes from wall planes and applies the existing CC0 Concrete047A PBR to roofs and PaintedPlaster017 PBR to walls. Facade windows, warm-metal frames, mullions and floor stringcourses are batched procedural geometry; none of these details are misrepresented as source photogrammetry.
- Attribution: Miami-Dade County Information Technology Department.

## Project code

Original game code in this repository is maintained for the MIAMI — After Hours project. Third-party assets and libraries remain subject to their respective licenses. Do not remove this file or the upstream license/attribution terms.



## Photogrammetry source review — not imported

- Aerometrex, Miami 2 cm 3D Model: https://aerometrex.com/models/miami-3d-model-2cm/
- The vendor describes a fully textured aerial-photogrammetry mesh captured January–April 2021 at 2 cm GSD over 9.1 km², with 5 cm RMSE and possible outputs including Cesium 3D Tiles, FBX, i3S-SLPK and OBJ. The page routes acquisition through a quote request; it does not provide a free downloadable asset or an open redistribution license. It is therefore not included in this free-asset build. The coverage diagram suggests a Miami Beach strip, but exact South Beach block coverage must be verified by the vendor.
- 3D CAD Browser, Miami City 2025: https://www.3dcadbrowser.com/3d-model/miami-city-fl-usa-2025
- Its published bounds are longitude -80.2311 to -80.1751; the current South Beach game origin is around -80.13053, east of that extent. The page also requires a paid account. It is not used.
- No freely downloadable, openly licensed, city-scale photogrammetry mesh with verified coverage of the current 10th Street & Ocean Drive block was identified during this source review. The county LOD2 geometry remains the free, geographically aligned 3D source.


## Miami-Dade County surveyed pavement-edge linework

- Primary South Beach source: Miami-Dade County Information Technology Department, MD_Emaps / EdgeOfPavement, MapServer layer 104: https://gisweb.miamidade.gov/ArcGIS/rest/services/MD_Emaps/MapServer/104
- The county describes this planimetric layer as the outline of publicly travelled streets and roads, including paved shoulders. It was updated inside the Urban Development Boundary from 2013 orthophotography and outside it from 2012 orthophotography; the layer metadata records the 2014-03 production update.
- The build first checks the newer Rickenbacker_Linework_08222025 Edge of Pavement candidate (FeatureServer layer 0). Its live published extent did not intersect the South Beach game window, so that candidate returned no features there; the build then queries the county-wide MD_Emaps layer 104.
- Retrieved features are clipped to the shared 900m × 700m projected South Beach window, returned as WGS84 GeoJSON, and direction-matched to the county street centreline paths. When both sides have adequate samples, the asphalt ribbon and side-specific sidewalk offsets use the measured left/right pavement distances; unmatched stretches retain the conservative centreline-width fallback.
- These are planimetric pavement outlines, not a current lidar curb-height survey. Sidewalk surface widths remain game-side offsets beyond the mapped pavement boundary.
- Attribution: Miami-Dade County Information Technology Department.

## Miami-Dade County street centerlines

- Source: Miami-Dade County ITD GIS, MapCache/BaseMap, `Streets5999to0` feature layer (layer 26).
- Service: https://gisweb.miamidade.gov/arcgis/rest/services/MapCache/BaseMap/MapServer/26
- The game queries an expanded Web Mercator envelope around the South Beach origin and requests WGS84 GeoJSON linework. Those centerlines are converted into the game's local ground-metre coordinate frame.
- The runtime reconstructs pavement ribbons, offset sidewalks and junction crossings from the centerlines. The source layer does not provide surveyed road-edge or sidewalk polygons, so those widths are game-side estimates and must not be described as survey-grade geometry.
- Attribution: Miami-Dade County, ITD - GIS.


## Additional CC0 photogrammetry PBR materials

- Paving Stones 144 — https://ambientcg.com/view?id=PavingStones144 — 1K JPG maps for the South Beach sidewalk and pedestrian paving.
- Planks 021 — https://ambientcg.com/view?id=Planks021 — 1K JPG maps for the timber promenade / boardwalk surface.
- Ground 055 S — https://ambientcg.com/view?id=Ground055S — 1K JPG maps for the Atlantic beach sand.

ambientCG identifies these sets as surface-photogrammetry PBR materials and publishes them under CC0. The build selects Color, NormalGL and Roughness maps when available and downloads the 1K JPG archives during asset preparation. These are real scanned material surfaces, not a photogrammetric 3D scan of the South Beach buildings.


## City of Miami Beach cadastral and historic GIS

- City of Miami Beach GIS, `gc_Cadastral` MapServer: https://gis.miamibeachfl.gov/public/rest/services/gc/gc_Cadastral/MapServer
- Parcels, layer 6: https://gis.miamibeachfl.gov/public/rest/services/gc/gc_Cadastral/MapServer/6. Provides parcel polygons and attributes including `FOLIO`, `DOR_DESC`, `DISTRICT`, `LOT_SIZE`, `YEAR_BUILT` and site-address fields. Used only for spatial metadata matching to county LOD2 building shells.
- Historic Sites, layer 7: https://gis.miamibeachfl.gov/public/rest/services/gc/gc_Cadastral/MapServer/7. Provides designated historic-site polygons and fields `HPS_number`, `Name`, `Hist_Site` and `Hist_Dist`.
- Historic Districts, layer 8: https://gis.miamibeachfl.gov/public/rest/services/gc/gc_Cadastral/MapServer/8. Official district polygons are used to select the district's Tropical Deco facade profile.
- Attribution: City of Miami Beach GIS. Source geometry and field metadata are used as published; game-side facade detailing remains original procedural scene geometry.

## OpenStreetMap urban context

- Source: OpenStreetMap contributors, queried through public Overpass API endpoints for the South Beach game window.
- Main map: https://www.openstreetmap.org/
- Copyright / attribution: https://www.openstreetmap.org/copyright
- License: Open Database License (ODbL). Data is used for mapped building / venue outlines, hotel and retail tags, building names / heights / floor counts where present, access lanes, pedestrian passages, entrances and mapped green-space areas.
- OSM coverage is incomplete and tags are community maintained. Names, heights and use profiles are only applied when a building can be spatially matched; the scene does not invent hotel names for unmatched buildings.
