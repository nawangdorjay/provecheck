import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { pass, fail } from './results.js';
import { rangeCheck } from './ranges.js';
import { formatBytes } from '../lib/sizes.js';

export async function run(check, ctx) {
  const abs = path.resolve(ctx.baseDir, check.path);
  const rel = check.path;
  const exists = fs.existsSync(abs);
  const wantExists = check.exists ?? true;
  const assertions = [];

  if (!wantExists) {
    if (!exists) assertions.push(pass('exists', 'absent'));
    else assertions.push(fail('exists', 'present', 'absent', `path exists but should not: ${rel}`));
    return { assertions };
  }
  if (!exists) {
    assertions.push(fail('exists', 'missing', 'present', `file not found: ${rel}`));
    return { assertions };
  }
  assertions.push(pass('exists', 'present'));
  const st = await fsp.stat(abs);

  if (check.size) {
    if (!st.isFile()) {
      assertions.push(fail('size', 'not a regular file', 'a regular file', `path is not a regular file: ${rel}`));
    } else {
      const r = rangeCheck(st.size, check.size, formatBytes);
      const actual = st.size < 1024 ? formatBytes(st.size) : `${formatBytes(st.size)} (${st.size} B)`;
      if (r.ok) assertions.push(pass('size', actual, r.expected));
      else assertions.push(fail('size', actual, r.expected, `size = ${actual}, expected ${r.expected}`));
    }
  }

  if (check.sha256) {
    if (!st.isFile()) {
      assertions.push(fail('sha256', 'not a regular file', 'a regular file', `path is not a regular file: ${rel}`));
    } else {
      const actual = crypto.createHash('sha256').update(await fsp.readFile(abs)).digest('hex');
      const short = (h) => h.slice(0, 16) + '…';
      if (actual === check.sha256) assertions.push(pass('sha256', short(actual)));
      else
        assertions.push(
          fail('sha256', short(actual), short(check.sha256), `sha256 = ${actual}, expected ${check.sha256}`),
        );
    }
  }

  return { assertions };
}
