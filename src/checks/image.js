import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pass, fail } from './results.js';
import { loadImage, metrics, diffImages, boxToRect } from '../lib/image.js';
import { rangeCheck } from './ranges.js';

const pct = (f) => `${(f * 100).toFixed(2)}%`;
const num = (n) => String(Number(n.toFixed(4)));

function colorsAssertions(assertions, prefix, m, def) {
  if (def.min_colors !== undefined) {
    const name = prefix ? `${prefix}.min_colors` : 'min_colors';
    if (m.colors >= def.min_colors) assertions.push(pass(name, m.colors, `>= ${def.min_colors}`));
    else
      assertions.push(
        fail(name, m.colors, `>= ${def.min_colors}`, `${name} = ${m.colors}, expected >= ${def.min_colors} (only ${m.colors} distinct colors found)`),
      );
  }
  if (def.max_colors !== undefined) {
    const name = prefix ? `${prefix}.max_colors` : 'max_colors';
    if (m.colors <= def.max_colors) assertions.push(pass(name, m.colors, `<= ${def.max_colors}`));
    else assertions.push(fail(name, m.colors, `<= ${def.max_colors}`));
  }
  if (def.luma !== undefined) {
    const name = prefix ? `${prefix}.luma` : 'luma';
    const r = rangeCheck(m.luma, def.luma, num);
    if (r.ok) assertions.push(pass(name, num(m.luma), r.expected));
    else assertions.push(fail(name, num(m.luma), r.expected));
  }
}

export async function run(check, ctx) {
  const abs = path.resolve(ctx.baseDir, check.path);
  if (!fs.existsSync(abs)) return { assertions: [], error: `file not found: ${check.path}` };
  let img;
  try {
    img = await loadImage(abs);
  } catch (err) {
    return { assertions: [], error: `cannot decode image ${check.path}: ${err.message}` };
  }
  const assertions = [];
  let rootMetrics;

  for (const dim of ['width', 'height']) {
    if (check[dim] === undefined) continue;
    const actual = img[dim];
    const r = rangeCheck(actual, check[dim]);
    if (r.ok) assertions.push(pass(dim, actual, r.expected));
    else assertions.push(fail(dim, actual, r.expected));
  }

  if (check.min_colors !== undefined || check.max_colors !== undefined || check.luma !== undefined) {
    rootMetrics = metrics(img);
    colorsAssertions(assertions, '', rootMetrics, check);
  }

  for (const region of check.regions || []) {
    const m = metrics(img, boxToRect(region.box, img.width, img.height));
    colorsAssertions(assertions, region.name, m, region);
  }

  if (check.diff) {
    const baselineRel = check.diff.baseline;
    const baselineAbs = path.resolve(ctx.baseDir, baselineRel);
    if (ctx.updateBaseline) {
      await fsp.mkdir(path.dirname(baselineAbs), { recursive: true });
      await fsp.copyFile(abs, baselineAbs);
      assertions.push(pass('diff', 'baseline updated', `baseline updated (${baselineRel})`));
    } else if (!fs.existsSync(baselineAbs)) {
      assertions.push(
        fail(
          'diff',
          'baseline missing',
          `baseline at ${baselineRel}`,
          `baseline missing: ${baselineRel} (run "provecheck --update-baseline" to create it)`,
        ),
      );
    } else {
      let base = null;
      try {
        base = await loadImage(baselineAbs);
      } catch (err) {
        assertions.push(
          fail('diff', 'baseline unreadable', 'readable baseline', `cannot decode baseline ${baselineRel}: ${err.message}`),
        );
      }
      if (base) {
        const tolerance = check.diff.tolerance ?? 10;
        const d = diffImages(img, base, tolerance);
        const maxDiff = check.diff.max_diff ?? 0;
        if (!d.sameSize) {
          assertions.push(
            fail(
              'diff',
              `${img.width}x${img.height}`,
              `${base.width}x${base.height} (baseline size)`,
              `image is ${img.width}x${img.height} but baseline ${baselineRel} is ${base.width}x${base.height}`,
            ),
          );
        } else {
          const ok = d.fraction <= maxDiff;
          const actual = `${pct(d.fraction)} (${d.changed} of ${d.total} px)`;
          const expected = `<= ${pct(maxDiff)}`;
          if (ok) assertions.push(pass('diff', actual, expected));
          else
            assertions.push(
              fail(
                'diff',
                actual,
                expected,
                `diff = ${actual} of pixels changed vs ${baselineRel}, expected ${expected} (per-channel tolerance ${tolerance}/255)`,
              ),
            );
        }
      }
    }
  }

  return { assertions };
}
