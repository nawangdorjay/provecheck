import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
export const ROOT = path.resolve(__dirname, '..');
export const BIN = path.join(ROOT, 'bin', 'provecheck.js');

export function tmpDir(t, prefix = 'provecheck-test-') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), prefix));
  if (t && typeof t.after === 'function') {
    t.after(() => {
      try {
        fs.rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 100 });
      } catch {
        // Best-effort cleanup: Windows can briefly hold a directory handle after a killed child.
      }
    });
  }
  return dir;
}

export function write(dir, name, content) {
  const file = path.join(dir, name);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content);
  return file;
}

export function runCli(args, { cwd, env } = {}) {
  const res = spawnSync(process.execPath, [BIN, ...args], {
    cwd: cwd || ROOT,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1', ...(env || {}) },
    timeout: 60000,
  });
  return { status: res.status, stdout: res.stdout || '', stderr: res.stderr || '' };
}

/** Build an RGB buffer (w x h) with a pixel function returning [r,g,b]. */
export function rawImage(width, height, fn) {
  const buf = Buffer.alloc(width * height * 3);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const idx = (y * width + x) * 3;
      const [r, g, b] = fn(x, y, width, height);
      buf[idx] = Math.max(0, Math.min(255, Math.round(r)));
      buf[idx + 1] = Math.max(0, Math.min(255, Math.round(g)));
      buf[idx + 2] = Math.max(0, Math.min(255, Math.round(b)));
    }
  }
  return buf;
}

export async function writePng(file, width, height, fn) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const buf = typeof fn === 'function' ? rawImage(width, height, fn) : fn;
  await sharp(buf, { raw: { width, height, channels: 3 } }).png().toFile(file);
  return file;
}

export async function writeBlankPng(file, width = 120, height = 80) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  await sharp({ create: { width, height, channels: 3, background: { r: 255, g: 255, b: 255 } } })
    .png()
    .toFile(file);
  return file;
}

/** A colorful test pattern (distinct stripes). */
export function stripes(x, y, w, h) {
  const bar = Math.floor((x / w) * 8);
  const palette = [
    [220, 50, 50],
    [40, 170, 70],
    [50, 80, 220],
    [240, 190, 30],
    [160, 60, 200],
    [30, 190, 200],
    [240, 120, 30],
    [90, 90, 90],
  ];
  const [r, g, b] = palette[bar % palette.length];
  const shade = 0.75 + 0.25 * (y / Math.max(1, h - 1));
  return [r * shade, g * shade, b * shade];
}

/** Minimal multi-page PDF with text lines per page (Helvetica, A4-ish). */
export function makePdf(pages) {
  const objects = [];
  const add = (content) => {
    objects.push(content);
    return objects.length;
  };
  add('');
  add('');
  add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  const pageIds = [];
  for (const lines of pages) {
    const arr = Array.isArray(lines) ? lines : [lines];
    const parts = ['BT', '/F1 12 Tf', '72 720 Td', '14 TL'];
    arr.forEach((line, i) => {
      const esc = String(line).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
      parts.push(i === 0 ? `(${esc}) Tj` : `T* (${esc}) Tj`);
    });
    parts.push('ET');
    const stream = parts.join('\n');
    const contentId = add(`<< /Length ${Buffer.byteLength(stream, 'latin1')} >>\nstream\n${stream}\nendstream`);
    const pageId = add(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Resources << /Font << /F1 3 0 R >> >> /Contents ${contentId} 0 R >>`,
    );
    pageIds.push(pageId);
  }
  objects[0] = '<< /Type /Catalog /Pages 2 0 R >>';
  objects[1] = `<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pageIds.length} >>`;

  let pdf = '%PDF-1.4\n%\xE2\xE3\xCF\xD3\n';
  const offsets = [];
  objects.forEach((body, i) => {
    offsets.push(Buffer.byteLength(pdf, 'latin1'));
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (const off of offsets) pdf += `${String(off).padStart(10, '0')} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'latin1');
}

/** Generate an mp4 with ffmpeg-static. frozen=true renders a static frame. */
export async function makeVideo(dir, name, opts = {}) {
  const { frozen = false, seconds = 2, fps = 10, width = 160, height = 90 } = opts;
  const ffmpeg = (await import('ffmpeg-static')).default;
  const framesDir = path.join(dir, `frames-${name.replace(/\W+/g, '_')}`);
  fs.mkdirSync(framesDir, { recursive: true });
  const n = Math.round(seconds * fps);
  for (let i = 0; i < n; i++) {
    let fn;
    if (frozen) {
      fn = () => [30, 90, 200];
    } else {
      const t = i / Math.max(1, n - 1);
      fn = (x, y, w, h) => {
        const moving = ((x + i * 7) % w) / w;
        return [
          30 + 200 * (x / w) * (0.4 + 0.6 * t),
          40 + 180 * moving,
          60 + 160 * (y / h) + 60 * t,
        ];
      };
    }
    await writePng(path.join(framesDir, `f-${String(i).padStart(3, '0')}.png`), width, height, fn);
  }
  const out = path.join(dir, name);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  const res = spawnSync(
    ffmpeg,
    [
      '-y',
      '-loglevel',
      'error',
      '-framerate',
      String(fps),
      '-i',
      path.join(framesDir, 'f-%03d.png'),
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      out,
    ],
    { encoding: 'utf8', timeout: 60000 },
  );
  if (res.status !== 0) throw new Error(`ffmpeg failed (${res.status}): ${res.stderr}`);
  return out;
}
