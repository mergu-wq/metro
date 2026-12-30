# MIAMI — After Hours

A first-person crime-thriller game prototype, set in an original South Beach-inspired street slice. The project is moving away from the previous Cesium map-walking prototype toward a real-time Three.js scene with Rapier rigid-body physics.

## Current vertical slice

- First-person WASD movement, mouse look, sprint, crouch, jump and pointer-lock handling.
- Rapier 3D dynamic capsule player body, ray-cast ground probing, fixed 60 Hz physics stepping, static building collision volumes and a drivable rigid-body car.
- An expanded South Beach district built around Miami-Dade County street centerlines: asphalt road ribbons, offset sidewalks, pedestrian crossings, street-name signs, lamps, tropical planting and a longer Atlantic promenade.
- Expanded county LOD2 building shells and 2018 footprint gap-fill, enriched by spatially matched Miami Beach parcel, historic-site, historic-district and OpenStreetMap metadata. The original county shells and all existing GLB models are preserved; a new code-driven photoreal surface pass adds weathered plaster, salt / rain runoff, roof mottling, physically shaded metalwork and night-window interiors.
- Hotel / Tropical Deco / commercial / residential / Streamline facade profiles with batched glazing, projecting concrete eyebrows, selected balcony slabs and rails, ground-floor entrance frames, historic property names, restrained nautical portholes and deterministic warm-lit interior panes after dark.
- Rooftop HVAC/service units batched as InstancedMesh, with mapped hotel and shop frontage metadata rather than invented brand signage.
- Dedicated ambientCG PBR surfaces for asphalt, concrete, paving stones, weathered timber, beach sand and metallic street hardware; available color, normal, roughness, metalness, AO and surface-relief channels are wired into physically based materials. A procedural Miami skyline equirectangular environment gives glass, vehicle paint and metal a continuous local reflection source.
- A Lummus Park coastal verge with instanced grass / sea-grape planting, InstancedMesh-batched umbrellas, loungers, bollards and street-light hardware, Ocean Drive cafe seating and curbside parked vehicles.
- OpenStreetMap block passages, service alleys and mapped pocket-garden / green-space geometry, plus visible attribution to Miami-Dade County, City of Miami Beach and OpenStreetMap contributors.
- Unified cinematic render chain: RenderPass → SSAO → thresholded emissive bloom → color grade / screen-space atmospheric light scattering → OutputPass, with ACES tone mapping at output. One directional key light owns the scene shadows; low-intensity hemisphere fill is controlled by the shared weather profile.
- Custom Atlantic water shader with multi-frequency wind-driven waves, analytic normals, a real planar scene-reflection capture, Fresnel sky contribution, moving shoreline foam, depth tint and storm-agitated specular response.
- Three localized rain-only planar street-puddle reflections plus planar Atlantic reflection; wet asphalt, paving and promenade surfaces gain clearcoat. A CINEMA ON/OFF switch disables only the grade, not lighting or weather.
- Five-step investigation arc with five individually modeled evidence props: a photograph, camera memory card, hotel keycard, harbor ledger and voice recorder.
- A persistent case journal (J) that records recovered evidence, reveals analysis notes, pauses player simulation while open and migrates existing three-clue v2 saves without discarding progress.
- Four shared weather profiles—clear, sea mist, tropical rain and storm—coordinate fog density, key/fill light, wind, water motion, wet materials and precipitation. Driving speed tilts and lengthens rain streaks and smoothly widens the camera FOV.
- Evidence markers animate subtly and distinguish the active lead from unrecovered future clues.
- Low-volume generated footstep effects, movement bob and input clearing when the browser window loses focus.
- Adaptive render resolution: repeated low-FPS windows lower pixel density in small steps; sustained headroom restores it toward the device's capped native scale.
- Local source/manifest validation through `npm test`; GitHub Pages builds also launch a headless Chromium WebGL smoke test against the prepared site.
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

- South Beach uses the county's real 2015 LOD2 MultiPatch buildings (LiDAR / county planimetric source, roof forms and Z geometry), then adds unmatched records from the county-wide 2018 footprint layer. City of Miami Beach parcel, historic-site and historic-district records and OSM building / venue tags are spatially matched to the LOD2 shells; they drive facade type, height / floor count, real property naming and block detail. OSM service lanes, pedestrian passages and mapped open spaces supplement the county street centerlines. These new details are rendered geometry, not a substitute for current high-density photo-textured building scans. Carriageway widths, offset sidewalks and crossings remain approximations because the county street source is a centerline layer rather than surveyed curb / pavement polygons. This is still a South Beach district slice, not a complete Miami city map, and there is no district streaming yet.
- The Art Deco fallback models are generic CC0 models, not scans or exact reproductions of named Miami hotels. County LOD2 shells use a static Rapier triangle mesh derived from their real MultiPatch faces; 2D gap-fill buildings use a separate footprint-derived triangle mesh; fallback GLB buildings retain simplified box proxies.
- The player uses a dynamic capsule with basic movement. There is no full animation rig, stair solver, advanced foot IK, or finished crouch collider resizing yet.
- The vehicle is a rigid-body prototype with a simplified drive model, not a tire/suspension simulation.
- The traffic route is a small prototype. There is no full traffic-light logic, pedestrian navigation, skeletal NPC animation, police AI, or crowd simulation.
- SSAO, emissive-threshold bloom, a procedural atmospheric sky, screen-space light scattering and localized planar reflections are implemented. The light scattering is a screen-space sun-shaft approximation, not a full volumetric ray-marched fog solution. The current district has no modeled marina/harbor basin, so planar harbor reflections are not claimed. The county source still provides LOD2 geometry rather than a fully textured photogrammetric city mesh; facade architecture is driven by real parcel / historic / OSM tags but its eyebrows, balconies, glazing, portholes and signage frames are game-generated geometry, not texture captures from those exact buildings. There is no verified free city-scale aerial mesh for this exact block, no production-grade LOD/occlusion streaming, and rain does not create physically simulated puddle accumulation.
- GitHub Pages runs a headless Chromium / WebGL 2 acceptance test for the real county world, shader compilation and weather/day-night/cinema controls. It does not certify every graphics driver or every user's hardware.

Do not describe this repository state as complete. The next milestone should replace estimated road widths with surveyed pavement edges, add facade-quality architecture, rigged animated NPCs, robust mesh collision, vehicle handling and district chunk streaming.


## South Beach GIS block

The build queries the Miami Beach-area county 2015 LOD2 MultiPatch layer and county-wide 2018 BuildingFootprint2D layer over an expanded 900m × 700m Web Mercator window around 10th Street & Ocean Drive. A separate Miami-Dade county street-centerline layer supplies the surrounding local street grid. Primary geometry is the county's Z-enabled LOD2 roof and wall surface model, including LiDAR / planimetric source flags, converted to a batched Three.js mesh and one matching static Rapier triangle-mesh collider. The 2D county polygons fill only buildings not represented in the LOD2 UNIQUEID set. The build compares matched LOD2 Z ranges (metres) against both layers' HEIGHT fields by UNIQUEID; only a robust median ratio near 0.3048 or 1.0 is accepted as feet or metres. If the sample is inconclusive, the game does not guess a unit and uses a conservative fallback height for 2D-only buildings. LOD2 wall planes receive CC0 photogrammetry-derived PaintedPlaster017 PBR; roof planes use a separate Concrete047A PBR set. Facades add batched glass panels, warm-metal frame rails, mullions and restrained floor stringcourses. These are generic surface materials and procedural details, not photographs of Miami hotel facades. This is real county LOD2 geometry with separate wall/roof PBR and batched facade detailing, not a fully textured aerial photogrammetric city mesh.

If the public ArcGIS service is unavailable during a build, the project keeps the existing CC0 Art Deco GLB fallback models. The runtime status label distinguishes the county-GIS path from the fallback. The data source, attribution and current height-unit assumption are documented in CREDITS_AND_LICENSES.md.


## Real 3D building source and height audit

- LOD2 primary source: Miami-Dade County's MiamiBeach_3DModel_WSL1 MultiPatch FeatureServer layer 1. The county description identifies 2015 building models, LiDAR/planimetric source flags, Z coordinates, and roof-form detail such as eaves, gables and slopes.
- Gap-fill source: Miami-Dade County's county-wide 2018 BuildingFootprint2D layer 0. The expanded query retrieves the features available inside the shared South Beach extent; the exact count is recorded by the current GIS build, not hard-coded in this README. Its `HEIGHT` values are not assumed to be feet or metres: there are no matching `UNIQUEID` records in the current 2015 LOD2 sample, so the runtime uses an 8.5m fallback for these 2D-only buildings.
- Surface maps: ambientCG PaintedPlaster017 1K CC0 PBR; the page identifies its material capture technique as surface photogrammetry. It is a generic plaster surface material, not a scan of a Miami building.
- The local height report at `assets/geo/south-beach-height-unit-audit.json` keeps each vintage's unit result separate. Run `npm run test:geo` to query both services, decode MultiPatch surfaces, generate the Z-height comparison report and validate the live geometry.


## Photogrammetry availability and free-asset constraint

The current public Miami-Dade building data is real 2015 LOD2 geometry, not a city-scale photo-textured photogrammetry mesh. The facade plaster map is a generic CC0 photogrammetry-derived material, not an image of any real Miami building.

A genuine Miami photogrammetry candidate was reviewed: Aerometrex advertises a 2 cm GSD, 9.1 km² Miami model captured in 2021, with fully textured mesh outputs including Cesium 3D Tiles, FBX, i3S-SLPK and OBJ. Its page requires a quote and does not publish a free downloadable asset or a CC0 redistribution license, so it has not been imported into this free-only repository. Its AOI preview should be checked with the vendor against the exact South Beach game block before any purchase.

The 2025 3D CAD Browser Miami city mesh was also reviewed. Its published geographic bounds end at longitude -80.1751, west of the game's South Beach origin near -80.13053, and the page requires a paid account. It is not a valid free source for this South Beach block.


## Expanded South Beach street district

The current map window now covers a wider area around the 10th Street & Ocean Drive origin. Building geometry is queried from the county LOD2 and 2018 footprint layers over a 900m × 700m Web Mercator envelope. Street centerlines come from the county's `MapCache/BaseMap / Streets5999to0` layer (layer 26) and are converted from WGS84 into the same local ground-metre frame.

The runtime builds continuous asphalt ribbons from those centerlines, offsets parallel photogrammetry-paved sidewalks, and places zebra crossings where independent street lines intersect. Ocean Drive receives a restrained double-yellow centreline, locally built cafe terrace parasols and furniture, curbside parked-car dressing and low-intensity street lamps. Lummus Park adds an instanced grass verge and sea-grape planting. Dedicated scanned PBR surfaces also cover the timber boardwalk and beach sand. If the street layer is unavailable, the wider hand-authored main-street fallback remains in place.

The Atlantic edge is also longer: a boardwalk, sand strip, animated low-amplitude water surface, shoreline foam, fourteen beach umbrella / lounger sets and two Miami-style lifeguard towers extend the beach scene. The added beach props and the road-width / sidewalk geometry are authored presentation assets; they are not claimed as source GIS features.

Important data limitation: layer 26 supplies selected street centerlines, not measured curb-to-curb pavement edges or sidewalk polygons. Road widths and sidewalk offsets are therefore approximations. The county LOD2 buildings remain the geographically grounded 3D building source.


## South Beach building and block detail — v0.8.0

The county's actual LOD2 shell geometry remains the primary building shape. At build time, each building's local metre-space bounds are compared with:
- City of Miami Beach Parcels (layer 6), including land-use description, year built and site address fields.
- City of Miami Beach Historic Sites (layer 7) and Historic Districts (layer 8).
- OpenStreetMap building outlines, hotel / shop / amenity tags, names, heights, floor counts, access lanes, pedestrian paths, entrances and mapped green-space polygons.

Metadata is matched spatially to each LOD2 building rather than assigning a global style by street. The resulting profile selects hotel, commercial, Tropical Deco, residential or Streamline Moderne facade rhythms. The LOD2 walls receive additional geometry for hotel / retail entrance frames, glazing and mullions, projecting window eyebrows, selected balcony slabs and railings, floor bands, real mapped property-name plaques, selected nautical portholes, and rooftop HVAC equipment batched as instanced meshes. Where metadata is absent, the county's base building still renders without an invented hotel name.

OpenStreetMap service alleys and pedestrian passages are reconstructed as ground ribbons; mapped pocket gardens and grass / scrub polygons add block-level green patches. Those OSM geometries are map data, while details such as shrubs are game-side scene dressing. Data credit is shown in the game; see [CREDITS_AND_LICENSES.md](CREDITS_AND_LICENSES.md).

**Scope:** this is a significant facade and block-detail pass on the South Beach vertical slice. It does not turn 2015 LOD2 surfaces into true photographed building facades or a current city-scale photogrammetric scan. Real hotel textures and full block / district streaming remain future work.


## Property-specific facades and neighboring blocks — v0.9.0

The GIS query footprint is now shared by the county 2015 LOD2 buildings, county 2018 gap-fill footprints, county street centerlines, City of Miami Beach parcel / historic layers and OpenStreetMap. The common window is 900m × 700m in Web Mercator (approximately 810m × 630m on the ground at the game origin), extending the vertical slice into neighboring South Beach blocks rather than merely widening the hand-authored road.

When the Miami-Dade street-centerline service is unavailable, the build now reuses mapped OpenStreetMap highway ways as an explicitly attributed road-centerline fallback. County streets remain preferred whenever their service returns valid data. The OSM path is marked separately in source metadata and uses conservative name/class-based road widths; it does not claim county survey provenance. If the county pavement-edge service is also unavailable, the existing centreline-width approximation remains active—OSM lines are never treated as surveyed pavement boundaries.

Each LOD2 building receives a deterministic facade design signature from its stable source identifier, spatially matched parcel use, construction year, OSM tags and height. Signatures vary the bay spacing and glazing proportions, vertical pier rhythm, concrete eyebrow depth, balcony cadence, podium band and stepped cornice / parapet treatment. They are deliberately repeatable across builds and never fabricate a named hotel where the source has no name.

Facade geometry is batched into 300m spatial chunks. Medium-distance glazing and frame detail remains visible out to 315m; projecting eyebrows, balcony rails, pilasters, crown relief and mapped property plaques use the closer 172m tier. The active player-camera position updates these ranges during play. This is distance-based detail visibility for architectural dressing, not full asynchronous world streaming.

The expanded beach presentation extends the Lummus Park lawn, boardwalk, sand corridor and low-amplitude Atlantic surface along the longer north-south extent. Street-tree placement is instanced, OSM courtyards are combined into a single ground mesh, and mapped sea-grape shrubs use an InstancedMesh rather than individual scene objects. The lamp cap remains conservative to avoid over-brightening and unnecessary dynamic light cost.

**Scope remains explicit:** the primary building shells are real county 2015 LOD2 geometry, not fully textured photogrammetric hotel scans. Facade ornament is procedural, driven by public map metadata and stable source IDs. The wider query may return more buildings and street context, but feature counts depend on upstream service coverage at build time. Full district streaming and photographed Miami facades remain future work.


## Unified real-time graphics and weather — v0.12.0

The renderer now follows one owned graph: scene render → SSAO contact shading → emissive-threshold bloom → cinematic / atmospheric screen-space shader → OutputPass. The renderer uses ACES filmic tone mapping. One directional key light owns the shadow map; a restrained hemisphere fill is the only broad ambient contribution. Street lamps do not spawn point lights: their poles, arms, housings and low-output emitter planes are InstancedMesh batches. Neon signage uses emissive maps, so bloom responds to actual light-emitting surfaces rather than broadly lifting every lamp.

PBR material sets cover asphalt, concrete, facade plaster, stone paving, timber, sand and metallic street hardware. The new ambientCG Metal Plates 006 material adds mapped base color, normal, roughness and metalness to repeated metal props, with AO / relief channels when supplied. Available AO is enabled on concrete, paving, timber, sand and LOD2 roof meshes, with UV2 attributes carried by the relevant geometry. Glass retains a physical clearcoat / roughness response. These are reusable surface scans or procedural PBR materials—not photogrammetric captures of named buildings.

One shared graphics profile controls clear, sea-mist, tropical-rain and storm presets. It drives key/fill illumination, fog, screen-space atmospheric scattering, precipitation, wind and Atlantic wave intensity. When the player accelerates, rain lines lean and lengthen with velocity; the camera eases its field of view wider with speed. Ocean waves are displaced on the GPU and pushed by the current weather wind.

Planar reflection is now used by three small rain-only road puddles and by a 512px Atlantic scene-reflection capture sampled by the water shader. Bloom has a per-weather threshold and the cinema switch disables only the post-process grade; it does not remove world weather or physical material response. The atmospheric shafts are a screen-space approximation, not a full volumetric fog renderer. The current South Beach slice still has no modeled marina basin/harbor surface, so harbor reflection is outside this map coverage.

## Procedural photoreal surface pass — v0.13.0

This is a non-destructive rendering upgrade: county 2015 LOD2 building geometry, the 2018 footprint gap-fill, existing GLB buildings, the drivable vehicle, palms, street furniture and collision meshes remain in place. No existing model is replaced by a low-detail proxy.

A new src/photorealism.js module creates paired procedural Miami day / night equirectangular skyline environments. Their soft sky, distant Art Deco / high-rise silhouettes and selected night windows are used as a continuous reflection source for the existing physical glass, chrome, balcony metal and vehicle paint. The visible atmospheric Sky remains separate.

The existing LOD2 shell and roof materials now receive world-position-aware shader treatment: low-amplitude plaster grain, vertical runoff and salt staining, subtle lower-wall grime, weathered roof mottling, aggregate variation and wetness-linked roughness. The code modulates the existing CC0 albedo / normal / roughness maps rather than replacing them. Glass, champagne window frames, concrete brows / piers and dark balcony rails are separate physical materials with distinct metalness, clearcoat and reflection response.

Facade panes also receive deterministic, batched warm interior light geometry on a subset of windows at night; those panes switch off in daylight and remain part of the existing facade LOD chunks. Generic GLB fallback buildings and vehicle materials are cloned and enhanced rather than discarded; named glass, rubber, paint and metal sub-materials get appropriate physical response.

The shader weathering is deliberately subtle and is not a photograph: it is code-generated micro-variation and patina layered over the source geometry and CC0 material scans. The procedural skyline reflection is a local environment approximation, not captured Miami footage. This pass makes the existing LOD2 city materially richer, but it does not turn the county's 2015 geometry into true city-scale photographic facade scans or a finished AAA photogrammetry world.

## Surveyed road-edge integration — v0.10.0

The shared South Beach GIS window now also queries Miami-Dade County's county-wide EdgeOfPavement layer (MapServer layer 104), whose South Beach geometry is based on the county's 2013 orthophotography update. The newer 2022 Rickenbacker candidate is checked first but its published extent does not intersect this block; the build falls back to the county-wide layer. The WGS84 GeoJSON is validated and source metadata / attribution are retained. At runtime, a spatial grid matches direction-aligned pavement edges to county street centreline vertices; measured left and right widths drive a variable-width asphalt ribbon and side-specific sidewalk offsets when enough edge samples are available. Missing edge coverage continues to use the previous conservative width fallback rather than inventing a road boundary.

This remains a planimetric road-edge source, not a vertical curb survey. Sidewalk surface widths and curb heights are not provided by the linework.

## Build reliability — v0.9.1

The public Miami-Dade street centerline and OpenStreetMap Overpass fetchers now retry short-lived connection failures and transient HTTP responses with bounded exponential backoff. Permanent HTTP errors are not hidden; county street data must still pass the minimum centerline validation before a Pages artifact can be built. This prevents a brief remote-service interruption from immediately invalidating an otherwise verified GIS build.


## Non-destructive photoreal facade geometry — v0.14.0

The original county 2015 LOD2 shell triangles, roof surfaces, footprint-derived buildings, GLB fallbacks, collision meshes and existing scene assets are preserved. The new facade pass adds actual 3D depth to the existing architecture instead of replacing it: each generated window receives a recessed dark inner reveal, four return surfaces, a set-back physical glass pane, extruded metal frame members, a transom where the property signature calls for it, and a projecting stone sill. Reveal depth, glazing setback, frame projection and sill depth vary deterministically by building identity and facade type. The details remain batched into the existing 300m facade LOD chunks.

Rooftop HVAC units now include instanced dark intake panels, pressed ventilation louvers, fan housings and blade geometry rather than appearing as plain equipment boxes. These geometry additions are generated in code and do not claim to be photographed scans of those exact properties; the county building shells remain the original geographic source geometry.
