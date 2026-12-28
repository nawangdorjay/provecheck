const UNITS = {
  b: 1,
  kb: 1024,
  kib: 1024,
  mb: 1024 ** 2,
  mib: 1024 ** 2,
  gb: 1024 ** 3,
  gib: 1024 ** 3,
};

export function parseSize(value) {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) return value;
  if (typeof value === 'string') {
    const m = value.trim().match(/^([0-9]+(?:\.[0-9]+)?)\s*(b|kb|kib|mb|mib|gb|gib)?$/i);
    if (m) return Number(m[1]) * UNITS[(m[2] || 'b').toLowerCase()];
  }
  throw new Error(`invalid size ${JSON.stringify(value)} (use bytes, or a string like "10kb", "512b", "2mb")`);
}

export function formatBytes(n) {
  if (!Number.isFinite(n)) return String(n);
  const abs = Math.abs(n);
  if (abs < 1024) return `${n} B`;
  const units = ['KB', 'MB', 'GB', 'TB'];
  let v = abs;
  let i = -1;
  do {
    v /= 1024;
    i++;
  } while (v >= 1024 && i < units.length - 1);
  const text = String(Number(v.toFixed(2)));
  return `${n < 0 ? '-' : ''}${text} ${units[i]}`;
}
