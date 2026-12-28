import fs from 'node:fs';
import path from 'node:path';
import YAML from 'yaml';
import { parseSize } from './lib/sizes.js';
import { isPlainObject } from './lib/values.js';
import { parsePath } from './lib/jsonpath.js';

export class SpecError extends Error {}

export const CHECK_TYPES = ['command', 'file', 'text', 'data', 'image', 'video', 'pdf'];
const CHECK_ID_RE = /^[A-Za-z0-9_.:-]+$/;
const DATA_OPS = [
  'equals',
  'not_equals',
  'gt',
  'gte',
  'lt',
  'lte',
  'contains',
  'not_contains',
  'matches',
  'exists',
  'type',
  'length',
  'in',
];
const DATA_TYPES = ['string', 'number', 'boolean', 'null', 'array', 'object'];

const SPEC_NAMES = ['checks.yaml', 'checks.yml', 'provecheck.yaml', 'provecheck.yml'];

export function findSpec(cwd = process.cwd()) {
  for (const name of SPEC_NAMES) {
    const p = path.join(cwd, name);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Small validation helpers
// ---------------------------------------------------------------------------

function editDistance(a, b) {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[m][n];
}

function suggest(name, allowed) {
  let best = null;
  let bestD = Infinity;
  for (const k of allowed) {
    const d = editDistance(name.toLowerCase(), k.toLowerCase());
    if (d < bestD) {
      bestD = d;
      best = k;
    }
  }
  return bestD <= Math.max(2, Math.floor(name.length / 2)) ? best : null;
}

function assertKnownKeys(obj, allowed, where) {
  for (const k of Object.keys(obj)) {
    if (!allowed.includes(k)) {
      const s = suggest(k, allowed);
      throw new Error(`unknown field "${k}"${s ? ` (did you mean "${s}"?)` : ''} in ${where}`);
    }
  }
}

function reqString(v, name) {
  if (typeof v !== 'string' || v.trim() === '') throw new Error(`${name} must be a non-empty string`);
  return v;
}

function optBool(v, name, dflt) {
  if (v === undefined) return dflt;
  if (typeof v !== 'boolean') throw new Error(`${name} must be true or false`);
  return v;
}

function sizeOrRange(v, name) {
  if (v === undefined) return undefined;
  if (typeof v === 'number' || typeof v === 'string') {
    if (typeof v === 'number' && (!Number.isFinite(v) || v < 0)) {
      throw new Error(`${name} must be a size like "10kb" or a non-negative number of bytes`);
    }
    let n;
    try {
      n = parseSize(v);
    } catch (err) {
      throw new Error(`${name}: ${err.message}`);
    }
    return { min: n, max: n };
  }
  if (isPlainObject(v)) {
    assertKnownKeys(v, ['min', 'max'], name);
    if (v.min === undefined && v.max === undefined) throw new Error(`${name} needs "min" and/or "max"`);
    const conv = (x, label) => {
      if (typeof x === 'number' && (!Number.isFinite(x) || x < 0)) {
        throw new Error(`${label} must be a size like "10kb" or a non-negative number of bytes`);
      }
      try {
        return parseSize(x);
      } catch (err) {
        throw new Error(`${label}: ${err.message}`);
      }
    };
    const min = v.min === undefined ? undefined : conv(v.min, `${name}.min`);
    const max = v.max === undefined ? undefined : conv(v.max, `${name}.max`);
    if (min !== undefined && max !== undefined && min > max) {
      throw new Error(`${name}: min is greater than max`);
    }
    return {
      ...(min !== undefined ? { min } : {}),
      ...(max !== undefined ? { max } : {}),
    };
  }
  throw new Error(`${name} must be a size like "10kb" or { min, max }`);
}

function numberOrRange(v, name, { integer = false } = {}) {
  const parse = (x, label) => {
    if (typeof x !== 'number' || !Number.isFinite(x)) throw new Error(`${label} must be a number`);
    if (integer && !Number.isInteger(x)) throw new Error(`${label} must be an integer`);
    if (x < 0) throw new Error(`${label} must be >= 0`);
    return x;
  };
  if (v === undefined) return undefined;
  if (typeof v === 'number') {
    const n = parse(v, name);
    return { min: n, max: n };
  }
  if (isPlainObject(v)) {
    assertKnownKeys(v, ['min', 'max'], name);
    if (v.min === undefined && v.max === undefined) throw new Error(`${name} needs "min" and/or "max"`);
    const min = v.min === undefined ? undefined : parse(v.min, `${name}.min`);
    const max = v.max === undefined ? undefined : parse(v.max, `${name}.max`);
    if (min !== undefined && max !== undefined && min > max) {
      throw new Error(`${name}: min (${min}) is greater than max (${max})`);
    }
    return {
      ...(min !== undefined ? { min } : {}),
      ...(max !== undefined ? { max } : {}),
    };
  }
  throw new Error(`${name} must be a number or { min, max }`);
}

function stringList(v, name) {
  if (v === undefined) return undefined;
  const arr = Array.isArray(v) ? v : [v];
  if (arr.length === 0) throw new Error(`${name} must not be empty`);
  for (const s of arr) {
    if (typeof s !== 'string' || s === '') throw new Error(`${name} must be a non-empty string or an array of them`);
  }
  return arr.slice();
}

function regexList(v, name) {
  if (v === undefined) return undefined;
  const arr = Array.isArray(v) ? v : [v];
  if (arr.length === 0) throw new Error(`${name} must not be empty`);
  for (const s of arr) {
    if (typeof s !== 'string') throw new Error(`${name} must be a regex string or an array of them`);
    try {
      new RegExp(s);
    } catch (err) {
      throw new Error(`${name}: invalid regex "${s}" (${err.message})`);
    }
  }
  return arr.slice();
}

function textRule(raw, name) {
  if (raw === undefined) return undefined;
  if (!isPlainObject(raw)) throw new Error(`${name} must be an object like { contains: "text" }`);
  assertKnownKeys(raw, ['contains', 'not_contains', 'matches', 'not_matches'], name);
  const out = {};
  if (raw.contains !== undefined) out.contains = stringList(raw.contains, `${name}.contains`);
  if (raw.not_contains !== undefined) out.not_contains = stringList(raw.not_contains, `${name}.not_contains`);
  if (raw.matches !== undefined) out.matches = regexList(raw.matches, `${name}.matches`);
  if (raw.not_matches !== undefined) out.not_matches = regexList(raw.not_matches, `${name}.not_matches`);
  if (Object.keys(out).length === 0) {
    throw new Error(`${name} needs at least one of contains, not_contains, matches, not_matches`);
  }
  return out;
}

function colorsBound(v, name) {
  if (!Number.isInteger(v) || v < 0) throw new Error(`${name} must be an integer >= 0`);
  return v;
}

function lumaRange(v, name) {
  if (!isPlainObject(v)) throw new Error(`${name} must be { min, max } with values between 0 and 1`);
  const r = numberOrRange(v, name);
  if (r.min !== undefined && r.min > 1) throw new Error(`${name}.min must be between 0 and 1`);
  if (r.max !== undefined && r.max > 1) throw new Error(`${name}.max must be between 0 and 1`);
  return r;
}

function guessDataFormat(file) {
  const ext = path.extname(file).toLowerCase();
  if (ext === '.json') return 'json';
  if (ext === '.yaml' || ext === '.yml') return 'yaml';
  return null;
}

// ---------------------------------------------------------------------------
// Per-type validators (input has id/type stripped, no unknown keys allowed)
// ---------------------------------------------------------------------------

function dataAssertion(a, i) {
  const where = `assert[${i}]`;
  if (!isPlainObject(a)) throw new Error(`${where} must be an object like { path: "$.rows", gte: 40 }`);
  assertKnownKeys(a, ['path', ...DATA_OPS], where);
  if (typeof a.path !== 'string' || a.path.trim() === '') {
    throw new Error(`${where}.path must be a non-empty string (e.g. "$.rows" or "rows")`);
  }
  try {
    parsePath(a.path);
  } catch (err) {
    throw new Error(`${where}.path: ${err.message}`);
  }
  const out = { path: a.path };
  let ops = 0;
  for (const [op, val] of Object.entries(a)) {
    if (op === 'path') continue;
    ops++;
    switch (op) {
      case 'gt':
      case 'gte':
      case 'lt':
      case 'lte':
        if (typeof val !== 'number' || !Number.isFinite(val)) throw new Error(`${where}.${op} must be a number`);
        out[op] = val;
        break;
      case 'matches':
        if (typeof val !== 'string') throw new Error(`${where}.matches must be a regex string`);
        try {
          new RegExp(val);
        } catch (err) {
          throw new Error(`${where}.matches: invalid regex (${err.message})`);
        }
        out.matches = val;
        break;
      case 'exists':
        if (typeof val !== 'boolean') throw new Error(`${where}.exists must be true or false`);
        out.exists = val;
        break;
      case 'type':
        if (!DATA_TYPES.includes(val)) throw new Error(`${where}.type must be one of ${DATA_TYPES.join(', ')}`);
        out.type = val;
        break;
      case 'length':
        out.length = numberOrRange(val, `${where}.length`, { integer: true });
        break;
      case 'in':
        if (!Array.isArray(val)) throw new Error(`${where}.in must be an array`);
        out.in = val;
        break;
      case 'contains':
      case 'not_contains':
      case 'equals':
      case 'not_equals':
        out[op] = val;
        break;
      default:
        break;
    }
  }
  if (ops === 0) throw new Error(`${where} needs at least one operator (equals, gte, contains, exists, ...)`);
  if (out.exists === false && ops > 1) throw new Error(`${where}: exists: false cannot be combined with other operators`);
  return out;
}

const validators = {
  command(raw) {
    assertKnownKeys(raw, ['run', 'argv', 'cwd', 'timeout', 'env', 'exit_code', 'stdout', 'stderr'], 'command check');
    const hasRun = typeof raw.run === 'string' && raw.run.trim() !== '';
    const hasArgv =
      Array.isArray(raw.argv) &&
      raw.argv.length > 0 &&
      raw.argv.every((x) => typeof x === 'string' && x.length > 0);
    if (raw.run !== undefined && !hasRun) throw new Error('run must be a non-empty string');
    if (raw.argv !== undefined && !hasArgv) throw new Error('argv must be a non-empty array of strings');
    if (hasRun === hasArgv) throw new Error('command check needs exactly one of "run" (shell string) or "argv" (array)');
    const out = hasRun ? { run: raw.run } : { argv: raw.argv.slice() };
    if (raw.cwd !== undefined) out.cwd = reqString(raw.cwd, 'cwd');
    if (raw.timeout !== undefined) {
      if (typeof raw.timeout !== 'number' || !(raw.timeout > 0)) throw new Error('timeout must be a positive number of seconds');
      out.timeout = raw.timeout;
    }
    if (raw.env !== undefined) {
      if (!isPlainObject(raw.env)) throw new Error('env must be an object of NAME: value');
      out.env = Object.fromEntries(Object.entries(raw.env).map(([k, v]) => [k, String(v)]));
    }
    if (raw.exit_code !== undefined) {
      if (!Number.isInteger(raw.exit_code)) throw new Error('exit_code must be an integer');
      out.exit_code = raw.exit_code;
    }
    if (raw.stdout !== undefined) out.stdout = textRule(raw.stdout, 'stdout');
    if (raw.stderr !== undefined) out.stderr = textRule(raw.stderr, 'stderr');
    return out;
  },

  file(raw) {
    assertKnownKeys(raw, ['path', 'exists', 'size', 'sha256'], 'file check');
    const out = { path: reqString(raw.path, 'path') };
    out.exists = optBool(raw.exists, 'exists', true);
    if (raw.size !== undefined) {
      if (!out.exists) throw new Error('size cannot be used with exists: false');
      out.size = sizeOrRange(raw.size, 'size');
    }
    if (raw.sha256 !== undefined) {
      if (!out.exists) throw new Error('sha256 cannot be used with exists: false');
      if (typeof raw.sha256 !== 'string' || !/^[a-fA-F0-9]{64}$/.test(raw.sha256)) {
        throw new Error('sha256 must be a 64-character hex string (quote it in YAML, e.g. "a1b2...")');
      }
      out.sha256 = raw.sha256.toLowerCase();
    }
    return out;
  },

  text(raw) {
    assertKnownKeys(raw, ['path', 'contains', 'not_contains', 'matches', 'not_matches', 'lines', 'bytes'], 'text check');
    const out = { path: reqString(raw.path, 'path') };
    if (raw.contains !== undefined) out.contains = stringList(raw.contains, 'contains');
    if (raw.not_contains !== undefined) out.not_contains = stringList(raw.not_contains, 'not_contains');
    if (raw.matches !== undefined) out.matches = regexList(raw.matches, 'matches');
    if (raw.not_matches !== undefined) out.not_matches = regexList(raw.not_matches, 'not_matches');
    if (raw.lines !== undefined) out.lines = numberOrRange(raw.lines, 'lines', { integer: true });
    if (raw.bytes !== undefined) out.bytes = sizeOrRange(raw.bytes, 'bytes');
    if (!out.contains && !out.not_contains && !out.matches && !out.not_matches && !out.lines && !out.bytes) {
      throw new Error('text check needs at least one assertion (lines, bytes, contains, not_contains, matches, not_matches)');
    }
    return out;
  },

  data(raw) {
    assertKnownKeys(raw, ['path', 'format', 'assert'], 'data check');
    const out = { path: reqString(raw.path, 'path') };
    if (raw.format !== undefined) {
      const f = String(raw.format).toLowerCase();
      if (!['json', 'yaml', 'yml', 'auto'].includes(f)) throw new Error('format must be json, yaml or auto');
      out.format = f === 'yml' ? 'yaml' : f;
    } else {
      out.format = 'auto';
    }
    if (out.format === 'auto') {
      const g = guessDataFormat(out.path);
      if (!g) throw new Error(`cannot infer format from "${out.path}" — set format: json or format: yaml`);
      out.format = g;
    }
    if (!Array.isArray(raw.assert) || raw.assert.length === 0) {
      throw new Error('data check needs a non-empty "assert" list (e.g. [{ path: "$.rows", gte: 40 }])');
    }
    out.assert = raw.assert.map(dataAssertion);
    return out;
  },

  image(raw) {
    assertKnownKeys(raw, ['path', 'width', 'height', 'min_colors', 'max_colors', 'luma', 'regions', 'diff'], 'image check');
    const out = { path: reqString(raw.path, 'path') };
    if (raw.width !== undefined) out.width = numberOrRange(raw.width, 'width', { integer: true });
    if (raw.height !== undefined) out.height = numberOrRange(raw.height, 'height', { integer: true });
    if (raw.min_colors !== undefined) out.min_colors = colorsBound(raw.min_colors, 'min_colors');
    if (raw.max_colors !== undefined) out.max_colors = colorsBound(raw.max_colors, 'max_colors');
    if (out.min_colors !== undefined && out.max_colors !== undefined && out.min_colors > out.max_colors) {
      throw new Error('min_colors is greater than max_colors');
    }
    if (raw.luma !== undefined) out.luma = lumaRange(raw.luma, 'luma');
    if (raw.regions !== undefined) {
      if (!Array.isArray(raw.regions) || raw.regions.length === 0) throw new Error('regions must be a non-empty list');
      const names = new Set();
      out.regions = raw.regions.map((r, i) => {
        const where = `regions[${i}]`;
        if (!isPlainObject(r)) throw new Error(`${where} must be an object like { name: "plot", box: [0.1, 0.1, 0.8, 0.7], min_colors: 12 }`);
        assertKnownKeys(r, ['name', 'box', 'min_colors', 'max_colors', 'luma'], where);
        if (!Array.isArray(r.box) || r.box.length !== 4 || !r.box.every((n) => typeof n === 'number' && Number.isFinite(n))) {
          throw new Error(`${where}.box must be [x, y, width, height] as fractions between 0 and 1`);
        }
        const [x, y, w, h] = r.box;
        const eps = 1e-9;
        if (x < 0 || y < 0 || w <= 0 || h <= 0 || x + w > 1 + eps || y + h > 1 + eps) {
          throw new Error(`${where}.box must satisfy x, y >= 0, w, h > 0, x+w <= 1 and y+h <= 1 (fractions of the image)`);
        }
        const name = r.name === undefined ? `region-${i + 1}` : reqString(r.name, `${where}.name`);
        if (names.has(name)) throw new Error(`${where}.name "${name}" is duplicated`);
        names.add(name);
        const o = { name, box: [x, y, w, h] };
        if (r.min_colors !== undefined) o.min_colors = colorsBound(r.min_colors, `${where}.min_colors`);
        if (r.max_colors !== undefined) o.max_colors = colorsBound(r.max_colors, `${where}.max_colors`);
        if (o.min_colors !== undefined && o.max_colors !== undefined && o.min_colors > o.max_colors) {
          throw new Error(`${where}: min_colors is greater than max_colors`);
        }
        if (r.luma !== undefined) o.luma = lumaRange(r.luma, `${where}.luma`);
        if (o.min_colors === undefined && o.max_colors === undefined && o.luma === undefined) {
          throw new Error(`${where} needs at least one of min_colors, max_colors, luma`);
        }
        return o;
      });
    }
    if (raw.diff !== undefined) {
      if (!isPlainObject(raw.diff)) throw new Error('diff must be an object like { baseline: "baselines/x.png", max_diff: 0.02 }');
      assertKnownKeys(raw.diff, ['baseline', 'max_diff', 'tolerance'], 'diff');
      const d = {};
      if (raw.diff.baseline !== undefined) d.baseline = reqString(raw.diff.baseline, 'diff.baseline');
      if (raw.diff.max_diff !== undefined) {
        if (typeof raw.diff.max_diff !== 'number' || !(raw.diff.max_diff >= 0 && raw.diff.max_diff <= 1)) {
          throw new Error('diff.max_diff must be a fraction between 0 and 1 (e.g. 0.02 = up to 2% of pixels may change)');
        }
        d.max_diff = raw.diff.max_diff;
      }
      if (raw.diff.tolerance !== undefined) {
        if (!Number.isInteger(raw.diff.tolerance) || raw.diff.tolerance < 0 || raw.diff.tolerance > 255) {
          throw new Error('diff.tolerance must be an integer from 0 to 255');
        }
        d.tolerance = raw.diff.tolerance;
      }
      out.diff = d;
    }
    const has = ['width', 'height', 'min_colors', 'max_colors', 'luma', 'regions', 'diff'].some((k) => out[k] !== undefined);
    if (!has) throw new Error('image check needs at least one assertion (width, height, min_colors, max_colors, luma, regions, diff)');
    return out;
  },

  video(raw) {
    assertKnownKeys(raw, ['path', 'duration', 'frames', 'motion'], 'video check');
    const out = { path: reqString(raw.path, 'path') };
    if (raw.duration !== undefined) out.duration = numberOrRange(raw.duration, 'duration');
    if (raw.frames !== undefined) {
      if (!Array.isArray(raw.frames) || raw.frames.length === 0) throw new Error('frames must be a non-empty list of { at, ... }');
      out.frames = raw.frames.map((f, i) => {
        const where = `frames[${i}]`;
        if (!isPlainObject(f)) throw new Error(`${where} must be an object like { at: 1.0, min_colors: 16 }`);
        assertKnownKeys(f, ['at', 'min_colors', 'max_colors', 'luma'], where);
        if (typeof f.at !== 'number' || !(f.at >= 0)) throw new Error(`${where}.at must be a time in seconds (>= 0)`);
        const o = { at: f.at };
        if (f.min_colors !== undefined) o.min_colors = colorsBound(f.min_colors, `${where}.min_colors`);
        if (f.max_colors !== undefined) o.max_colors = colorsBound(f.max_colors, `${where}.max_colors`);
        if (o.min_colors !== undefined && o.max_colors !== undefined && o.min_colors > o.max_colors) {
          throw new Error(`${where}: min_colors is greater than max_colors`);
        }
        if (f.luma !== undefined) o.luma = lumaRange(f.luma, `${where}.luma`);
        if (o.min_colors === undefined && o.max_colors === undefined && o.luma === undefined) {
          throw new Error(`${where} needs at least one of min_colors, max_colors, luma`);
        }
        return o;
      });
    }
    if (raw.motion !== undefined) {
      if (!isPlainObject(raw.motion)) throw new Error('motion must be an object like { from: 0.5, to: 3.0, min_diff: 0.01 }');
      assertKnownKeys(raw.motion, ['from', 'to', 'min_diff', 'tolerance'], 'motion');
      const { from, to, min_diff, tolerance } = raw.motion;
      if (typeof from !== 'number' || !(from >= 0)) throw new Error('motion.from must be a time in seconds (>= 0)');
      if (typeof to !== 'number' || !(to > from)) throw new Error('motion.to must be a time in seconds greater than motion.from');
      if (typeof min_diff !== 'number' || !(min_diff >= 0 && min_diff <= 1)) {
        throw new Error('motion.min_diff must be a fraction between 0 and 1 (e.g. 0.01 = at least 1% of pixels must change)');
      }
      const m = { from, to, min_diff };
      if (tolerance !== undefined) {
        if (!Number.isInteger(tolerance) || tolerance < 0 || tolerance > 255) {
          throw new Error('motion.tolerance must be an integer from 0 to 255');
        }
        m.tolerance = tolerance;
      }
      out.motion = m;
    }
    if (!out.duration && !out.frames && !out.motion) {
      throw new Error('video check needs at least one assertion (duration, frames, motion)');
    }
    return out;
  },

  pdf(raw) {
    assertKnownKeys(raw, ['path', 'pages', 'contains', 'not_contains', 'page_text'], 'pdf check');
    const out = { path: reqString(raw.path, 'path') };
    if (raw.pages !== undefined) out.pages = numberOrRange(raw.pages, 'pages', { integer: true });
    if (raw.contains !== undefined) out.contains = stringList(raw.contains, 'contains');
    if (raw.not_contains !== undefined) out.not_contains = stringList(raw.not_contains, 'not_contains');
    if (raw.page_text !== undefined) {
      if (!isPlainObject(raw.page_text)) throw new Error('page_text must map page numbers to text, e.g. { 1: "Introduction" }');
      out.page_text = {};
      for (const [k, v] of Object.entries(raw.page_text)) {
        const n = Number(k);
        if (!Number.isInteger(n) || n < 1) throw new Error(`page_text key "${k}" must be a page number (1-based)`);
        const arr = Array.isArray(v) ? v : [v];
        if (arr.length === 0) throw new Error(`page_text[${k}] must not be empty`);
        for (const s of arr) {
          if (typeof s !== 'string' || s === '') throw new Error(`page_text[${k}] must be a non-empty string or array of them`);
        }
        out.page_text[n] = arr.slice();
      }
      if (Object.keys(out.page_text).length === 0) throw new Error('page_text must not be empty');
    }
    if (!out.pages && !out.contains && !out.not_contains && !out.page_text) {
      throw new Error('pdf check needs at least one assertion (pages, contains, not_contains, page_text)');
    }
    return out;
  },
};

// ---------------------------------------------------------------------------
// Spec loading
// ---------------------------------------------------------------------------

export function loadSpec(specFile) {
  const file = path.resolve(specFile);
  let text;
  try {
    text = fs.readFileSync(file, 'utf8');
  } catch (err) {
    throw new SpecError(`cannot read spec ${specFile}: ${err.message}`);
  }
  let raw;
  try {
    raw = YAML.parse(text);
  } catch (err) {
    throw new SpecError(`cannot parse ${specFile}: ${err.message}`);
  }
  if (!isPlainObject(raw)) {
    throw new SpecError(`${specFile}: spec must be a YAML mapping with a "checks" list`);
  }
  const errors = [];
  for (const k of Object.keys(raw)) {
    if (!['version', 'cwd', 'checks'].includes(k)) {
      const s = suggest(k, ['version', 'cwd', 'checks']);
      errors.push(`top level: unknown field "${k}"${s ? ` (did you mean "${s}"?)` : ''}`);
    }
  }
  if (raw.version !== undefined && raw.version !== 1) {
    errors.push(`top level: unsupported version ${JSON.stringify(raw.version)} (only version: 1 is supported)`);
  }
  if (!Array.isArray(raw.checks) || raw.checks.length === 0) {
    errors.push('top level: "checks" must be a non-empty list');
  }
  if (errors.length) throw new SpecError(errors.join('\n'));

  const specDir = path.dirname(file);
  let baseDir = specDir;
  if (raw.cwd !== undefined) {
    if (typeof raw.cwd !== 'string') throw new SpecError('top level: "cwd" must be a string');
    baseDir = path.resolve(specDir, raw.cwd);
  }

  const checks = [];
  const ids = new Set();
  raw.checks.forEach((r, i) => {
    const label = isPlainObject(r) && typeof r.id === 'string' ? `checks[${i}] (${r.id})` : `checks[${i}]`;
    try {
      if (!isPlainObject(r)) throw new Error('must be a mapping with a "type"');
      const type = r.type;
      if (typeof type !== 'string' || !CHECK_TYPES.includes(type)) {
        throw new Error(`type must be one of ${CHECK_TYPES.join(', ')}${typeof type === 'string' ? ` (got "${type}")` : ''}`);
      }
      let id;
      if (r.id === undefined) id = `check-${i + 1}`;
      else {
        if (typeof r.id !== 'string' || !CHECK_ID_RE.test(r.id)) {
          throw new Error('id must be a string of letters, digits, and _ . : - (no spaces)');
        }
        id = r.id;
      }
      if (ids.has(id)) throw new Error(`duplicate check id "${id}"`);
      const { id: _id, type: _type, ...rest } = r;
      const norm = { id, type, ...validators[type](rest) };
      if (norm.diff && !norm.diff.baseline) {
        norm.diff.baseline = path.posix.join('baselines', `${id}.png`);
      }
      ids.add(id);
      checks.push(norm);
    } catch (err) {
      errors.push(`${label}: ${err.message}`);
    }
  });
  if (errors.length) throw new SpecError(errors.join('\n'));

  return { file, baseDir, checks };
}
