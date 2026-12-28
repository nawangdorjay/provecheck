#!/usr/bin/env node
// Demo 3 — "the frozen render".
// Fixed:  a 3 s animated 640x360 clip (moving sun, flying dots, bouncing bars, progress bar).
// --broken: 36 identical frames — passes duration and frame checks, but the motion check catches it.
//
// Needs ffmpeg on PATH, PROVECHECK_FFMPEG, or the devDependency ffmpeg-static.
// Usage: node make.mjs [--broken]
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const here = path.dirname(fileURLToPath(import.meta.url));
const broken = process.argv.includes('--broken');
const FPS = 12;
const SECONDS = 3;
const W = 640;
const H = 360;
const N = FPS * SECONDS;
const outFile = path.join(here, 'out', 'demo.mp4');
const framesDir = path.join(here, 'out', 'frames');

async function resolveFfmpeg() {
  if (process.env.PROVECHECK_FFMPEG) return process.env.PROVECHECK_FFMPEG;
  try {
    const mod = await import('ffmpeg-static');
    if (mod.default) return mod.default;
  } catch {
    // fall back to PATH
  }
  return 'ffmpeg';
}

const COLORS = ['#f87171', '#fb923c', '#fbbf24', '#a3e635', '#34d399', '#22d3ee', '#60a5fa', '#a78bfa'];

function frameSvg(t, i) {
  const bars = COLORS.map((c, k) => {
    const h = 34 + 110 * Math.abs(Math.sin(t * Math.PI * 2 + k * 0.7)) + 18 * Math.sin(i * 0.9 + k);
    const x = 64 + k * 68;
    return `<rect x="${x}" y="${(330 - h).toFixed(1)}" width="46" height="${h.toFixed(1)}" rx="8" fill="${c}"/>`;
  }).join('');
  const sunX = 90 + (W - 180) * t;
  const sunY = 118 + 28 * Math.sin(t * Math.PI * 2);
  const dots = [0, 1, 2, 3, 4]
    .map((k) => {
      const x = W - ((t * W * (0.5 + k * 0.15) + k * 90) % (W + 40)) + 20;
      const y = 46 + k * 26 + 10 * Math.sin(t * Math.PI * 2 * (k + 1));
      return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${6 + k}" fill="${COLORS[(k + 2) % COLORS.length]}" fill-opacity="0.9"/>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0b1220"/><stop offset="1" stop-color="#1e3a5f"/></linearGradient>
    <radialGradient id="sun"><stop offset="0" stop-color="#fde68a"/><stop offset="1" stop-color="#f59e0b"/></radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <circle cx="${sunX.toFixed(1)}" cy="${sunY.toFixed(1)}" r="46" fill="url(#sun)"/>
  <circle cx="${sunX.toFixed(1)}" cy="${sunY.toFixed(1)}" r="58" fill="none" stroke="#fbbf24" stroke-width="3" stroke-opacity="0.5"/>
  ${dots}
  ${bars}
  <rect x="0" y="${H - 14}" width="${(W * t).toFixed(1)}" height="14" fill="#38bdf8"/>
  <rect x="0" y="${H - 14}" width="${W}" height="14" fill="none" stroke="#334155" stroke-width="2"/>
</svg>`;
}

fs.rmSync(framesDir, { recursive: true, force: true });
fs.mkdirSync(framesDir, { recursive: true });
fs.mkdirSync(path.dirname(outFile), { recursive: true });

for (let i = 0; i < N; i++) {
  const t = broken ? 0.35 : i / (N - 1);
  const svg = frameSvg(t, broken ? 0 : i);
  await sharp(Buffer.from(svg)).png({ compressionLevel: 6 }).toFile(path.join(framesDir, `f-${String(i).padStart(3, '0')}.png`));
}

const ffmpeg = await resolveFfmpeg();
const res = spawnSync(
  ffmpeg,
  [
    '-y',
    '-loglevel',
    'error',
    '-framerate',
    String(FPS),
    '-i',
    path.join(framesDir, 'f-%03d.png'),
    '-c:v',
    'libx264',
    '-pix_fmt',
    'yuv420p',
    '-movflags',
    '+faststart',
    outFile,
  ],
  { encoding: 'utf8' },
);
fs.rmSync(framesDir, { recursive: true, force: true });
if (res.error || res.status !== 0) {
  console.error('ffmpeg failed. Install ffmpeg, set PROVECHECK_FFMPEG, or run "npm install" in the repo root for ffmpeg-static.');
  console.error(res.error ? res.error.message : res.stderr);
  process.exit(1);
}
const kb = (fs.statSync(outFile).size / 1024).toFixed(1);
console.log(`${broken ? 'BROKEN ' : ''}wrote out/demo.mp4 (${kb} KB, ${N} frames @ ${FPS} fps)`);
