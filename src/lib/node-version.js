export const MIN_NODE_MAJOR = 22;

export function nodeMajor(version = process.versions.node) {
  return Number(String(version).split('.')[0]);
}

/**
 * Returns an error message when the running Node.js is too old, otherwise null.
 * Node 22+ is required because PDF.js (via unpdf) relies on global Iterator helpers.
 */
export function nodeVersionError(version = process.versions.node) {
  const major = nodeMajor(version);
  if (Number.isFinite(major) && major >= MIN_NODE_MAJOR) return null;
  return `provecheck requires Node.js ${MIN_NODE_MAJOR} or newer (you are running ${version}).`;
}
