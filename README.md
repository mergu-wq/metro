# MIAMI — After Hours

A first-person crime-thriller game prototype, set in an original South Beach-inspired street slice. The project is moving away from the previous Cesium map-walking prototype toward a real-time Three.js scene with Rapier rigid-body physics.

## Current vertical slice

- First-person WASD movement, mouse look, sprint, crouch, jump and pointer-lock handling.
- Rapier 3D dynamic capsule player body, ray-cast ground probing, fixed 60 Hz physics stepping, static building collision volumes and a drivable rigid-body car.
- An expanded South Beach district built around Miami-Dade County street centerlines: asphalt road ribbons, offset sidewalks, pedestrian crossings, street-name signs, lamps, tropical planting and a longer Atlantic promenade.
- Expanded county LOD2 building shells and 2018 footprint gap-fill from the wider South Beach query window, with split roof / facade PBR, batched glazing and Art Deco trim, CC0 fallback models, palm-tree instancing and a GLB vehicle.
- Dedicated ambientCG PBR surfaces for asphalt, concrete, photogrammetry paving stones, weathered timber boardwalk and beach sand; color, normal and roughness maps respond to the scene lighting.
- A Lummus Park coastal verge with instanced grass / sea-grape planting, Ocean Drive cafe parasols and seating, curbside parked vehicles, double-yellow centre marking and calibrated street lamps.
- Atmospheric procedural Miami sky for daytime, night stars and moon, restrained bloom, calibrated key / fill lighting, rain-driven surface wetness, fog, rain particles and planar puddle reflection.
- Five-step investigation arc with five individually modeled evidence props: a photograph, camera memory card, hotel keycard, harbor ledger and voice recorder.
- A persistent case journal (J) that records recovered evidence, reveals analysis notes, pauses player simulation while open and migrates existing three-clue v2 saves without discarding progress.
- Evidence markers animate subtly and distinguish the active lead from unrecovered future clues.
- Low-volume generated footstep effects, movement bob and input clearing when the browser window loses focus.
- Adaptive render resolution: repeated low-FPS windows lower pixel density in small steps; sustained headroom restores it toward the device's capped native scale.
- Local source/manifest validation through `npm test`.
- A lightweight moving-car route prototype and a simple first-person driving mode.

## Run locally

Requires Node.js 20 or newer. The build step fetches the free asset files into the assets folder and checks JavaScript syntax.

\`\`\`bash
npm run build
npm test
python -m http.server 8000
\`\`\`

Open http://localhost:8000. Do not open the module-based game as a file URL.

## Controls

| Key | Action |
| --- | --- |
| WASD | Walk / drive |
| Mouse | Look around |
| Shift | Sprint |
| Ctrl | Crouch (camera height) |
| Space | Jump |
| E | Examine evidence / enter nearby vehicle |
| F | Enter or exit vehicle |
| J | Open / close the case journal (pauses player movement) |
| Esc | Release mouse / close journal |

## Asset delivery

The build script downloads the listed CC0 GLB models from Mint's free-model endpoints and PBR JPEG texture maps from ambientCG. Every GLB is checked for the glTF binary header before being written. If an upstream endpoint is unavailable, the build reports the missing asset and does not manufacture a substitute model. Check GitHub Actions build logs for the asset and material status lines.

See CREDITS_AND_LICENSES.md and asset_manifest.json.

## Important limitations — not a finished AAA game

This is an expanded playable vertical slice, not a completed photorealistic open-world game.

- South Beach uses the county's real 2015 LOD2 MultiPatch buildings (LiDAR / county planimetric source, roof forms and Z geometry), then adds unmatched records from the county-wide 2018 footprint layer. Both coordinate systems are converted to the same local ground-metre frame, and 2D buildings already represented by 3D geometry are filtered using IDs and spatial overlap. Road centerlines now come from Miami-Dade GIS, but carriageway widths, offset sidewalks and crossings are reconstructed approximations because this source is a centerline layer rather than surveyed curb / pavement polygons. This is still a South Beach district slice, not a complete Miami city map, and there is no district streaming yet.
- The Art Deco fallback models are generic CC0 models, not scans or exact reproductions of named Miami hotels. County LOD2 shells use a static Rapier triangle mesh derived from their real MultiPatch faces; 2D gap-fill buildings use a separate footprint-derived triangle mesh; fallback GLB buildings retain simplified box proxies.
- The player uses a dynamic capsule with basic movement. There is no full animation rig, stair solver, advanced foot IK, or finished crouch collider resizing yet.
- The vehicle is a rigid-body prototype with a simplified drive model, not a tire/suspension simulation.
- The traffic route is a small prototype. There is no full traffic-light logic, pedestrian navigation, skeletal NPC animation, police AI, or crowd simulation.
- SSAO, restrained bloom, procedural atmospheric sky, rain and roughness-based wet surfaces are implemented. The county source still provides LOD2 geometry rather than a fully textured photogrammetric city mesh; building facades use generic CC0 PBR plus procedural windows and trim, not real facade photographs. There is no verified free city-scale aerial mesh for this exact block, no full volumetric lighting, no production-grade LOD/occlusion streaming, and rain does not create physically simulated puddle accumulation.
- No browser end-to-end acceptance test has yet certified every control on every device.

Do not describe this repository state as complete. The next milestone should replace estimated road widths with surveyed pavement edges, add facade-quality architecture, rigged animated NPCs, robust mesh collision, vehicle handling and district chunk streaming.


## South Beach GIS block

The build queries the Miami Beach-area county 2015 LOD2 MultiPatch layer and county-wide 2018 BuildingFootprint2D layer over an expanded 500m × 360m Web Mercator window around 10th Street & Ocean Drive. A separate Miami-Dade county street-centerline layer supplies the surrounding local street grid. Primary geometry is the county's Z-enabled LOD2 roof and wall surface model, including LiDAR / planimetric source flags, converted to a batched Three.js mesh and one matching static Rapier triangle-mesh collider. The 2D county polygons fill only buildings not represented in the LOD2 UNIQUEID set. The build compares matched LOD2 Z ranges (metres) against both layers' HEIGHT fields by UNIQUEID; only a robust median ratio near 0.3048 or 1.0 is accepted as feet or metres. If the sample is inconclusive, the game does not guess a unit and uses a conservative fallback height for 2D-only buildings. LOD2 wall planes receive CC0 photogrammetry-derived PaintedPlaster017 PBR; roof planes use a separate Concrete047A PBR set. Facades add batched glass panels, warm-metal frame rails, mullions and restrained floor stringcourses. These are generic surface materials and procedural details, not photographs of Miami hotel facades. This is real county LOD2 geometry with separate wall/roof PBR and batched facade detailing, not a fully textured aerial photogrammetric city mesh.

If the public ArcGIS service is unavailable during a build, the project keeps the existing CC0 Art Deco GLB fallback models. The runtime status label distinguishes the county-GIS path from the fallback. The data source, attribution and current height-unit assumption are documented in CREDITS_AND_LICENSES.md.


## Real 3D building source and height audit

- LOD2 primary source: Miami-Dade County's MiamiBeach_3DModel_WSL1 MultiPatch FeatureServer layer 1. The county description identifies 2015 building models, LiDAR/planimetric source flags, Z coordinates, and roof-form detail such as eaves, gables and slopes.
- Gap-fill source: Miami-Dade County's county-wide 2018 BuildingFootprint2D layer 0. It supplies 11 two-dimensional footprints in the South Beach query window. Its `HEIGHT` values are not assumed to be feet or metres: there are no matching `UNIQUEID` records in the current 2015 LOD2 sample, so the runtime uses an 8.5m fallback for these 2D-only buildings.
- Surface maps: ambientCG PaintedPlaster017 1K CC0 PBR; the page identifies its material capture technique as surface photogrammetry. It is a generic plaster surface material, not a scan of a Miami building.
- The local height report at `assets/geo/south-beach-height-unit-audit.json` keeps each vintage's unit result separate. Run `npm run test:geo` to query both services, decode MultiPatch surfaces, generate the Z-height comparison report and validate the live geometry.


## Photogrammetry availability and free-asset constraint

The current public Miami-Dade building data is real 2015 LOD2 geometry, not a city-scale photo-textured photogrammetry mesh. The facade plaster map is a generic CC0 photogrammetry-derived material, not an image of any real Miami building.

A genuine Miami photogrammetry candidate was reviewed: Aerometrex advertises a 2 cm GSD, 9.1 km² Miami model captured in 2021, with fully textured mesh outputs including Cesium 3D Tiles, FBX, i3S-SLPK and OBJ. Its page requires a quote and does not publish a free downloadable asset or a CC0 redistribution license, so it has not been imported into this free-only repository. Its AOI preview should be checked with the vendor against the exact South Beach game block before any purchase.

The 2025 3D CAD Browser Miami city mesh was also reviewed. Its published geographic bounds end at longitude -80.1751, west of the game's South Beach origin near -80.13053, and the page requires a paid account. It is not a valid free source for this South Beach block.


## Expanded South Beach street district

The current map window now covers a wider area around the 10th Street & Ocean Drive origin. Building geometry is queried from the county LOD2 and 2018 footprint layers over a 500m × 360m Web Mercator envelope. Street centerlines come from the county's `MapCache/BaseMap / Streets5999to0` layer (layer 26) and are converted from WGS84 into the same local ground-metre frame.

The runtime builds continuous asphalt ribbons from those centerlines, offsets parallel photogrammetry-paved sidewalks, and places zebra crossings where independent street lines intersect. Ocean Drive receives a restrained double-yellow centreline, locally built cafe terrace parasols and furniture, curbside parked-car dressing and low-intensity street lamps. Lummus Park adds an instanced grass verge and sea-grape planting. Dedicated scanned PBR surfaces also cover the timber boardwalk and beach sand. If the street layer is unavailable, the wider hand-authored main-street fallback remains in place.

The Atlantic edge is also longer: a boardwalk, sand strip, animated low-amplitude water surface, shoreline foam, fourteen beach umbrella / lounger sets and two Miami-style lifeguard towers extend the beach scene. The added beach props and the road-width / sidewalk geometry are authored presentation assets; they are not claimed as source GIS features.

Important data limitation: layer 26 supplies selected street centerlines, not measured curb-to-curb pavement edges or sidewalk polygons. Road widths and sidewalk offsets are therefore approximations. The county LOD2 buildings remain the geographically grounded 3D building source.
