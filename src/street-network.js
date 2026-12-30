function normalize(x, z) {
  const length = Math.hypot(x, z);
  if (length < 1e-8) return { x: 0, z: 0 };
  return { x: x / length, z: z / length };
}

function segmentNormal(a, b) {
  const tangent = normalize(b.x - a.x, b.z - a.z);
  return { x: -tangent.z, z: tangent.x };
}

export function cleanStreetPath(points) {
  if (!Array.isArray(points)) return [];
  const clean = [];
  for (const point of points) {
    const x = Number(point?.x);
    const z = Number(point?.z);
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    const next = { x, z };
    const previous = clean[clean.length - 1];
    if (!previous || Math.hypot(next.x - previous.x, next.z - previous.z) > 0.15) clean.push(next);
  }
  return clean.length >= 2 ? clean : [];
}

export function offsetStreetPath(sourcePoints, distance) {
  const points = cleanStreetPath(sourcePoints);
  if (points.length < 2 || !Number.isFinite(distance) || distance === 0) return points;
  return points.map((point, index) => {
    const previous = points[Math.max(0, index - 1)];
    const next = points[Math.min(points.length - 1, index + 1)];
    const previousNormal = segmentNormal(previous, point);
    const nextNormal = segmentNormal(point, next);
    const isStart = index === 0;
    const isEnd = index === points.length - 1;
    const referenceNormal = isStart ? nextNormal : isEnd ? previousNormal : nextNormal;
    let mx = isStart ? nextNormal.x : isEnd ? previousNormal.x : previousNormal.x + nextNormal.x;
    let mz = isStart ? nextNormal.z : isEnd ? previousNormal.z : previousNormal.z + nextNormal.z;
    const miterLength = Math.hypot(mx, mz);
    if (miterLength < 1e-6) {
      mx = referenceNormal.x;
      mz = referenceNormal.z;
    } else {
      mx /= miterLength;
      mz /= miterLength;
    }
    const denominator = Math.max(0.42, Math.abs(mx * referenceNormal.x + mz * referenceNormal.z));
    const offset = Math.min(Math.abs(distance) / denominator, Math.abs(distance) * 2.1) * Math.sign(distance);
    return { x: point.x + mx * offset, z: point.z + mz * offset };
  });
}

export function buildStreetRibbon(sourcePoints, halfWidth, y = 0) {
  const points = cleanStreetPath(sourcePoints);
  if (points.length < 2 || !Number.isFinite(halfWidth) || halfWidth <= 0) {
    return { positions: [], uvs: [], indices: [], length: 0 };
  }

  const positions = [];
  const uvs = [];
  const indices = [];
  let totalLength = 0;
  const distances = [0];
  for (let index = 1; index < points.length; index++) {
    totalLength += Math.hypot(
      points[index].x - points[index - 1].x,
      points[index].z - points[index - 1].z
    );
    distances.push(totalLength);
  }

  for (let index = 0; index < points.length; index++) {
    const point = points[index];
    const previous = points[Math.max(0, index - 1)];
    const next = points[Math.min(points.length - 1, index + 1)];
    const previousNormal = segmentNormal(previous, point);
    const nextNormal = segmentNormal(point, next);
    const isStart = index === 0;
    const isEnd = index === points.length - 1;
    const referenceNormal = isStart ? nextNormal : isEnd ? previousNormal : nextNormal;
    let mx = isStart ? nextNormal.x : isEnd ? previousNormal.x : previousNormal.x + nextNormal.x;
    let mz = isStart ? nextNormal.z : isEnd ? previousNormal.z : previousNormal.z + nextNormal.z;
    const miterLength = Math.hypot(mx, mz);
    if (miterLength < 1e-6) {
      mx = referenceNormal.x;
      mz = referenceNormal.z;
    } else {
      mx /= miterLength;
      mz /= miterLength;
    }
    const denominator = Math.max(0.42, Math.abs(mx * referenceNormal.x + mz * referenceNormal.z));
    const miter = Math.min(halfWidth / denominator, halfWidth * 2.1);
    const leftX = point.x + mx * miter;
    const leftZ = point.z + mz * miter;
    const rightX = point.x - mx * miter;
    const rightZ = point.z - mz * miter;
    positions.push(leftX, y, leftZ, rightX, y, rightZ);
    uvs.push(distances[index] / 8, 0, distances[index] / 8, 1);

    if (index > 0) {
      const current = index * 2;
      const prior = current - 2;
      indices.push(prior, current, prior + 1, prior + 1, current, current + 1);
    }
  }

  return { positions, uvs, indices, length: totalLength };
}


function tangentAt(points, index) {
  const previous = points[Math.max(0, index - 1)];
  const next = points[Math.min(points.length - 1, index + 1)];
  const dx = next.x - previous.x;
  const dz = next.z - previous.z;
  const length = Math.hypot(dx, dz);
  return length > 1e-8 ? { x: dx / length, z: dz / length } : { x: 1, z: 0 };
}

function gridKey(x, z) {
  return x + "," + z;
}

/**
 * Spatial index of surveyed edge-of-pavement line segments. Coordinates must
 * already be projected into the same local metre frame as the street paths.
 */
export function createPavementEdgeIndex(edgePaths, options = {}) {
  const cellSize = Math.max(8, Number(options.cellSize) || 32);
  const searchRadius = Math.max(8, Number(options.searchRadius) || 24);
  const cells = new Map();
  let segmentCount = 0;

  for (const sourcePath of edgePaths || []) {
    const points = cleanStreetPath(sourcePath);
    for (let index = 1; index < points.length; index++) {
      const a = points[index - 1];
      const b = points[index];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const length = Math.hypot(dx, dz);
      if (length < 0.35) continue;
      const segment = {
        id: segmentCount++,
        ax: a.x, az: a.z,
        dx, dz,
        lengthSq: length * length,
        tx: dx / length,
        tz: dz / length
      };
      const minCellX = Math.floor((Math.min(a.x, b.x) - searchRadius) / cellSize);
      const maxCellX = Math.floor((Math.max(a.x, b.x) + searchRadius) / cellSize);
      const minCellZ = Math.floor((Math.min(a.z, b.z) - searchRadius) / cellSize);
      const maxCellZ = Math.floor((Math.max(a.z, b.z) + searchRadius) / cellSize);
      for (let cellX = minCellX; cellX <= maxCellX; cellX++) {
        for (let cellZ = minCellZ; cellZ <= maxCellZ; cellZ++) {
          const key = gridKey(cellX, cellZ);
          let bucket = cells.get(key);
          if (!bucket) cells.set(key, bucket = []);
          bucket.push(segment);
        }
      }
    }
  }

  return { cells, cellSize, searchRadius, segmentCount };
}

function interpolateMissingWidths(values, found, fallback) {
  const result = values.slice();
  for (let index = 0; index < result.length; index++) {
    if (found[index]) continue;
    let before = -1, after = -1;
    for (let cursor = index - 1; cursor >= 0; cursor--) {
      if (found[cursor]) { before = cursor; break; }
    }
    for (let cursor = index + 1; cursor < result.length; cursor++) {
      if (found[cursor]) { after = cursor; break; }
    }
    if (before >= 0 && after >= 0) {
      const t = (index - before) / (after - before);
      result[index] = values[before] * (1 - t) + values[after] * t;
    } else if (before >= 0) {
      result[index] = values[before];
    } else if (after >= 0) {
      result[index] = values[after];
    } else {
      result[index] = fallback;
    }
  }
  return result.map((value) => Math.max(2.2, Math.min(22, Number(value) || fallback)));
}

/**
 * Samples the nearest direction-aligned pavement edge on either side of a
 * county street centreline. Unmatched vertices are interpolated from nearby
 * matches or use the caller's conservative, name-based fallback width.
 */
export function samplePavementEdgeWidths(sourcePoints, edgeIndex, fallbackHalfWidth = 5.0) {
  const points = cleanStreetPath(sourcePoints);
  const fallback = Math.max(2.2, Math.min(22, Number(fallbackHalfWidth) || 5));
  if (points.length < 2 || !edgeIndex?.cells?.size) {
    return {
      widths: points.map(() => ({ left: fallback, right: fallback, matchedLeft: false, matchedRight: false })),
      matchedPoints: 0,
      bilateralSamples: 0,
      matchRatio: 0
    };
  }

  const { cells, cellSize, searchRadius } = edgeIndex;
  const searchCells = Math.ceil(searchRadius / cellSize) + 1;
  const raw = [];
  let matchedPoints = 0;
  let bilateralSamples = 0;

  for (let index = 0; index < points.length; index++) {
    const point = points[index];
    const tangent = tangentAt(points, index);
    let bestLeft = null, bestRight = null;
    let bestLeftScore = Infinity, bestRightScore = Infinity;
    const centerCellX = Math.floor(point.x / cellSize);
    const centerCellZ = Math.floor(point.z / cellSize);
    const seen = new Set();

    for (let cellX = centerCellX - searchCells; cellX <= centerCellX + searchCells; cellX++) {
      for (let cellZ = centerCellZ - searchCells; cellZ <= centerCellZ + searchCells; cellZ++) {
        const bucket = cells.get(gridKey(cellX, cellZ));
        if (!bucket) continue;
        for (const segment of bucket) {
          if (seen.has(segment.id)) continue;
          seen.add(segment.id);
          const relativeX = point.x - segment.ax;
          const relativeZ = point.z - segment.az;
          const along = Math.max(0, Math.min(1,
            (relativeX * segment.dx + relativeZ * segment.dz) / segment.lengthSq));
          const nearestX = segment.ax + segment.dx * along;
          const nearestZ = segment.az + segment.dz * along;
          const deltaX = nearestX - point.x;
          const deltaZ = nearestZ - point.z;
          const distance = Math.hypot(deltaX, deltaZ);
          if (distance < 2.2 || distance > searchRadius) continue;
          const alignment = Math.abs(tangent.x * segment.tx + tangent.z * segment.tz);
          if (alignment < 0.62) continue;
          const signedDistance = tangent.x * deltaZ - tangent.z * deltaX;
          const sideScore = distance + (1 - alignment) * 5;
          if (signedDistance > 0 && sideScore < bestLeftScore) {
            bestLeftScore = sideScore;
            bestLeft = distance;
          } else if (signedDistance < 0 && sideScore < bestRightScore) {
            bestRightScore = sideScore;
            bestRight = distance;
          }
        }
      }
    }

    const hasLeft = bestLeft !== null;
    const hasRight = bestRight !== null;
    if (hasLeft || hasRight) matchedPoints++;
    if (hasLeft && hasRight) bilateralSamples++;
    raw.push({ left: bestLeft, right: bestRight, matchedLeft: hasLeft, matchedRight: hasRight });
  }

  const leftValues = raw.map((value) => value.left ?? (value.right ?? fallback));
  const rightValues = raw.map((value) => value.right ?? (value.left ?? fallback));
  const leftFound = raw.map((value) => value.matchedLeft || value.matchedRight);
  const rightFound = raw.map((value) => value.matchedRight || value.matchedLeft);
  const left = interpolateMissingWidths(leftValues, leftFound, fallback);
  const right = interpolateMissingWidths(rightValues, rightFound, fallback);
  const widths = raw.map((value, index) => ({
    left: left[index],
    right: right[index],
    matchedLeft: value.matchedLeft,
    matchedRight: value.matchedRight
  }));

  return {
    widths,
    matchedPoints,
    bilateralSamples,
    matchRatio: matchedPoints / points.length
  };
}

/** Offset each side of a street by its sampled pavement width plus a sidewalk gap. */
export function offsetStreetPathByWidths(sourcePoints, widths, extra = 0, side = "left", fallbackHalfWidth = 5) {
  const points = cleanStreetPath(sourcePoints);
  if (points.length < 2) return [];
  const leftSide = side !== "right";
  const sign = leftSide ? 1 : -1;
  return points.map((point, index) => {
    const previous = points[Math.max(0, index - 1)];
    const next = points[Math.min(points.length - 1, index + 1)];
    const previousNormal = segmentNormal(previous, point);
    const nextNormal = segmentNormal(point, next);
    const isStart = index === 0;
    const isEnd = index === points.length - 1;
    const referenceNormal = isStart ? nextNormal : isEnd ? previousNormal : nextNormal;
    let mx = isStart ? nextNormal.x : isEnd ? previousNormal.x : previousNormal.x + nextNormal.x;
    let mz = isStart ? nextNormal.z : isEnd ? previousNormal.z : previousNormal.z + nextNormal.z;
    const miterLength = Math.hypot(mx, mz);
    if (miterLength < 1e-6) {
      mx = referenceNormal.x;
      mz = referenceNormal.z;
    } else {
      mx /= miterLength;
      mz /= miterLength;
    }
    const denominator = Math.max(0.42, Math.abs(mx * referenceNormal.x + mz * referenceNormal.z));
    const sample = widths?.[index];
    const edgeWidth = leftSide ? sample?.left : sample?.right;
    const distance = Math.max(2.2, Number(edgeWidth) || fallbackHalfWidth) + Math.max(0, extra);
    const offset = Math.min(distance / denominator, distance * 2.1) * sign;
    return { x: point.x + mx * offset, z: point.z + mz * offset };
  });
}

/** Build a variable-width asphalt ribbon from the measured left and right edges. */
export function buildPavementRibbon(sourcePoints, widths, y = 0) {
  const points = cleanStreetPath(sourcePoints);
  if (points.length < 2 || !Array.isArray(widths) || widths.length !== points.length) {
    return { positions: [], uvs: [], indices: [], length: 0 };
  }
  const positions = [], uvs = [], indices = [];
  const distances = [0];
  let totalLength = 0;
  for (let index = 1; index < points.length; index++) {
    totalLength += Math.hypot(points[index].x - points[index - 1].x, points[index].z - points[index - 1].z);
    distances.push(totalLength);
  }
  for (let index = 0; index < points.length; index++) {
    const point = points[index];
    const previous = points[Math.max(0, index - 1)];
    const next = points[Math.min(points.length - 1, index + 1)];
    const previousNormal = segmentNormal(previous, point);
    const nextNormal = segmentNormal(point, next);
    const isStart = index === 0, isEnd = index === points.length - 1;
    const referenceNormal = isStart ? nextNormal : isEnd ? previousNormal : nextNormal;
    let mx = isStart ? nextNormal.x : isEnd ? previousNormal.x : previousNormal.x + nextNormal.x;
    let mz = isStart ? nextNormal.z : isEnd ? previousNormal.z : previousNormal.z + nextNormal.z;
    const miterLength = Math.hypot(mx, mz);
    if (miterLength < 1e-6) { mx = referenceNormal.x; mz = referenceNormal.z; }
    else { mx /= miterLength; mz /= miterLength; }
    const denominator = Math.max(0.42, Math.abs(mx * referenceNormal.x + mz * referenceNormal.z));
    const sample = widths[index];
    const leftWidth = Math.max(2.2, Math.min(22, Number(sample?.left) || 5));
    const rightWidth = Math.max(2.2, Math.min(22, Number(sample?.right) || 5));
    const leftOffset = Math.min(leftWidth / denominator, leftWidth * 2.1);
    const rightOffset = Math.min(rightWidth / denominator, rightWidth * 2.1);
    positions.push(
      point.x + mx * leftOffset, y, point.z + mz * leftOffset,
      point.x - mx * rightOffset, y, point.z - mz * rightOffset
    );
    uvs.push(distances[index] / 8, 0, distances[index] / 8, 1);
    if (index > 0) {
      const current = index * 2, prior = current - 2;
      indices.push(prior, current, prior + 1, prior + 1, current, current + 1);
    }
  }
  return { positions, uvs, indices, length: totalLength };
}
