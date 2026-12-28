import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { pass, fail } from './results.js';
import { loadImage, metrics, diffImages } from '../lib/image.js';
import { probeDuration, extractFrame, makeTempDir } from '../lib/ffmpeg.js';
import { rangeCheck } from './ranges.js';

const pct = (f) => `${(f * 100).toFixed(2)}%`;
const num = (n) => String(Number(n.toFixed(4)));

export async function run(check, ctx) {
  const abs = path.resolve(ctx.baseDir, check.path);
  if (!fs.existsSync(abs)) return { assertions: [], error: `file not found: ${check.path}` };

  let duration;
  try {
    duration = await probeDuration(abs);
  } catch (err) {
    return { assertions: [], error: err.message };
  }

  const assertions = [];
  const tmp = makeTempDir();
  let counter = 0;
  const frameFile = () => path.join(tmp, `frame-${++counter}.png`);

  try {
    if (check.duration) {
      const r = rangeCheck(duration, check.duration, (n) => `${num(n)}s`);
      if (r.ok) assertions.push(pass('duration', `${num(duration)}s`, r.expected));
      else assertions.push(fail('duration', `${num(duration)}s`, r.expected));
    }

    for (const f of check.frames || []) {
      const prefix = `frame@${f.at}s`;
      if (f.at >= duration) {
        assertions.push(
          fail(
            prefix,
            `seek past end (${num(f.at)}s >= ${num(duration)}s)`,
            'frame within video duration',
            `${prefix}: the video is only ${num(duration)}s long, so there is no frame at ${f.at}s`,
          ),
        );
        continue;
      }
      let img;
      try {
        const file = await extractFrame(abs, f.at, frameFile());
        img = await loadImage(file);
      } catch (err) {
        assertions.push(fail(prefix, 'frame extraction failed', 'a readable frame', `${prefix}: ${err.message}`));
        continue;
      }
      const m = metrics(img);
      if (f.min_colors !== undefined) {
        const name = `${prefix} min_colors`;
        if (m.colors >= f.min_colors) assertions.push(pass(name, m.colors, `>= ${f.min_colors}`));
        else assertions.push(fail(name, m.colors, `>= ${f.min_colors}`));
      }
      if (f.max_colors !== undefined) {
        const name = `${prefix} max_colors`;
        if (m.colors <= f.max_colors) assertions.push(pass(name, m.colors, `<= ${f.max_colors}`));
        else assertions.push(fail(name, m.colors, `<= ${f.max_colors}`));
      }
      if (f.luma !== undefined) {
        const name = `${prefix} luma`;
        const r = rangeCheck(m.luma, f.luma, num);
        if (r.ok) assertions.push(pass(name, num(m.luma), r.expected));
        else assertions.push(fail(name, num(m.luma), r.expected));
      }
    }

    if (check.motion) {
      const { from, to, min_diff, tolerance = 10 } = check.motion;
      if (to > duration + 1e-6) {
        assertions.push(
          fail(
            'motion',
            `seek past end (${num(to)}s > ${num(duration)}s)`,
            `>= ${pct(min_diff)}`,
            `motion: cannot compare frames at ${from}s and ${to}s — the video is only ${num(duration)}s long`,
          ),
        );
      } else {
        try {
          const fa = await extractFrame(abs, from, frameFile());
          const fb = await extractFrame(abs, to, frameFile());
          const ia = await loadImage(fa);
          const ib = await loadImage(fb);
          const d = diffImages(ia, ib, tolerance);
          const actual = `${pct(d.fraction)} changed`;
          const expected = `>= ${pct(min_diff)}`;
          if (d.fraction >= min_diff) assertions.push(pass('motion', actual, expected));
          else
            assertions.push(
              fail(
                'motion',
                actual,
                expected,
                `motion: frames at ${from}s and ${to}s differ by only ${pct(d.fraction)}, expected >= ${pct(min_diff)} (video looks frozen or static)`,
              ),
            );
        } catch (err) {
          assertions.push(fail('motion', 'frame extraction failed', `>= ${pct(min_diff)}`, `motion: ${err.message}`));
        }
      }
    }
  } finally {
    await fsp.rm(tmp, { recursive: true, force: true }).catch(() => {});
  }

  return { assertions };
}
