import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { loadSpec } from '../src/spec.js';
import { runSpec } from '../src/runner.js';
import { tmpDir, write, writePng, writeBlankPng, stripes, makePdf, makeVideo } from '../test-utils/helpers.js';

async function runYaml(dir, yaml, opts) {
  const file = write(dir, 'checks.yaml', yaml);
  return runSpec(loadSpec(file), opts);
}

const byId = (report) => Object.fromEntries(report.checks.map((c) => [c.id, c]));

// ---------------------------------------------------------------------------
// file
// ---------------------------------------------------------------------------

test('file: exists, size, sha256, exists:false', async (t) => {
  const dir = tmpDir(t);
  const data = 'hello world\n'.repeat(100); // 1200 bytes
  write(dir, 'out/a.txt', data);
  const sha = crypto.createHash('sha256').update(data).digest('hex');
  const report = await runYaml(
    dir,
    `version: 1
checks:
  - id: ok
    type: file
    path: out/a.txt
    size: { min: 1kb, max: 2kb }
    sha256: "${sha}"
  - id: missing
    type: file
    path: out/nope.txt
  - id: too-small
    type: file
    path: out/a.txt
    size: { min: 10kb }
  - id: bad-hash
    type: file
    path: out/a.txt
    sha256: "${'0'.repeat(64)}"
  - id: absent
    type: file
    path: out/ghost.png
    exists: false
  - id: unexpected
    type: file
    path: out/a.txt
    exists: false
`,
  );
  const c = byId(report);
  assert.equal(report.ok, false);
  assert.equal(c.ok.ok, true);
  assert.deepEqual(
    c.ok.assertions.map((a) => a.name),
    ['exists', 'size', 'sha256'],
  );
  assert.equal(c.missing.ok, false);
  assert.equal(c.missing.assertions[0].ok, false);
  assert.equal(c.missing.assertions[0].message, 'file not found: out/nope.txt');
  assert.equal(c['too-small'].ok, false);
  assert.equal(c['too-small'].assertions[1].ok, false);
  assert.equal(c['too-small'].assertions[1].actual, '1.17 KB (1200 B)');
  assert.equal(c['too-small'].assertions[1].expected, '>= 10 KB');
  assert.match(c['too-small'].assertions[1].message, /size = 1\.17 KB \(1200 B\), expected >= 10 KB/);
  assert.equal(c['bad-hash'].ok, false);
  assert.match(c['bad-hash'].assertions[1].message, /expected 0{16}/);
  assert.equal(c.absent.ok, true);
  assert.equal(c.unexpected.ok, false);
  assert.match(c.unexpected.assertions[0].message, /exists but should not/);
  assert.equal(report.failed, 4);
  assert.equal(report.failures.length, 4);
  assert.equal(report.checks_failed, 4);
});

// ---------------------------------------------------------------------------
// text
// ---------------------------------------------------------------------------

test('text: lines, bytes, contains / matches', async (t) => {
  const dir = tmpDir(t);
  write(dir, 'notes.txt', 'line one\nline two\nline three');
  const report = await runYaml(
    dir,
    `version: 1
checks:
  - id: pass
    type: text
    path: notes.txt
    lines: 3
    bytes: { min: 10, max: 1kb }
    contains: ["line two", "line one"]
    not_contains: ["TODO"]
    matches: ["^line one", "three$"]
    not_matches: ["four", "TODO"]
  - id: fail
    type: text
    path: notes.txt
    lines: { max: 2 }
    bytes: { min: 500 }
    contains: "missing line"
    not_contains: "line one"
    matches: "^two"
    not_matches: "three"
  - id: missing
    type: text
    path: nope.txt
    lines: 1
`,
  );
  const c = byId(report);
  assert.equal(c.pass.ok, true);
  assert.equal(c.pass.assertions.length, 9);
  assert.equal(c.fail.ok, false);
  assert.equal(c.fail.assertions.length, 6);
  assert.ok(c.fail.assertions.every((a) => !a.ok));
  assert.equal(c.fail.assertions[0].message, 'lines = 3, expected <= 2');
  assert.match(c.fail.assertions[2].message, /text does not contain "missing line" \(notes\.txt: "line one line two line three"\)/);
  assert.match(c.fail.assertions[3].message, /text contains forbidden text "line one"/);
  assert.match(c.fail.assertions[4].message, /text does not match \/\^two\//);
  assert.match(c.missing.error, /file not found/);
  assert.equal(c.missing.ok, false);
});

// ---------------------------------------------------------------------------
// command
// ---------------------------------------------------------------------------

test('command: exit codes, stdout/stderr rules, argv, cwd, env', async (t) => {
  const dir = tmpDir(t);
  write(dir, 'sub/marker.txt', 'marker-ok\n');
  const report = await runYaml(
    dir,
    `version: 1
checks:
  - id: pass
    type: command
    run: node -e "console.log('hello world'); console.error('warn nothing')"
    exit_code: 0
    stdout:
      contains: ["hello world"]
      matches: ["^hello w"]
      not_contains: ["ERROR"]
    stderr:
      contains: "warn nothing"
  - id: fail-exit
    type: command
    run: node -e "console.error('boom'); process.exit(3)"
  - id: expect-nonzero
    type: command
    run: node -e "process.exit(3)"
    exit_code: 3
  - id: bad-stdout
    type: command
    run: node -e "console.log('all good')"
    stdout:
      contains: "Build complete"
      not_contains: "all good"
      matches: "^Build"
      not_matches: "good"
  - id: argv-form
    type: command
    argv: ["node", "-e", "console.log('argv works')"]
    stdout:
      contains: "argv works"
  - id: cwd-env
    type: command
    cwd: sub
    env: { PC_TEST_ENV: env-value }
    run: node -e "console.log(require('fs').readFileSync('marker.txt','utf8').trim(), process.env.PC_TEST_ENV)"
    stdout:
      contains: "marker-ok env-value"
  - id: timeout
    type: command
    run: node -e "setTimeout(() => {}, 5000)"
    timeout: 0.4
`,
  );
  const c = byId(report);
  assert.equal(c.pass.ok, true, JSON.stringify(c.pass, null, 2));
  assert.equal(c.pass.assertions.length, 5);

  assert.equal(c['fail-exit'].ok, false);
  assert.equal(c['fail-exit'].assertions[0].actual, '3');
  assert.equal(c['fail-exit'].assertions[0].expected, '0');
  assert.match(c['fail-exit'].assertions[0].message, /exit_code = 3, expected 0 \(stderr: "boom"\)/);
  assert.equal(c['expect-nonzero'].ok, true);

  assert.equal(c['bad-stdout'].ok, false);
  const msgs = c['bad-stdout'].assertions.map((a) => a.message);
  assert.match(msgs[1], /stdout does not contain "Build complete" \(output: "all good"\)/);
  assert.match(msgs[2], /stdout contains forbidden text "all good"/);
  assert.match(msgs[3], /stdout does not match \/\^Build\//);
  assert.match(msgs[4], /stdout matches forbidden pattern \/good\//);

  assert.equal(c['argv-form'].ok, true, JSON.stringify(c['argv-form'], null, 2));
  assert.equal(c['cwd-env'].ok, true, JSON.stringify(c['cwd-env'], null, 2));
  assert.match(c.timeout.error, /timed out after 0\.4s/);
});

// ---------------------------------------------------------------------------
// data
// ---------------------------------------------------------------------------

test('data: JSON assertions pass, fail, and show actual values', async (t) => {
  const dir = tmpDir(t);
  write(
    dir,
    'out/report.json',
    JSON.stringify({
      rows: 48,
      status: 'ok',
      errors: 0,
      mode: 'fast',
      legacy: true,
      items: [
        { id: 1, email: 'a@b.co' },
        { id: 2, email: 'bad' },
      ],
      meta: { tags: ['x', 'y'] },
    }),
  );
  const report = await runYaml(
    dir,
    `version: 1
checks:
  - id: good
    type: data
    path: out/report.json
    assert:
      - { path: "$.status", equals: "ok" }
      - { path: "$.status", not_equals: "bad" }
      - { path: "$.rows", gte: 48, lte: 48 }
      - { path: "$.rows", gt: 47, lt: 49 }
      - { path: "$.meta.tags", contains: "x" }
      - { path: "$.status", contains: "o" }
      - { path: "$.status", not_contains: "z" }
      - { path: "$.items[0].email", matches: "^[^@]+@[^@]+\\\\.[a-z]{2,}$" }
      - { path: "$.items", exists: true }
      - { path: "$.legacy", exists: true }
      - { path: "$.missing", exists: false }
      - { path: "$.rows", type: number }
      - { path: "$.items", type: array }
      - { path: "$.items", length: 2 }
      - { path: "$.meta", length: { min: 1 } }
      - { path: "$.mode", in: ["fast", "full"] }
      - { path: "$.items[1]", equals: { id: 2, email: "bad" } }
  - id: bad
    type: data
    path: out/report.json
    assert:
      - { path: "$.status", equals: "failed" }
      - { path: "$.rows", gte: 100 }
      - { path: "$.nope", exists: true }
      - { path: "$.nope", gte: 1 }
      - { path: "$.status", type: number }
      - { path: "$.status", matches: "^x" }
      - { path: "$.mode", in: ["slow"] }
      - { path: "$.legacy", exists: false }
      - { path: "$.rows", contains: 1 }
`,
  );
  const c = byId(report);
  assert.equal(c.good.ok, true, JSON.stringify(c.good, null, 2));
  assert.equal(c.good.assertions.length, 19);

  assert.equal(c.bad.ok, false);
  const b = c.bad.assertions;
  assert.equal(b.length, 9);
  assert.ok(b.every((a) => !a.ok));
  assert.equal(b[0].message, '$.status = "ok", expected equals "failed"');
  assert.equal(b[0].actual, '"ok"');
  assert.equal(b[0].expected, 'equals "failed"');
  assert.equal(b[1].message, '$.rows = 48, expected >= 100');
  assert.equal(b[2].message, '$.nope not found in out/report.json');
  assert.match(b[3].message, /\$\.nope not found in out\/report\.json \(expected >= 1\)/);
  assert.equal(b[4].actual, 'string');
  assert.equal(b[4].expected, 'type number');
  assert.equal(b[5].expected, 'matches /^x/');
  assert.equal(b[6].expected, 'in ["slow"]');
  assert.match(b[7].message, /exists in out\/report\.json but should not/);
  assert.equal(b[8].expected, 'contains 1');
});

test('data: YAML files, pretty-printed JSON, and unreadable files', async (t) => {
  const dir = tmpDir(t);
  write(dir, 'out/stats.json', JSON.stringify({ rows: 5, nested: { a: 1 } }, null, 2));
  write(dir, 'out/config.yaml', 'service:\n  replicas: 3\n  name: api\n');
  write(dir, 'out/broken.json', '{ not json');
  const report = await runYaml(
    dir,
    `version: 1
checks:
  - id: json-pretty
    type: data
    path: out/stats.json
    assert:
      - { path: nested.a, equals: 1 }
  - id: yaml-file
    type: data
    path: out/config.yaml
    assert:
      - { path: "$.service.replicas", equals: 3 }
      - { path: "$.service.name", equals: "api" }
  - id: broken
    type: data
    path: out/broken.json
    assert: [{ path: "$", exists: true }]
  - id: missing
    type: data
    path: out/gone.json
    assert: [{ path: "$", exists: true }]
`,
  );
  const c = byId(report);
  assert.equal(c['json-pretty'].ok, true);
  assert.equal(c['yaml-file'].ok, true);
  assert.match(c.broken.error, /invalid JSON in out\/broken\.json/);
  assert.match(c.missing.error, /cannot read out\/gone\.json: file not found/);
});

// ---------------------------------------------------------------------------
// image
// ---------------------------------------------------------------------------

test('image: dimensions, colors, luma, regions', async (t) => {
  const dir = tmpDir(t);
  await writePng(path.join(dir, 'out/pattern.png'), 240, 120, stripes);
  await writeBlankPng(path.join(dir, 'out/blank.png'), 120, 80);
  // left half colorful, right half pure white
  await writePng(path.join(dir, 'out/half.png'), 240, 120, (x, y, w, h) =>
    x < 120 ? stripes(x, y, w, h) : [255, 255, 255],
  );
  const report = await runYaml(
    dir,
    `version: 1
checks:
  - id: good
    type: image
    path: out/pattern.png
    width: 240
    height: 120
    min_colors: 8
    max_colors: 1000
    luma: { min: 0.1, max: 0.9 }
    regions:
      - name: left
        box: [0, 0, 0.5, 1]
        min_colors: 4
        luma: { min: 0.05 }
  - id: blank
    type: image
    path: out/blank.png
    width: { min: 100, max: 200 }
    height: 80
    min_colors: 4
    luma: { max: 0.8 }
  - id: regions
    type: image
    path: out/half.png
    regions:
      - { name: left, box: [0, 0, 0.5, 1], min_colors: 4, luma: { min: 0.05 } }
      - { name: right, box: [0.5, 0, 0.5, 1], min_colors: 4, luma: { max: 0.9 } }
  - id: missing
    type: image
    path: out/nope.png
    width: 10
`,
  );
  const c = byId(report);
  assert.equal(c.good.ok, true, JSON.stringify(c.good, null, 2));
  const names = c.good.assertions.map((a) => a.name);
  assert.deepEqual(names, ['width', 'height', 'min_colors', 'max_colors', 'luma', 'left.min_colors', 'left.luma']);
  assert.ok(c.good.assertions.every((a) => a.ok));

  assert.equal(c.blank.ok, false);
  assert.equal(c.blank.assertions[0].ok, true); // width range
  assert.equal(c.blank.assertions[1].ok, true); // height exact
  const colors = c.blank.assertions[2];
  assert.equal(colors.name, 'min_colors');
  assert.equal(colors.actual, '1');
  assert.equal(colors.expected, '>= 4');
  assert.match(colors.message, /only 1 distinct colors found/);
  const luma = c.blank.assertions[3];
  assert.equal(luma.actual, '1');
  assert.equal(luma.expected, '<= 0.8');
  assert.equal(luma.ok, false);

  assert.equal(c.regions.ok, false);
  const r = c.regions.assertions;
  assert.equal(r[0].name, 'left.min_colors');
  assert.equal(r[0].ok, true);
  assert.equal(r[1].name, 'left.luma');
  assert.equal(r[1].ok, true);
  assert.equal(r[2].name, 'right.min_colors');
  assert.equal(r[2].ok, false);
  assert.equal(r[2].actual, '1');
  assert.equal(r[3].name, 'right.luma');
  assert.equal(r[3].ok, false);

  assert.match(c.missing.error, /file not found: out\/nope\.png/);
});

test('image: baseline diff, update-baseline, missing baseline, size mismatch', async (t) => {
  const dir = tmpDir(t);
  const outFile = path.join(dir, 'out/a.png');
  await writePng(outFile, 240, 120, stripes);
  fs.mkdirSync(path.join(dir, 'baselines'), { recursive: true });
  fs.copyFileSync(outFile, path.join(dir, 'baselines/img.png'));

  const yaml = `version: 1
checks:
  - id: img
    type: image
    path: out/a.png
    diff:
      baseline: baselines/img.png
      max_diff: 0.01
`;
  let report = await runYaml(dir, yaml);
  let c = byId(report).img;
  assert.equal(c.ok, true);
  assert.equal(c.assertions[0].name, 'diff');
  assert.equal(c.assertions[0].actual, '0.00% (0 of 28800 px)');
  assert.equal(c.assertions[0].expected, '<= 1.00%');

  // change ~11% of the image (white rectangle 80x40 top-left)
  await writePng(outFile, 240, 120, (x, y, w, h) => (x < 80 && y < 40 ? [255, 255, 255] : stripes(x, y, w, h)));
  report = await runYaml(dir, yaml);
  c = byId(report).img;
  assert.equal(c.ok, false);
  assert.equal(c.assertions[0].actual, '11.11% (3200 of 28800 px)');
  assert.match(c.assertions[0].message, /diff = 11\.11% \(3200 of 28800 px\) of pixels changed vs baselines\/img\.png, expected <= 1\.00%/);

  // update baseline -> passes and copies the file
  report = await runYaml(dir, yaml, { updateBaseline: true });
  c = byId(report).img;
  assert.equal(c.ok, true);
  assert.equal(c.assertions[0].actual, 'baseline updated');
  assert.deepEqual(fs.readFileSync(path.join(dir, 'baselines/img.png')), fs.readFileSync(outFile));
  report = await runYaml(dir, yaml);
  assert.equal(byId(report).img.ok, true);

  // missing baseline
  fs.rmSync(path.join(dir, 'baselines'), { recursive: true, force: true });
  report = await runYaml(dir, yaml);
  c = byId(report).img;
  assert.equal(c.ok, false);
  assert.equal(c.assertions[0].actual, 'baseline missing');
  assert.match(c.assertions[0].message, /run "provecheck --update-baseline" to create it/);

  // size mismatch
  await writeBlankPng(path.join(dir, 'baselines/img.png'), 100, 50);
  report = await runYaml(dir, yaml);
  c = byId(report).img;
  assert.equal(c.ok, false);
  assert.equal(c.assertions[0].actual, '240x120');
  assert.match(c.assertions[0].message, /baseline baselines\/img\.png is 100x50/);
});

test('image: default baseline path uses the check id', async (t) => {
  const dir = tmpDir(t);
  await writePng(path.join(dir, 'out/a.png'), 64, 64, stripes);
  const report = await runYaml(
    dir,
    `version: 1
checks:
  - id: hero
    type: image
    path: out/a.png
    diff: { max_diff: 0.05 }
`,
  );
  const c = byId(report).hero;
  assert.equal(c.ok, false);
  assert.match(c.assertions[0].message, /baseline missing: baselines\/hero\.png/);
  const updated = await runYaml(
    dir,
    `version: 1
checks:
  - id: hero
    type: image
    path: out/a.png
    diff: { max_diff: 0.05 }
`,
    { updateBaseline: true },
  );
  assert.equal(byId(updated).hero.ok, true);
  assert.ok(fs.existsSync(path.join(dir, 'baselines/hero.png')));
});

// ---------------------------------------------------------------------------
// video
// ---------------------------------------------------------------------------

test('video: duration, frame sampling, motion, past-the-end guards', async (t) => {
  const dir = tmpDir(t);
  await makeVideo(dir, 'out/moving.mp4', { seconds: 2, fps: 10 });
  await makeVideo(dir, 'out/frozen.mp4', { frozen: true, seconds: 2, fps: 10 });
  const report = await runYaml(
    dir,
    `version: 1
checks:
  - id: moving
    type: video
    path: out/moving.mp4
    duration: { min: 1.5, max: 2.6 }
    frames:
      - at: 0.5
        min_colors: 6
        luma: { min: 0.05, max: 0.95 }
    motion:
      from: 0.2
      to: 1.6
      min_diff: 0.02
  - id: frozen
    type: video
    path: out/frozen.mp4
    duration: { min: 1.5, max: 2.6 }
    frames:
      - at: 0.5
        min_colors: 1
    motion:
      from: 0.2
      to: 1.6
      min_diff: 0.02
  - id: too-long
    type: video
    path: out/moving.mp4
    duration: { min: 5 }
  - id: past-end
    type: video
    path: out/moving.mp4
    frames:
      - at: 9
        min_colors: 1
    motion:
      from: 0.1
      to: 8
      min_diff: 0.01
  - id: missing
    type: video
    path: out/nope.mp4
    duration: { min: 1 }
`,
  );
  const c = byId(report);

  assert.equal(c.moving.ok, true, JSON.stringify(c.moving, null, 2));
  assert.deepEqual(
    c.moving.assertions.map((a) => a.name),
    ['duration', 'frame@0.5s min_colors', 'frame@0.5s luma', 'motion'],
  );
  assert.equal(c.moving.assertions[0].actual, '2s');
  assert.equal(c.moving.assertions[0].expected, '1.5s..2.6s');
  assert.match(c.moving.assertions[3].actual, /^\d+\.\d+% changed$/);

  assert.equal(c.frozen.ok, false);
  const fm = c.frozen.assertions.find((a) => a.name === 'motion');
  assert.equal(fm.ok, false);
  assert.equal(fm.actual, '0.00% changed');
  assert.equal(fm.expected, '>= 2.00%');
  assert.match(fm.message, /frames at 0\.2s and 1\.6s differ by only 0\.00%, expected >= 2\.00% \(video looks frozen or static\)/);
  // the frozen video still passes duration + frame checks: only motion catches it
  assert.equal(c.frozen.assertions.length, 3);
  assert.equal(c.frozen.assertions.filter((a) => a.ok).length, 2);

  assert.equal(c['too-long'].ok, false);
  assert.equal(c['too-long'].assertions[0].message, 'duration = 2s, expected >= 5s');

  assert.equal(c['past-end'].ok, false);
  const pe = c['past-end'].assertions;
  assert.match(pe[0].message, /the video is only 2s long, so there is no frame at 9s/);
  assert.match(pe[1].message, /cannot compare frames at 0\.1s and 8s/);

  assert.match(c.missing.error, /file not found: out\/nope\.mp4/);
});

// ---------------------------------------------------------------------------
// pdf
// ---------------------------------------------------------------------------

test('pdf: pages, text, per-page text', async (t) => {
  const dir = tmpDir(t);
  write(dir, 'out/report.pdf', makePdf([['Quarterly Report', 'Summary', 'Revenue grew 12%'], ['Details', 'Q4 2026']]));
  write(dir, 'out/broken.pdf', 'this is not a pdf');
  const report = await runYaml(
    dir,
    `version: 1
checks:
  - id: good
    type: pdf
    path: out/report.pdf
    pages: 2
    contains: ["Quarterly Report", "Revenue grew"]
    not_contains: ["DRAFT"]
    page_text:
      1: ["Summary"]
      2: "Q4 2026"
  - id: bad
    type: pdf
    path: out/report.pdf
    pages: { min: 3 }
    contains: ["Nonexistent"]
    not_contains: ["Summary"]
    page_text:
      1: ["Missing"]
      5: ["x"]
  - id: broken
    type: pdf
    path: out/broken.pdf
    pages: 1
  - id: missing
    type: pdf
    path: out/nope.pdf
    pages: 1
`,
  );
  const c = byId(report);
  assert.equal(c.good.ok, true, JSON.stringify(c.good, null, 2));
  assert.equal(c.good.assertions.length, 6);
  assert.deepEqual(
    c.good.assertions.map((a) => a.name),
    ['pages', 'pdf contains "Quarterly Report"', 'pdf contains "Revenue grew"', 'pdf not_contains "DRAFT"', 'page 1 contains "Summary"', 'page 2 contains "Q4 2026"'],
  );

  assert.equal(c.bad.ok, false);
  const b = c.bad.assertions;
  assert.equal(b.length, 5);
  assert.ok(b.every((a) => !a.ok));
  assert.equal(b[0].message, 'pages = 2, expected >= 3');
  assert.match(b[1].message, /PDF does not contain "Nonexistent" \(text found: "Quarterly Report Summary/);
  assert.match(b[2].message, /PDF contains forbidden text "Summary"/);
  assert.match(b[3].message, /page 1 does not contain "Missing" \(page text: "Quarterly Report Summary Revenue grew 12%"\)/);
  assert.match(b[4].message, /page 5 does not exist — the PDF has 2 pages/);

  assert.match(c.broken.error, /cannot read PDF out\/broken\.pdf/);
  assert.match(c.missing.error, /file not found: out\/nope\.pdf/);
});
