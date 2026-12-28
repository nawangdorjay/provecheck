#!/usr/bin/env node
// Demo 1 — "the 2 KB export".
// Fixed build: a real 1200x630 dark dashboard chart with 8 gradient bars and a trend line.
// --broken:    what a lazy agent ships — a tiny flat placeholder (160x84, 2 colors).
//
// Usage: node make.mjs [--broken]
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const here = path.dirname(fileURLToPath(import.meta.url));
const outFile = path.join(here, 'out', 'chart.png');
const broken = process.argv.includes('--broken');

function svgFixed() {
  const bars = [
    { x: 112, h: 150, color: '#f87171', cap: '#fca5a5' },
    { x: 232, h: 205, color: '#fb923c', cap: '#fdba74' },
    { x: 352, h: 180, color: '#fbbf24', cap: '#fde68a' },
    { x: 472, h: 285, color: '#a3e635', cap: '#d9f99d' },
    { x: 592, h: 250, color: '#34d399', cap: '#6ee7b7' },
    { x: 712, h: 345, color: '#22d3ee', cap: '#67e8f9' },
    { x: 832, h: 300, color: '#60a5fa', cap: '#93c5fd' },
    { x: 952, h: 410, color: '#a78bfa', cap: '#c4b5fd' },
  ];
  const baseY = 548;
  const grid = [180, 260, 340, 420, 500]
    .map((y) => `<line x1="80" y1="${y}" x2="1120" y2="${y}" stroke="#1e293b" stroke-width="2"/>`)
    .join('');
  const defs = bars
    .map(
      (b, i) =>
        `<linearGradient id="bar${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${b.cap}"/><stop offset="1" stop-color="${b.color}"/></linearGradient>`,
    )
    .join('');
  const barSvg = bars
    .map((b, i) => {
      const y = baseY - b.h;
      return `<rect x="${b.x}" y="${y}" width="72" height="${b.h}" rx="10" fill="url(#bar${i})"/>
  <rect x="${b.x}" y="${y}" width="72" height="10" rx="5" fill="#ffffff" fill-opacity="0.55"/>`;
    })
    .join('\n  ');
  const points = bars.map((b) => [b.x + 36, baseY - b.h - 26]);
  const poly = points.map((p) => p.join(',')).join(' ');
  const dots = points
    .map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9" fill="#fde68a" stroke="#b45309" stroke-width="4"/>`)
    .join('');

  return `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0b1220"/><stop offset="0.55" stop-color="#111c33"/><stop offset="1" stop-color="#1b2a4a"/></linearGradient>
    <linearGradient id="card" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#16223b"/><stop offset="1" stop-color="#0f1a2e"/></linearGradient>
    <linearGradient id="glow" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#38bdf8" stop-opacity="0.0"/><stop offset="1" stop-color="#38bdf8" stop-opacity="0.25"/></linearGradient>
    ${defs}
  </defs>
  <rect width="1200" height="630" fill="url(#bg)"/>
  <rect x="44" y="34" width="1112" height="562" rx="28" fill="url(#card)" stroke="#26344f" stroke-width="2"/>
  <rect x="88" y="72" width="300" height="24" rx="12" fill="#e2e8f0"/>
  <rect x="88" y="108" width="190" height="14" rx="7" fill="#64748b"/>
  <circle cx="880" cy="84" r="10" fill="#38bdf8"/><rect x="900" y="77" width="110" height="14" rx="7" fill="#475569"/>
  <circle cx="1030" cy="84" r="10" fill="#fbbf24"/><rect x="1050" y="77" width="60" height="14" rx="7" fill="#475569"/>
  ${grid}
  <rect x="80" y="${baseY}" width="1040" height="4" rx="2" fill="#334155"/>
  <rect x="80" y="140" width="1040" height="120" fill="url(#glow)"/>
  ${barSvg}
  <polyline points="${poly}" fill="none" stroke="#fbbf24" stroke-width="5" stroke-linejoin="round" stroke-linecap="round"/>
  ${dots}
</svg>`;
}

function svgBroken() {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="160" height="84" viewBox="0 0 160 84">
  <rect width="160" height="84" fill="#334155"/>
  <rect x="16" y="30" width="60" height="24" rx="4" fill="#94a3b8"/>
</svg>`;
}

fs.mkdirSync(path.dirname(outFile), { recursive: true });
const svg = broken ? svgBroken() : svgFixed();
await sharp(Buffer.from(svg)).png({ compressionLevel: 9 }).toFile(outFile);
const kb = (fs.statSync(outFile).size / 1024).toFixed(1);
console.log(`${broken ? 'BROKEN ' : ''}wrote out/chart.png (${kb} KB)`);
