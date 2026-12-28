export function parsePath(input) {
  let s = String(input).trim();
  if (s.startsWith('$')) s = s.slice(1);
  const tokens = [];
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (ch === '.') {
      i++;
      if (s[i] === '.') throw new Error(`unsupported path syntax in "${input}" (recursive descent ".." is not supported)`);
      if (i >= s.length) throw new Error(`invalid path "${input}": trailing "."`);
      const start = i;
      while (i < s.length && s[i] !== '.' && s[i] !== '[') i++;
      if (i === start) throw new Error(`invalid path "${input}": empty key`);
      tokens.push(s.slice(start, i));
    } else if (ch === '[') {
      const end = s.indexOf(']', i);
      if (end === -1) throw new Error(`invalid path "${input}": missing "]"`);
      const inner = s.slice(i + 1, end).trim();
      if (inner === '') throw new Error(`invalid path "${input}": empty brackets`);
      if (/^\d+$/.test(inner)) tokens.push(Number(inner));
      else if (
        (inner.startsWith('"') && inner.endsWith('"')) ||
        (inner.startsWith("'") && inner.endsWith("'"))
      ) {
        tokens.push(inner.slice(1, -1));
      } else tokens.push(inner);
      i = end + 1;
    } else {
      const start = i;
      while (i < s.length && s[i] !== '.' && s[i] !== '[') i++;
      tokens.push(s.slice(start, i));
    }
  }
  return tokens;
}

export function getPath(obj, path) {
  let tokens;
  try {
    tokens = parsePath(path);
  } catch (err) {
    return { found: false, error: err.message };
  }
  let cur = obj;
  for (const t of tokens) {
    if (cur === null || cur === undefined) return { found: false };
    if (typeof t === 'number') {
      if (!Array.isArray(cur) || t < 0 || t >= cur.length) return { found: false };
      cur = cur[t];
    } else {
      if (typeof cur !== 'object' || Array.isArray(cur)) return { found: false };
      if (!Object.prototype.hasOwnProperty.call(cur, t)) return { found: false };
      cur = cur[t];
    }
  }
  return { found: true, value: cur };
}
