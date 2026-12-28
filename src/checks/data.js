import fsp from 'node:fs/promises';
import path from 'node:path';
import YAML from 'yaml';
import { pass, fail } from './results.js';
import { getPath } from '../lib/jsonpath.js';
import { deepEqual, formatValue, isPlainObject } from '../lib/values.js';
import { rangeCheck, rangeExpected } from './ranges.js';

export function inspectType(v) {
  if (v === null) return 'null';
  if (Array.isArray(v)) return 'array';
  return typeof v;
}

function describeExpected(op, expected) {
  switch (op) {
    case 'equals':
      return `equals ${formatValue(expected)}`;
    case 'not_equals':
      return `not ${formatValue(expected)}`;
    case 'gt':
      return `> ${expected}`;
    case 'gte':
      return `>= ${expected}`;
    case 'lt':
      return `< ${expected}`;
    case 'lte':
      return `<= ${expected}`;
    case 'contains':
      return `contains ${formatValue(expected)}`;
    case 'not_contains':
      return `not_contains ${formatValue(expected)}`;
    case 'matches':
      return `matches /${expected}/`;
    case 'type':
      return `type ${expected}`;
    case 'length':
      return `length ${rangeExpected(expected)}`;
    case 'in':
      return `in ${formatValue(expected)}`;
    case 'exists':
      return expected ? 'present' : 'absent';
    default:
      return op;
  }
}

function evalOperator(op, value, found, expected, label, file) {
  if (op === 'exists') {
    if (expected) {
      return found
        ? pass(label, 'present')
        : fail(label, 'not found', 'present', `${label} not found in ${file}`);
    }
    return found
      ? fail(label, 'present', 'absent', `${label} exists in ${file} but should not (value: ${formatValue(value)})`)
      : pass(label, 'absent');
  }
  if (!found) {
    const exp = describeExpected(op, expected);
    return fail(label, 'path not found', exp, `${label} not found in ${file} (expected ${exp})`);
  }
  const exp = describeExpected(op, expected);
  let ok = false;
  let actual = formatValue(value);
  switch (op) {
    case 'equals':
      ok = deepEqual(value, expected);
      break;
    case 'not_equals':
      ok = !deepEqual(value, expected);
      break;
    case 'gt':
      ok = typeof value === 'number' && value > expected;
      break;
    case 'gte':
      ok = typeof value === 'number' && value >= expected;
      break;
    case 'lt':
      ok = typeof value === 'number' && value < expected;
      break;
    case 'lte':
      ok = typeof value === 'number' && value <= expected;
      break;
    case 'contains':
      if (typeof value === 'string') ok = value.includes(String(expected));
      else if (Array.isArray(value)) ok = value.some((v) => deepEqual(v, expected));
      else if (isPlainObject(value) && typeof expected === 'string')
        ok = Object.prototype.hasOwnProperty.call(value, expected);
      break;
    case 'not_contains':
      if (typeof value === 'string') ok = !value.includes(String(expected));
      else if (Array.isArray(value)) ok = !value.some((v) => deepEqual(v, expected));
      else if (isPlainObject(value) && typeof expected === 'string')
        ok = !Object.prototype.hasOwnProperty.call(value, expected);
      else ok = true;
      break;
    case 'matches':
      ok = typeof value === 'string' && new RegExp(expected).test(value);
      break;
    case 'type':
      actual = inspectType(value);
      ok = actual === expected;
      break;
    case 'length': {
      let len;
      if (typeof value === 'string' || Array.isArray(value)) len = value.length;
      else if (isPlainObject(value)) len = Object.keys(value).length;
      if (len === undefined) {
        return fail(
          label,
          `no length (${inspectType(value)})`,
          exp,
          `${label} is ${inspectType(value)} and has no length, expected ${exp}`,
        );
      }
      actual = String(len);
      ok = rangeCheck(len, expected).ok;
      break;
    }
    case 'in':
      ok = Array.isArray(expected) && expected.some((e) => deepEqual(e, value));
      break;
    default:
      return null;
  }
  if (ok) return pass(label, actual, exp);
  return fail(label, actual, exp, `${label} = ${actual}, expected ${exp}`);
}

export async function run(check, ctx) {
  const abs = path.resolve(ctx.baseDir, check.path);
  let raw;
  try {
    raw = await fsp.readFile(abs, 'utf8');
  } catch (err) {
    const reason = err.code === 'ENOENT' ? 'file not found' : err.message;
    return { assertions: [], error: `cannot read ${check.path}: ${reason}` };
  }
  let doc;
  try {
    doc = check.format === 'json' ? JSON.parse(raw) : YAML.parse(raw);
  } catch (err) {
    return { assertions: [], error: `invalid ${check.format.toUpperCase()} in ${check.path}: ${err.message}` };
  }
  const assertions = [];
  for (const a of check.assert) {
    const { found, value, error } = getPath(doc, a.path);
    if (error) {
      assertions.push(fail(a.path, 'invalid path', 'valid path', `${a.path}: ${error}`));
      continue;
    }
    if (a.exists === false) {
      assertions.push(evalOperator('exists', value, found, false, a.path, check.path));
      continue;
    }
    for (const [op, expected] of Object.entries(a)) {
      if (op === 'path') continue;
      const r = evalOperator(op, value, found, expected, a.path, check.path);
      if (r) assertions.push(r);
    }
  }
  return { assertions };
}
