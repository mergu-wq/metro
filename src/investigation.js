export function normalizeEvidenceState(value, evidenceCount) {
  const count = Number.isInteger(evidenceCount) && evidenceCount > 0 ? evidenceCount : 0;
  return Array.from({ length: count }, (_, index) =>
    Array.isArray(value) ? Boolean(value[index]) : false
  );
}

export function nextEvidenceIndex(collected) {
  const index = collected.findIndex((isCollected) => !isCollected);
  return index === -1 ? collected.length : index;
}

export function recordEvidence(collected, index) {
  const next = normalizeEvidenceState(collected, collected.length);
  const expectedIndex = nextEvidenceIndex(next);
  if (!Number.isInteger(index) || index !== expectedIndex || index >= next.length) {
    return {
      accepted: false,
      collected: next,
      nextIndex: expectedIndex,
      complete: expectedIndex === next.length
    };
  }

  next[index] = true;
  const nextIndex = nextEvidenceIndex(next);
  return {
    accepted: true,
    collected: next,
    nextIndex,
    complete: nextIndex === next.length
  };
}

export function evidenceProgress(collected) {
  const total = collected.length;
  const found = collected.reduce((count, value) => count + (value ? 1 : 0), 0);
  return {
    found,
    total,
    ratio: total > 0 ? found / total : 1,
    complete: found === total
  };
}
