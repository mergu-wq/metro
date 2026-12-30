# MIAMI — After Hours

A first-person crime-thriller game prototype, set in an original South Beach-inspired street slice. The project is moving away from the previous Cesium map-walking prototype toward a real-time Three.js scene with Rapier rigid-body physics.

## Current vertical slice

- First-person WASD movement, mouse look, sprint, crouch, jump and pointer-lock handling.
- Rapier 3D dynamic capsule player body, ray-cast ground probing, fixed 60 Hz physics stepping, static building collision volumes and a drivable rigid-body car.
- A small hand-authored street block with asphalt, sidewalks, curb geometry, road markings, lamp posts, tropical palms and an ocean edge.
- GLB Art Deco building shells, palm-tree instancing and a GLB vehicle. The game does not create fake cube buildings when a model is missing.
- ambientCG PBR asphalt/concrete map download and unpack step.
- SSAO, restrained emissive bloom, one directional key light, controlled local street lights, fog, rain particles, day/night switch and a planar puddle reflection.
- Three original evidence interactions and localStorage progress persistence.
- Low-volume generated footstep effects, movement bob and input clearing when the browser window loses focus.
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
| Esc | Release mouse |

## Asset delivery

The build script downloads the listed CC0 GLB models from Mint's free-model endpoints and PBR JPEG texture maps from ambientCG. Every GLB is checked for the glTF binary header before being written. If an upstream endpoint is unavailable, the build reports the missing asset and does not manufacture a substitute model. Check Vercel build logs for the asset and material status lines.

See CREDITS_AND_LICENSES.md and asset_manifest.json.

## Important limitations — not a finished AAA game

This is an initial playable foundation, not a completed photorealistic open-world game.

- South Beach prefers the county's real 2015 LOD2 MultiPatch buildings (LiDAR / county planimetric source, roof forms and Z geometry), then fills unmatched IDs from the 2024 county footprint layer. Road centerlines, lane layout, sidewalks, street props and mission placement remain simplified; there is no complete Miami city map or region streaming.
- The Art Deco fallback models are generic CC0 models, not scans or exact reproductions of named Miami hotels. County-GIS buildings use a single static Rapier triangle-mesh collider fitted to their extruded footprints; fallback GLB buildings still use simplified box proxies.
- The player uses a dynamic capsule with basic movement. There is no full animation rig, stair solver, advanced foot IK, or finished crouch collider resizing yet.
- The vehicle is a rigid-body prototype with a simplified drive model, not a tire/suspension simulation.
- The traffic route is a small prototype. There is no full traffic-light logic, pedestrian navigation, skeletal NPC animation, police AI, or crowd simulation.
- SSAO, bloom, weather and planar reflection are wired into the render pipeline. The current free county source provides LOD2 geometry, not a fully textured photogrammetric city mesh; high-density aerial mesh coverage, volumetric lighting, full-screen weather response and production-grade LOD/occlusion streaming are not implemented.
- No browser end-to-end acceptance test has yet certified every control on every device.

Do not describe this repository state as complete. The next milestone should extend the GIS-grounded South Beach block with surveyed street centerlines, facade-quality architecture, rigged animated NPCs, robust mesh collision, vehicle handling and district chunk streaming.


## South Beach GIS block

The build fetches two geographically bounded public county layers around 10th Street & Ocean Drive. First choice: Miami-Dade's 2015 LOD2 MultiPatch layer (Z-enabled, roof forms and LiDAR / planimetric source flags) is converted into a batched Three.js mesh with metre-relative Z and one matching static Rapier triangle-mesh collider. Second choice: unmatched buildings are filled from Miami-Dade's 2024 Building_Footprints layer 32, using BLDG_HEIGHT in US survey feet converted to metres, with FLOORS as a fallback. A live build audit compares the LOD2 Z ranges with HEIGHT / BLDG_HEIGHT attributes by UNIQUEID and reports the inferred unit; an inconclusive vintage or ID match is explicitly shown rather than silently treated as proof. The LOD2 mesh receives CC0 photogrammetry-derived PaintedPlaster017 PBR surface maps and batched glass window panels. These surface textures are not photographs of named Miami facades. This is real county LOD2 geometry, not a fully textured aerial photogrammetric city mesh.

If the public ArcGIS service is unavailable during a build, the project keeps the existing CC0 Art Deco GLB fallback models. The runtime status label distinguishes the county-GIS path from the fallback. The data source, attribution and current height-unit assumption are documented in CREDITS_AND_LICENSES.md.


## Real 3D building source and height audit

- LOD2 primary source: Miami-Dade County's MiamiBeach_3DModel_WSL1 MultiPatch FeatureServer layer 1. The county description identifies 2015 building models, LiDAR/planimetric source flags, Z coordinates, and roof-form detail such as eaves, gables and slopes.
- Gap-fill source: Miami-Dade County's 2024 Building_Footprints layer 32. The build interprets BLDG_HEIGHT as US survey feet and converts it to metres; FLOORS is used only if height is missing. This is supported by the field's Miami data documentation and the EPSG:6438 / ESRI:103022 Florida East US-survey-foot spatial reference. A local matched-building audit compares the value with LOD2 Z ranges and records whether it confirms or remains inconclusive.
- Surface maps: ambientCG PaintedPlaster017 1K CC0 PBR; the page identifies its material capture technique as surface photogrammetry. It is a generic plaster surface material, not a scan of a Miami building.
- Run `npm run test:geo` to query both services, generate the Z-height comparison report and validate the live LOD2 geometry.
