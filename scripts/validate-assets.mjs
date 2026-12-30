import fs from 'node:fs/promises';
import path from 'node:path';
const root = process.cwd();
const required = ['src/main.js','src/world.js','src/photorealism.js','src/physics.js','src/effects.js','src/graphics-profile.js','scripts/test-graphics-profile.mjs','scripts/lib/osm-street-fallback.mjs','scripts/test-osm-street-fallback.mjs','scripts/browser-smoke.mjs','src/investigation.js','src/street-network.js','src/architecture.js','scripts/fetch-miami-streets.mjs','scripts/fetch-miami-pavement-edges.mjs','scripts/validate-miami-pavement-edges.mjs','scripts/test-pavement-edges.mjs','scripts/audit-miami-pavement-edges.mjs','scripts/fetch-miami-cadastral.mjs','scripts/fetch-miami-osm.mjs','scripts/validate-miami-streets.mjs','scripts/validate-miami-urban.mjs','scripts/audit-miami-urban-matches.mjs','scripts/test-architecture.mjs','index.html','styles.css','asset_manifest.json','CREDITS_AND_LICENSES.md'];
const errors = [];
for (const file of required) { try { const stat = await fs.stat(path.join(root,file)); if (!stat.isFile() || stat.size === 0) errors.push(file+' is empty or not a file'); } catch { errors.push(file+' is missing'); } }
try { JSON.parse(await fs.readFile(path.join(root,'asset_manifest.json'),'utf8')); } catch (error) { errors.push('asset_manifest.json is invalid: '+error.message); }
try {
  const geoPath = path.join(root, 'assets/geo/south-beach-building-footprints.geojson');
  const geoStat = await fs.stat(geoPath);
  if (geoStat.isFile() && geoStat.size > 0) {
    const geo = JSON.parse(await fs.readFile(geoPath, 'utf8'));
    if (geo.type !== 'FeatureCollection' || !Array.isArray(geo.features) || geo.features.length === 0) {
      errors.push('South Beach GeoJSON has no valid building features');
    } else {
      const supportedGeometry = new Set(['Polygon', 'MultiPolygon']);
      const validFeature = geo.features.every((feature) => {
        if (!supportedGeometry.has(feature?.geometry?.type)) return false;
        const coordinates = feature.geometry.coordinates;
        return Array.isArray(coordinates) && coordinates.length > 0;
      });
      if (!validFeature) errors.push('South Beach GeoJSON contains unsupported or empty building geometry');
      const hasHeightData = geo.features.some((feature) => {
        const props = feature.properties || {};
        return Number(props.HEIGHT) > 0 ||
          Number(props.BLDG_HEIGHT) > 0 ||
          Number(props.FLOORS) > 0;
      });
      // The county 2018 gap-fill layer can return footprints with null HEIGHT values.
      // The height audit records this as inconclusive and the runtime deliberately uses
      // 8.5m rather than guessing feet/metres. Treat that explicit fallback as valid data.
      const hasSafeHeightFallback =
        geo.metadata?.heightUnit === 'inconclusive' &&
        String(geo.metadata?.heightUnitResolution || '').includes('8.5m fallback');
      if (!hasHeightData && !hasSafeHeightFallback) {
        errors.push('South Beach GeoJSON has no usable height/floor attributes and no audited 8.5m fallback');
      }
    }
  }
} catch (error) {
  if (error.code !== 'ENOENT') errors.push('South Beach GeoJSON is invalid: ' + error.message);
}
try {
  const lod2Path = path.join(root, 'assets/geo/south-beach-lod2-buildings.geojson');
  const lod2Stat = await fs.stat(lod2Path);
  if (lod2Stat.isFile() && lod2Stat.size > 0) {
    const lod2 = JSON.parse(await fs.readFile(lod2Path, 'utf8'));
    if (lod2.type !== 'FeatureCollection' || !Array.isArray(lod2.features)) {
      errors.push('South Beach LOD2 GeoJSON is not a valid FeatureCollection');
    } else if (!lod2.features.length) {
      errors.push('South Beach LOD2 GeoJSON contains no buildings');
    }
  }
} catch (error) {
  if (error.code !== 'ENOENT') errors.push('South Beach LOD2 GeoJSON is invalid: ' + error.message);
}

try {
  const streetPath = path.join(root, 'assets/geo/south-beach-streets.geojson');
  const streetStat = await fs.stat(streetPath);
  if (streetStat.isFile() && streetStat.size > 0) {
    const streets = JSON.parse(await fs.readFile(streetPath, 'utf8'));
    if (streets.type !== 'FeatureCollection' || !Array.isArray(streets.features)) {
      errors.push('Miami-Dade street data is not a valid FeatureCollection');
    } else if (streets.features.some((feature) =>
      !['LineString', 'MultiLineString'].includes(feature?.geometry?.type) ||
      !Array.isArray(feature.geometry.coordinates) || !feature.geometry.coordinates.length
    )) {
      errors.push('Miami-Dade street data contains invalid or unsupported centerline geometry');
    }
  }
} catch (error) {
  if (error.code !== 'ENOENT') errors.push('Miami-Dade street GeoJSON is invalid: ' + error.message);
}

if (errors.length) { for (const error of errors) console.error('[validation error] '+error); process.exitCode=1; }
else console.log('[validation] required source files and JSON manifest are valid');
