export function pass(name, actual, expected = actual, message) {
  return {
    name,
    ok: true,
    actual: String(actual),
    expected: String(expected),
    message: message ?? `${name} = ${actual}`,
  };
}

export function fail(name, actual, expected, message) {
  return {
    name,
    ok: false,
    actual: String(actual),
    expected: String(expected),
    message: message ?? `${name} = ${actual}, expected ${expected}`,
  };
}

export function textSnippet(text, max = 160) {
  const clean = String(text).replace(/\s+/g, ' ').trim();
  return clean.length > max ? clean.slice(0, max) + '…' : clean;
}
