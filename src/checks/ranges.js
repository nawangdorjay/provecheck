export function rangeExpected(range, fmt = (x) => String(x)) {
  const { min, max } = range;
  if (min !== undefined && max !== undefined) {
    return min === max ? fmt(min) : `${fmt(min)}..${fmt(max)}`;
  }
  if (min !== undefined) return `>= ${fmt(min)}`;
  return `<= ${fmt(max)}`;
}

export function rangeCheck(actual, range, fmt = (x) => String(x)) {
  const okMin = range.min === undefined || actual >= range.min;
  const okMax = range.max === undefined || actual <= range.max;
  return { ok: okMin && okMax, expected: rangeExpected(range, fmt) };
}
