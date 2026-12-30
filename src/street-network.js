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
