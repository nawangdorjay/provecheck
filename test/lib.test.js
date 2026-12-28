import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSize, formatBytes } from '../src/lib/sizes.js';
import { formatValue, truncate, deepEqual, isPlainObject } from '../src/lib/values.js';
import { parsePath, getPath } from '../src/lib/jsonpath.js';
import { rangeExpected, rangeCheck } from '../src/checks/ranges.js';
import { nodeVersionError, nodeMajor, MIN_NODE_MAJOR } from '../src/lib/node-version.js';

test('parseSize understands numbers and units', () => {
  assert.equal(parseSize(0), 0);
  assert.equal(parseSize(512), 512);
  assert.equal(parseSize('10kb'), 10 * 1024);
  assert.equal(parseSize('10 KB'), 10 * 1024);
  assert.equal(parseSize('1.5mb'), 1.5 * 1024 * 1024);
  assert.equal(parseSize('2gb'), 2 * 1024 ** 3);
  assert.equal(parseSize('100b'), 100);
  assert.equal(parseSize('100'), 100);
  assert.throws(() => parseSize('10 lightyears'), /invalid size/);
  assert.throws(() => parseSize(-5), /invalid size/);
  assert.throws(() => parseSize('abc'), /invalid size/);
});

test('formatBytes renders compact human sizes', () => {
  assert.equal(formatBytes(500), '500 B');
  assert.equal(formatBytes(1024), '1 KB');
  assert.equal(formatBytes(10 * 1024), '10 KB');
  assert.equal(formatBytes(47 * 1024 + 900), '47.88 KB');
  assert.equal(formatBytes(1024 * 1024), '1 MB');
  assert.equal(formatBytes(0), '0 B');
});

test('formatValue quotes strings and trims floats', () => {
  assert.equal(formatValue('ok'), '"ok"');
  assert.equal(formatValue(12), '12');
  assert.equal(formatValue(0.123456789), '0.1235');
  assert.equal(formatValue(true), 'true');
  assert.equal(formatValue(null), 'null');
  assert.equal(formatValue(undefined), 'undefined');
  assert.equal(formatValue([1, 2]), '[1,2]');
  assert.equal(formatValue({ a: 1 }), '{"a":1}');
  assert.equal(formatValue('x'.repeat(100), 10).length, 10);
  assert.equal(truncate('abcdefghij', 5), 'abcd…');
});

test('deepEqual compares nested structures', () => {
  assert.equal(deepEqual({ a: [1, { b: 2 }] }, { a: [1, { b: 2 }] }), true);
  assert.equal(deepEqual({ a: 1 }, { a: 1, b: 2 }), false);
  assert.equal(deepEqual([1, 2], [2, 1]), false);
  assert.equal(deepEqual(1, '1'), false);
  assert.equal(deepEqual(null, {}), false);
  assert.equal(isPlainObject({}), true);
  assert.equal(isPlainObject([]), false);
  assert.equal(isPlainObject(null), false);
});

test('parsePath handles dot, bracket and root paths', () => {
  assert.deepEqual(parsePath('$.rows'), ['rows']);
  assert.deepEqual(parsePath('rows'), ['rows']);
  assert.deepEqual(parsePath('$'), []);
  assert.deepEqual(parsePath('$.items[0].id'), ['items', 0, 'id']);
  assert.deepEqual(parsePath('items[12]'), ['items', 12]);
  assert.deepEqual(parsePath('$["odd key"].x'), ['odd key', 'x']);
  assert.throws(() => parsePath('$.a..b'), /recursive descent/);
  assert.throws(() => parsePath('$.a[0'), /missing/);
});

test('getPath resolves values and reports missing paths', () => {
  const doc = { rows: 48, status: 'ok', items: [{ id: 1, email: 'a@b.co' }], 'odd key': { x: 1 } };
  assert.deepEqual(getPath(doc, '$.rows'), { found: true, value: 48 });
  assert.deepEqual(getPath(doc, '$.items[0].email'), { found: true, value: 'a@b.co' });
  assert.deepEqual(getPath(doc, '$["odd key"].x'), { found: true, value: 1 });
  assert.equal(getPath(doc, '$').found, true);
  assert.equal(getPath(doc, '$.missing').found, false);
  assert.equal(getPath(doc, '$.items[5].id').found, false);
  assert.equal(getPath(doc, '$.rows.nested').found, false);
  assert.equal(getPath(doc, '$.rows.toString').found, false);
  assert.equal(getPath(doc, '$.a..b').found, false);
});

test('nodeVersionError requires Node 22+', () => {
  assert.equal(MIN_NODE_MAJOR, 22);
  assert.equal(nodeMajor('22.24.0'), 22);
  assert.equal(nodeVersionError('22.0.0'), null);
  assert.equal(nodeVersionError('24.22.3'), null);
  assert.match(nodeVersionError('20.20.2'), /requires Node\.js 22 or newer \(you are running 20\.20\.2\)/);
  assert.match(nodeVersionError('18.20.8'), /requires Node\.js 22 or newer/);
  assert.notEqual(nodeVersionError('not-a-version'), null);
});

test('range helpers format and evaluate bounds', () => {
  assert.equal(rangeExpected({ min: 5, max: 5 }), '5');
  assert.equal(rangeExpected({ min: 5 }), '>= 5');
  assert.equal(rangeExpected({ max: 5 }), '<= 5');
  assert.equal(rangeExpected({ min: 1, max: 9 }), '1..9');
  assert.equal(rangeCheck(5, { min: 5, max: 5 }).ok, true);
  assert.equal(rangeCheck(4, { min: 5 }).ok, false);
  assert.equal(rangeCheck(5, { max: 4 }).ok, false);
  assert.equal(rangeCheck(3, { max: 4 }).ok, true);
});
