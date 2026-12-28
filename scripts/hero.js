#!/usr/bin/env node
// Renders docs/hero.png from REAL provecheck output (no mock-ups):
//   1. run demo 1 in --broken mode, capture the failing report (with ANSI colors)
//   2. run demo 1 fixed, capture the passing report
//   3. draw both as terminal cards and rasterize with sharp
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bin = path.join(root, 'bin', 'provecheck.js');
const chartDir = path.join(root, 'examples', 'chart-export');

function runNode(args, cwd, { allowFail = false } = {}) {
  const env = { ...process.env, FORCE_COLOR: '1' };
  delete env.NO_COLOR;
  const res = spawnSync(process.execPath, args, { cwd, encoding: 'utf8', env, timeout: 60000 });
  if (!allowFail && res.status !== 0) {
    throw new Error(`command failed (${res.status}): node ${args.join(' ')}\n${res.stderr}`);
  }
  return res.stdout.replace(/\r\n/g, '\n').replace(/\n+$/, '');
}

// ---- capture real output ---------------------------------------------------
runNode(['make.mjs', '--broken'], chartDir);
const before = runNode([bin], chartDir, { allowFail: true });

runNode(['make.mjs'], chartDir);
const after = runNode([bin], chartDir);

// ---- ANSI -> SVG spans -----------------------------------------------------
const COLORS = { red: '#ff7b72', green: '#3fb950', yellow: '#d29922', cyan: '#79c0ff' };

function ansiToSpans(line) {
  const spans = [];
  let state = { bold: false, dim: false, color: null };
  let last = 0;
  const re = /\x1b\[([0-9;]*)m/g;
  let m;
  const push = (text) => {
    if (text) spans.push({ text, ...state });
  };
  while ((m = re.exec(line))) {
    push(line.slice(last, m.index));
    last = re.lastIndex;
    for (const code of m[1].split(';').filter(Boolean).map(Number)) {
      if (code === 0) state = { bold: false, dim: false, color: null };
      else if (code === 1) state.bold = true;
      else if (code === 2) state.dim = true;
      else if (code === 22) {
        state.bold = false;
        state.dim = false;
      } else if (code === 31) state.color = 'red';
      else if (code === 32) state.color = 'green';
      else if (code === 33) state.color = 'yellow';
      else if (code === 36) state.color = 'cyan';
      else if (code === 39) state.color = null;
    }
  }
  push(line.slice(last));
  return spans;
}

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const stripAnsi = (s) => s.replace(/\x1b\[[0-9;]*m/g, '');
const FONT = `ui-monospace, 'Cascadia Mono', 'Cascadia Code', Consolas, 'DejaVu Sans Mono', Menlo, monospace`;

const FONT_SIZE = 13;
const LINE_H = 20;

function card({ title, command, output, width }) {
  const padX = 24;
  const top = 44;
  const bottom = 16;
  const lines = [{ cmd: `$ ${command}` }, ...output.split('\n').map((t) => ({ text: t }))];
  const height = top + lines.length * LINE_H + bottom;
  let body = '';
  body += `<circle cx="${padX + 5}" cy="21" r="6" fill="#ff5f56"/>`;
  body += `<circle cx="${padX + 23}" cy="21" r="6" fill="#ffbd2e"/>`;
  body += `<circle cx="${padX + 41}" cy="21" r="6" fill="#27c93f"/>`;
  body += `<text x="${padX + 62}" y="25" font-family="${FONT}" font-size="11.5" fill="#8b949e">${esc(title)}</text>`;
  let y = top + FONT_SIZE;
  for (const line of lines) {
    if (line.cmd) {
      body += `<text x="${padX}" y="${y}" xml:space="preserve" font-family="${FONT}" font-size="${FONT_SIZE}" font-weight="600" fill="#e6edf3">${esc(line.cmd)}</text>`;
    } else {
      const spans = ansiToSpans(line.text);
      if (spans.length === 1 && spans[0].text === '') {
        // blank line: nothing to draw
      } else {
        const inner = spans
          .map((s) => {
            const fill = s.color ? COLORS[s.color] : s.dim ? '#8b949e' : '#e6edf3';
            const weight = s.bold ? ' font-weight="600"' : '';
            return `<tspan fill="${fill}"${weight}>${esc(s.text)}</tspan>`;
          })
          .join('');
        body += `<text x="${padX}" y="${y}" xml:space="preserve" font-family="${FONT}" font-size="${FONT_SIZE}">${inner}</text>`;
      }
    }
    y += LINE_H;
  }
  return {
    height,
    svg: `<rect x="0" y="0" width="${width}" height="${height}" rx="14" fill="#0d1117" stroke="#30363d" stroke-width="1.5"/>${body}`,
  };
}

const allLines = [before, after].flatMap((o) => stripAnsi(o).split('\n'));
const maxLen = Math.max(...allLines.map((l) => l.length), 40);
const width = Math.ceil(Math.max(860, 48 + maxLen * FONT_SIZE * 0.6 + 20));

const c1 = card({ title: 'before — the agent says "done"', command: 'node make.mjs --broken && npx provecheck', output: before, width });
const c2 = card({ title: 'after — fixed until the numbers agree', command: 'node make.mjs && npx provecheck', output: after, width });

const gap = 14;
const totalH = c1.height + gap + c2.height;
const svg =
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${totalH}" viewBox="0 0 ${width} ${totalH}">` +
  `<g transform="translate(0,0)">${c1.svg}</g>` +
  `<g transform="translate(0,${c1.height + gap})">${c2.svg}</g>` +
  `</svg>`;

fs.mkdirSync(path.join(root, 'docs'), { recursive: true });
fs.writeFileSync(path.join(root, 'docs', 'hero.svg'), svg + '\n');
const png = await sharp(Buffer.from(svg), { density: 144 }).png({ compressionLevel: 9 }).toBuffer();
fs.writeFileSync(path.join(root, 'docs', 'hero.png'), png);
console.log(`wrote docs/hero.svg and docs/hero.png (${width}x${totalH} logical, ${Math.round(png.length / 1024)} KB)`);
console.log(`longest line: ${maxLen} chars`);
