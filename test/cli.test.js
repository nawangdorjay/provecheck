import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tmpDir, write, runCli, writePng, stripes } from '../test-utils/helpers.js';

test('--version and --help work without a spec', () => {
  const v = runCli(['--version']);
  assert.equal(v.status, 0);
  assert.match(v.stdout, /^provecheck \d+\.\d+\.\d+\n$/);
  const h = runCli(['--help']);
  assert.equal(h.status, 0);
  assert.match(h.stdout, /USAGE/);
  assert.match(h.stdout, /--update-baseline/);
  assert.match(h.stdout, /EXIT CODES/);
});

test('init creates a starter spec that passes out of the box', (t) => {
  const dir = tmpDir(t);
  const init = runCli(['init'], { cwd: dir });
  assert.equal(init.status, 0);
  assert.match(init.stdout, /created checks\.yaml/);
  assert.ok(fs.existsSync(path.join(dir, 'checks.yaml')));

  const again = runCli(['init'], { cwd: dir });
  assert.equal(again.status, 2);
  assert.match(again.stderr, /refusing to overwrite/);

  const force = runCli(['init', '--force'], { cwd: dir });
  assert.equal(force.status, 0);

  const run = runCli([], { cwd: dir });
  assert.equal(run.status, 0);
  assert.match(run.stdout, /PASS/);
  assert.match(run.stdout, /2 passed, 0 failed/);
  assert.match(run.stdout, /PASS\n$/);
  assert.equal(/\x1b\[/.test(run.stdout), false, 'no ANSI codes when piped');

  const listed = runCli(['--list'], { cwd: dir });
  assert.equal(listed.status, 0);
  assert.match(listed.stdout, /spec-exists/);
  assert.match(listed.stdout, /file/);
});

test('missing spec exits 2 with guidance', (t) => {
  const dir = tmpDir(t);
  const r = runCli([], { cwd: dir });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /no checks file found/);
  const r2 = runCli(['nope.yaml'], { cwd: dir });
  assert.equal(r2.status, 2);
  assert.match(r2.stderr, /spec not found: nope\.yaml/);
  const r3 = runCli(['--bogus'], { cwd: dir });
  assert.equal(r3.status, 2);
  assert.match(r3.stderr, /unknown option: --bogus/);
});

test('--json is machine-readable and failures exit 1', (t) => {
  const dir = tmpDir(t);
  write(dir, 'out/data.json', JSON.stringify({ rows: 12 }));
  write(
    dir,
    'checks.yaml',
    `version: 1
checks:
  - id: rows
    type: data
    path: out/data.json
    assert:
      - { path: "$.rows", gte: 40 }
  - id: ok
    type: file
    path: out/data.json
`,
  );
  const r = runCli(['--json'], { cwd: dir });
  assert.equal(r.status, 1);
  const report = JSON.parse(r.stdout);
  assert.equal(report.tool, 'provecheck');
  assert.equal(report.ok, false);
  assert.equal(report.spec, 'checks.yaml');
  assert.equal(report.passed, 1);
  assert.equal(report.failed, 1);
  assert.equal(report.checks_total, 2);
  assert.equal(report.checks_passed, 1);
  assert.equal(report.checks_failed, 1);
  assert.equal(report.failures.length, 1);
  assert.equal(report.failures[0].check, 'rows');
  assert.match(report.failures[0].message, /\$\.rows = 12, expected >= 40/);
  const rowCheck = report.checks.find((c) => c.id === 'rows');
  assert.equal(rowCheck.ok, false);
  assert.equal(rowCheck.assertions[0].actual, '12');
  assert.equal(rowCheck.assertions[0].expected, '>= 40');
  assert.equal(typeof report.duration_ms, 'number');
});

test('terminal report shows the table, failures and a summary', (t) => {
  const dir = tmpDir(t);
  write(dir, 'out/a.txt', 'hello\nworld\n');
  write(
    dir,
    'checks.yaml',
    `version: 1
checks:
  - id: present
    type: file
    path: out/a.txt
    size: { min: 10b }
  - id: nope
    type: file
    path: out/missing.txt
  - id: bad-text
    type: text
    path: out/a.txt
    contains: "goodbye"
`,
  );
  const r = runCli([], { cwd: dir, env: { NO_COLOR: '' } });
  assert.equal(r.status, 1);
  assert.equal(/\x1b\[/.test(r.stdout), false);
  assert.match(r.stdout, /provecheck \d+\.\d+\.\d+ · checks\.yaml/);
  assert.match(r.stdout, /\n {2}PASS {2}present/);
  assert.match(r.stdout, /\n {2}FAIL {2}nope/);
  assert.match(r.stdout, /file not found: out\/missing\.txt/);
  assert.match(r.stdout, /\n {2}FAIL {2}bad-text/);
  assert.match(r.stdout, /text contains "goodbye"/);
  assert.match(r.stdout, /FAILURES/);
  assert.match(r.stdout, /2 passed, 2 failed/);
  assert.match(r.stdout, /· FAIL\n$/);

  const colored = runCli(['--color'], { cwd: dir });
  assert.match(colored.stdout, /\x1b\[/);
});

test('the terminal table aligns columns and truncates long cells', (t) => {
  const dir = tmpDir(t);
  write(dir, 'out/a.txt', 'hello\n');
  write(
    dir,
    'checks.yaml',
    `version: 1
checks:
  - id: a-very-long-check-id-that-keeps-going
    type: command
    run: node -e "console.log('x'.repeat(120))"
    stdout:
      contains: "this-is-a-very-long-string-that-will-never-be-found-in-the-output-so-it-gets-truncated-in-the-table"
`,
  );
  const r = runCli([], { cwd: dir });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /a-very-long-check-id-…/);
  assert.match(r.stdout, /FAILURES/);
});

test('invalid spec exits 2 with a pointed message', (t) => {
  const dir = tmpDir(t);
  write(
    dir,
    'checks.yaml',
    `version: 1
checks:
  - id: chart
    type: image
    path: a.png
    min_color: 12
`,
  );
  const r = runCli([], { cwd: dir });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /invalid spec:/);
  assert.match(r.stderr, /checks\[0\] \(chart\): unknown field "min_color" \(did you mean "min_colors"\?\)/);
});

test('--only filters checks, --list handles spec arguments', (t) => {
  const dir = tmpDir(t);
  write(dir, 'out/a.txt', 'aaa\n');
  write(
    dir,
    'specs/checks.yaml',
    `version: 1
cwd: ..
checks:
  - id: alpha
    type: file
    path: out/a.txt
  - id: beta
    type: file
    path: out/a.txt
  - id: alpha-two
    type: file
    path: out/missing.txt
`,
  );
  const r = runCli(['specs/checks.yaml', '--json', '--only', 'alpha*'], { cwd: dir });
  assert.equal(r.status, 1);
  const report = JSON.parse(r.stdout);
  assert.deepEqual(
    report.checks.map((c) => c.id),
    ['alpha', 'alpha-two'],
  );
  assert.equal(report.checks_total, 2);

  const exact = runCli(['specs/checks.yaml', '--json', '--only', 'beta'], { cwd: dir });
  assert.equal(exact.status, 0);
  assert.equal(JSON.parse(exact.stdout).passed, 1);

  const none = runCli(['specs/checks.yaml', '--only', 'gamma'], { cwd: dir });
  assert.equal(none.status, 2);
  assert.match(none.stderr, /no checks match --only gamma/);

  const listed = runCli(['--list', 'specs/checks.yaml'], { cwd: dir });
  assert.equal(listed.status, 0);
  assert.match(listed.stdout, /specs\/checks\.yaml/);
  assert.match(listed.stdout, /alpha-two/);
});

test('a directory argument finds checks.yaml inside it', (t) => {
  const dir = tmpDir(t);
  write(dir, 'project/out/a.txt', 'hello\n');
  write(dir, 'project/checks.yaml', 'version: 1\nchecks:\n  - { id: a, type: file, path: out/a.txt }\n');
  write(dir, 'empty/readme.txt', 'nothing here');
  const ok = runCli(['project'], { cwd: dir });
  assert.equal(ok.status, 0);
  assert.match(ok.stdout, /provecheck \d+\.\d+\.\d+ · project\/checks\.yaml/);
  const bad = runCli(['empty'], { cwd: dir });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /no checks\.yaml in empty/);
});

test('check-level errors render as ERROR rows and count as failures', (t) => {
  const dir = tmpDir(t);
  write(
    dir,
    'checks.yaml',
    `version: 1
checks:
  - id: picture
    type: image
    path: out/nope.png
    width: 10
  - id: fine
    type: text
    path: checks.yaml
    contains: "picture"
`,
  );
  const r = runCli([], { cwd: dir });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /\n {2}ERROR {2}picture/);
  assert.match(r.stdout, /file not found: out\/nope\.png/);
  assert.match(r.stdout, /1 passed, 1 failed/);

  const j = runCli(['--json'], { cwd: dir });
  const report = JSON.parse(j.stdout);
  assert.equal(report.checks[0].error, 'file not found: out/nope.png');
  assert.equal(report.checks[0].assertions.length, 0);
  assert.equal(report.failures[0].assertion, null);
  assert.equal(report.checks_passed, 1);
  assert.equal(report.checks_failed, 1);
});

test('--update-baseline works end to end', async (t) => {
  const dir = tmpDir(t);
  await writePng(path.join(dir, 'out/hero.png'), 120, 80, stripes);
  write(
    dir,
    'checks.yaml',
    `version: 1
checks:
  - id: hero
    type: image
    path: out/hero.png
    min_colors: 4
    diff: { max_diff: 0.01 }
`,
  );
  const first = runCli([], { cwd: dir });
  assert.equal(first.status, 1);
  assert.match(first.stdout, /baseline missing: baselines\/hero\.png/);

  const update = runCli(['--update-baseline'], { cwd: dir });
  assert.equal(update.status, 0);
  assert.match(update.stdout, /baseline updated/);
  assert.ok(fs.existsSync(path.join(dir, 'baselines/hero.png')));

  const second = runCli([], { cwd: dir });
  assert.equal(second.status, 0);
  assert.match(second.stdout, /0\.00% \(0 of 9600 px\)/);
});

test('skills install, list, print', (t) => {
  const dir = tmpDir(t);
  const r = runCli(['skills', 'install', '--project'], { cwd: dir });
  assert.equal(r.status, 0);
  const claude = path.join(dir, '.claude/skills/provecheck/SKILL.md');
  const agents = path.join(dir, '.agents/skills/provecheck/SKILL.md');
  assert.ok(fs.existsSync(claude));
  assert.ok(fs.existsSync(agents));
  const text = fs.readFileSync(claude, 'utf8');
  assert.match(text, /^---\nname: provecheck\ndescription: "Prove work with numbers/);
  assert.match(text, /provecheck --json/);
  assert.equal(text.includes('\r'), false, 'installed SKILL.md must use LF line endings on every platform');
  assert.equal(runCli(['skills', 'print'], { cwd: dir }).stdout.includes('\r'), false);

  const custom = runCli(['skills', 'install', '--dir', 'my-skills'], { cwd: dir });
  assert.equal(custom.status, 0);
  assert.ok(fs.existsSync(path.join(dir, 'my-skills/provecheck/SKILL.md')));

  const opencode = runCli(['skills', 'install', '--project', '--host', 'opencode'], { cwd: dir });
  assert.equal(opencode.status, 0);
  assert.ok(fs.existsSync(path.join(dir, '.opencode/skills/provecheck/SKILL.md')));

  const alias = runCli(['skills', 'install', '--project', '--host', 'codex'], { cwd: dir });
  assert.equal(alias.status, 0);
  assert.match(alias.stdout, /agents/);

  const bad = runCli(['skills', 'install', '--project', '--host', 'not-a-host'], { cwd: dir });
  assert.equal(bad.status, 2);
  assert.match(bad.stderr, /unknown host "not-a-host"/);

  const list = runCli(['skills', 'list', '--project'], { cwd: dir });
  assert.equal(list.status, 0);
  assert.match(list.stdout, /claude/);
  assert.match(list.stdout, /agents/);
  assert.match(list.stdout, /opencode/);
  assert.match(list.stdout, /\.claude/);

  const printed = runCli(['skills', 'print'], { cwd: dir });
  assert.equal(printed.status, 0);
  assert.match(printed.stdout, /^---\nname: provecheck/);

  const badSub = runCli(['skills', 'nonsense'], { cwd: dir });
  assert.equal(badSub.status, 2);
});

test('video checks report a helpful error when ffmpeg cannot be found', (t) => {
  const dir = tmpDir(t);
  write(dir, 'out/clip.mp4', 'not really a video');
  write(
    dir,
    'checks.yaml',
    `version: 1
checks:
  - id: clip
    type: video
    path: out/clip.mp4
    duration: { min: 1 }
`,
  );
  const r = runCli(['--json'], { cwd: dir, env: { PROVECHECK_FFMPEG: 'definitely-not-ffmpeg-xyz' } });
  assert.equal(r.status, 1);
  const report = JSON.parse(r.stdout);
  assert.equal(report.ok, false);
  assert.match(report.checks[0].error, /ffmpeg not found/);
  assert.match(report.checks[0].error, /PROVECHECK_FFMPEG/);
});
