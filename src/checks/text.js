import fsp from 'node:fs/promises';
import path from 'node:path';
import { pass, fail } from './results.js';
import { textRuleAssertions } from './text-rules.js';
import { rangeCheck } from './ranges.js';
import { formatBytes } from '../lib/sizes.js';

export function countLines(text) {
  if (text === '') return 0;
  const arr = text.split(/\r\n|\r|\n/);
  if (arr.length > 1 && arr[arr.length - 1] === '') arr.pop();
  return arr.length;
}

export async function run(check, ctx) {
  const abs = path.resolve(ctx.baseDir, check.path);
  let text;
  try {
    text = await fsp.readFile(abs, 'utf8');
  } catch (err) {
    const reason = err.code === 'ENOENT' ? 'file not found' : err.message;
    return { assertions: [], error: `cannot read ${check.path}: ${reason}` };
  }
  const assertions = [];

  if (check.lines) {
    const lines = countLines(text);
    const r = rangeCheck(lines, check.lines);
    if (r.ok) assertions.push(pass('lines', lines, r.expected));
    else assertions.push(fail('lines', lines, r.expected));
  }
  if (check.bytes) {
    const bytes = Buffer.byteLength(text, 'utf8');
    const r = rangeCheck(bytes, check.bytes, formatBytes);
    const actual = bytes < 1024 ? formatBytes(bytes) : `${formatBytes(bytes)} (${bytes} B)`;
    if (r.ok) assertions.push(pass('bytes', actual, r.expected));
    else assertions.push(fail('bytes', actual, r.expected));
  }
  if (check.contains || check.not_contains || check.matches || check.not_matches) {
    assertions.push(...textRuleAssertions(text, check, 'text', { label: check.path }));
  }
  return { assertions };
}
