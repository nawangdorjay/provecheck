import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { loadSpec, SpecError, findSpec } from '../src/spec.js';
import { tmpDir, write } from '../test-utils/helpers.js';

function specFrom(t, yaml, name = 'checks.yaml') {
  const dir = tmpDir(t);
  const file = write(dir, name, yaml);
  return loadSpec(file);
}

function specError(t, yaml) {
  const dir = tmpDir(t);
  const file = write(dir, 'checks.yaml', yaml);
  try {
    loadSpec(file);
  } catch (err) {
    assert.ok(err instanceof SpecError, `expected SpecError, got ${err}`);
    return err.message;
  }
  assert.fail('expected spec to be invalid');
}

test('loads a full valid spec and applies defaults', (t) => {
  const spec = loadSpec(
    (() => {
      const dir = tmpDir(t);
      const file = write(
        dir,
        'proj/checks.yaml',
        `
version: 1
cwd: sub
checks:
  - id: chart
    type: image
    path: out/chart.png
    min_colors: 12
    diff:
      max_diff: 0.02
  - type: file
    path: out/chart.png
    size: { min: 10kb }
  - id: cmd
    type: command
    run: echo hi
    stdout: { contains: hi }
`,
      );
      return file;
    })(),
  );
  assert.equal(spec.baseDir, path.join(path.dirname(spec.file), 'sub'));
  assert.equal(spec.checks.length, 3);
  assert.equal(spec.checks[0].id, 'chart');
  assert.equal(spec.checks[0].diff.baseline, 'baselines/chart.png');
  assert.equal(spec.checks[1].id, 'check-2');
  assert.deepEqual(spec.checks[1].size, { min: 10 * 1024 });
  assert.deepEqual(spec.checks[2].stdout, { contains: ['hi'] });
});

test('findSpec looks for the standard file names', (t) => {
  const dir = tmpDir(t);
  assert.equal(findSpec(dir), null);
  write(dir, 'provecheck.yml', 'version: 1\nchecks: []\n');
  assert.equal(findSpec(dir), path.join(dir, 'provecheck.yml'));
});

test('reports unknown fields with a suggestion', (t) => {
  const msg = specError(
    t,
    `
version: 1
checks:
  - id: chart
    type: image
    path: a.png
    min_color: 12
`,
  );
  assert.match(msg, /checks\[0\] \(chart\)/);
  assert.match(msg, /unknown field "min_color"/);
  assert.match(msg, /did you mean "min_colors"\?/);
});

test('rejects missing type, unknown type, and empty checks', (t) => {
  assert.match(specError(t, 'version: 1\nchecks: [{ id: a }]\n'), /type must be one of/);
  assert.match(specError(t, 'version: 1\nchecks: [{ type: video2 }]\n'), /type must be one of/);
  assert.match(specError(t, 'version: 1\nchecks: []\n'), /non-empty/);
  assert.match(specError(t, 'just a string'), /must be a YAML mapping/);
  assert.match(specError(t, 'version: 2\nchecks: [{type: file, path: a}]\n'), /unsupported version/);
  assert.match(specError(t, 'version: 1\ncheks: []\n'), /did you mean "checks"/);
});

test('rejects duplicate and malformed ids', (t) => {
  const dup = `
version: 1
checks:
  - { id: same, type: file, path: a }
  - { id: same, type: file, path: b }
`;
  assert.match(specError(t, dup), /duplicate check id "same"/);
  assert.match(specError(t, 'version: 1\nchecks:\n  - { id: "has space", type: file, path: a }\n'), /id must be/);
});

test('command validation: run xor argv, exit_code, regex', (t) => {
  assert.match(specError(t, 'version: 1\nchecks:\n  - { type: command }\n'), /exactly one of "run"/);
  assert.match(
    specError(t, 'version: 1\nchecks:\n  - { type: command, run: x, argv: [a] }\n'),
    /exactly one of "run"/,
  );
  assert.match(specError(t, 'version: 1\nchecks:\n  - { type: command, run: x, exit_code: "0" }\n'), /exit_code must be an integer/);
  assert.match(specError(t, 'version: 1\nchecks:\n  - { type: command, run: x, stdout: { matches: "(" } }\n'), /invalid regex/);
  assert.match(specError(t, 'version: 1\nchecks:\n  - { type: command, run: x, stdout: {} }\n'), /at least one of/);
  assert.match(specError(t, 'version: 1\nchecks:\n  - { type: command, run: x, timeout: 0 }\n'), /timeout must be a positive/);
  const ok = specFrom(t, 'version: 1\nchecks:\n  - { type: command, argv: [node, "-e", "1"] }\n');
  assert.deepEqual(ok.checks[0].argv, ['node', '-e', '1']);
});

test('file and text validation', (t) => {
  assert.match(specError(t, 'version: 1\nchecks:\n  - { type: file }\n'), /path must be a non-empty string/);
  assert.match(specError(t, 'version: 1\nchecks:\n  - { type: file, path: a, size: { min: 5kb, max: 2kb } }\n'), /min is greater than max/);
  assert.match(specError(t, 'version: 1\nchecks:\n  - { type: file, path: a, size: "big" }\n'), /invalid size/);
  assert.match(specError(t, 'version: 1\nchecks:\n  - { type: file, path: a, sha256: "xyz" }\n'), /64-character hex/);
  assert.match(specError(t, 'version: 1\nchecks:\n  - { type: file, path: a, exists: false, size: 10 }\n'), /exists: false/);
  assert.match(specError(t, 'version: 1\nchecks:\n  - { type: text, path: a }\n'), /at least one assertion/);
  assert.match(specError(t, 'version: 1\nchecks:\n  - { type: text, path: a, lines: 2.5 }\n'), /integer/);
  const ok = specFrom(t, 'version: 1\nchecks:\n  - { type: file, path: a, exists: false }\n  - { type: text, path: a, contains: x, lines: { min: 1 } }\n');
  assert.equal(ok.checks[0].exists, false);
  assert.deepEqual(ok.checks[1].contains, ['x']);
});

test('data validation', (t) => {
  const base = (assertion) =>
    `version: 1\nchecks:\n  - type: data\n    path: out/report.json\n    assert:\n      - ${assertion}\n`;
  assert.match(specError(t, base('{ path: "$.rows", gte: "many" }')), /gte must be a number/);
  assert.match(specError(t, base('{ path: "$.rows", near: 4 }')), /unknown field "near"/);
  assert.match(specError(t, base('{ path: "$.rows" }')), /at least one operator/);
  assert.match(specError(t, base('{ path: "$.rows", exists: false, gte: 1 }')), /exists: false cannot be combined/);
  assert.match(specError(t, base('{ path: "$.rows", type: "integer" }')), /type must be one of/);
  assert.match(specError(t, base('{ gte: 1 }')), /assert\[0\]\.path must be/);
  assert.match(specError(t, 'version: 1\nchecks:\n  - { type: data, path: report.txt, assert: [{ path: a, equals: 1 }] }\n'), /cannot infer format/);
  assert.match(specError(t, 'version: 1\nchecks:\n  - { type: data, path: a.json }\n'), /non-empty "assert" list/);
  const ok = specFrom(t, base('{ path: "$.items", length: 3 }'));
  assert.deepEqual(ok.checks[0].assert[0].length, { min: 3, max: 3 });
  assert.equal(ok.checks[0].format, 'json');
  const yaml = specFrom(t, 'version: 1\nchecks:\n  - type: data\n    path: a.yaml\n    assert: [{ path: x, equals: 1 }]\n');
  assert.equal(yaml.checks[0].format, 'yaml');
});

test('image validation', (t) => {
  const base = (body) => `version: 1\nchecks:\n  - id: img\n    type: image\n    path: out/a.png\n${body}`;
  assert.match(specError(t, base('')), /at least one assertion/);
  assert.match(specError(t, base('    luma: 0.5\n')), /luma must be \{ min, max \}/);
  assert.match(specError(t, base('    luma: { min: 0.1, max: 1.5 }\n')), /between 0 and 1/);
  assert.match(specError(t, base('    min_colors: 20\n    max_colors: 10\n')), /min_colors is greater/);
  assert.match(specError(t, base('    regions: [{ box: [0.9, 0.1, 0.5, 0.5], min_colors: 2 }]\n')), /x\+w <= 1/);
  assert.match(specError(t, base('    regions: [{ box: [0.1, 0.1, 0.5], min_colors: 2 }]\n')), /must be \[x, y, width, height\]/);
  assert.match(specError(t, base('    regions: [{ box: [0, 0, 0.5, 0.5] }]\n')), /at least one of min_colors/);
  assert.match(specError(t, base('    diff: { max_diff: 2 }\n')), /between 0 and 1/);
  assert.match(specError(t, base('    diff: { tolerance: 300 }\n')), /0 to 255/);
  const ok = specFrom(
    t,
    base(
      '    regions:\n      - { name: plot, box: [0.1, 0.1, 0.8, 0.8], min_colors: 4 }\n    diff: {}\n    width: 100\n',
    ),
  );
  assert.equal(ok.checks[0].diff.baseline, 'baselines/img.png');
  assert.equal(ok.checks[0].regions[0].name, 'plot');
  assert.deepEqual(ok.checks[0].width, { min: 100, max: 100 });
});

test('video and pdf validation', (t) => {
  const video = (body) => `version: 1\nchecks:\n  - type: video\n    path: out/a.mp4\n${body}`;
  assert.match(specError(t, video('')), /at least one assertion/);
  assert.match(specError(t, video('    motion: { from: 2, to: 1, min_diff: 0.1 }\n')), /greater than motion.from/);
  assert.match(specError(t, video('    motion: { from: 0, to: 1, min_diff: 2 }\n')), /fraction between 0 and 1/);
  assert.match(specError(t, video('    frames: [{ at: 1 }]\n')), /at least one of min_colors/);
  assert.match(specError(t, video('    frames: [{ at: -1, min_colors: 2 }]\n')), /at must be a time/);
  const v = specFrom(t, video('    duration: 5\n    frames: [{ at: 1, luma: { min: 0.1 } }]\n'));
  assert.deepEqual(v.checks[0].duration, { min: 5, max: 5 });

  const pdf = (body) => `version: 1\nchecks:\n  - type: pdf\n    path: out/a.pdf\n${body}`;
  assert.match(specError(t, pdf('')), /at least one assertion/);
  assert.match(specError(t, pdf('    page_text: { 1: "" }\n')), /non-empty string/);
  assert.match(specError(t, pdf('    contains: []\n')), /must not be empty/);
  const p = specFrom(t, pdf('    pages: { min: 1 }\n    page_text: { 1: "Intro" }\n'));
  assert.deepEqual(p.checks[0].page_text, { 1: ['Intro'] });
});

test('aggregates several validation errors in one message', (t) => {
  const msg = specError(
    t,
    `
version: 1
checks:
  - { id: a, type: file, path: x, size: "nope" }
  - { id: b, type: image, path: y, min_colors: 2, luma: { min: 3 } }
`,
  );
  assert.match(msg, /a\): size/);
  assert.match(msg, /b\): luma\.min/);
});

test('spec file errors are wrapped in SpecError', (t) => {
  const dir = tmpDir(t);
  const file = write(dir, 'bad.yaml', 'checks: [unclosed\n');
  assert.throws(() => loadSpec(file), (err) => err instanceof SpecError && /cannot parse/.test(err.message));
  assert.equal(fs.existsSync(file), true);
});
