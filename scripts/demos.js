#!/usr/bin/env node
// Dogfood: runs every demo in both states (broken and fixed) and asserts that
// provecheck reports FAIL on the broken artifacts and PASS on the fixed ones.
// CI runs this on Linux, macOS and Windows.
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const bin = path.join(root, 'bin', 'provecheck.js');
const examples = path.join(root, 'examples');

let failures = 0;

function node(args, cwd, env = {}) {
  return spawnSync(process.execPath, args, {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, NO_COLOR: '1', ...env },
    timeout: 120000,
  });
}

function check(label, cond, detail = '') {
  if (cond) {
    console.log(`  ok   ${label}`);
  } else {
    failures++;
    console.log(`  FAIL ${label}${detail ? `\n       ${detail}` : ''}`);
  }
}

function prove(cwd, env = {}) {
  const res = node([bin, '--json'], cwd, env);
  let report = null;
  try {
    report = JSON.parse(res.stdout);
  } catch {
    /* handled by caller */
  }
  return { status: res.status, report, stderr: res.stderr };
}

// --- Demo 1: chart export ---------------------------------------------------
{
  console.log('demo 1: chart-export');
  const cwd = path.join(examples, 'chart-export');
  node(['make.mjs', '--broken'], cwd);
  let r = prove(cwd);
  check('broken export -> exit 1', r.status === 1);
  check('broken export -> ok:false', r.report && r.report.ok === false);
  check('broken export -> many failures', r.report && r.report.failed >= 5, r.report ? JSON.stringify(r.report.failures) : r.stderr);
  check('broken export -> failure mentions min_colors', r.report && r.report.failures.some((f) => /min_colors/.test(f.message)));

  node(['make.mjs'], cwd);
  r = prove(cwd);
  check('fixed export -> exit 0', r.status === 0, r.stderr);
  check('fixed export -> ok:true', r.report && r.report.ok === true);
  check('fixed export -> 9 passed', r.report && r.report.passed === 9 && r.report.failed === 0, JSON.stringify(r.report && r.report.failures));
}

// --- Demo 2: migration ------------------------------------------------------
{
  console.log('demo 2: migration');
  const cwd = path.join(examples, 'migration');
  let r = prove(cwd, { MIGRATE_BROKEN: '1' });
  check('broken migration -> exit 1', r.status === 1);
  check('broken migration -> ok:false', r.report && r.report.ok === false);
  check('broken migration -> 12 failed', r.report && r.report.failed === 12, r.report ? String(r.report.failed) : r.stderr);
  check('broken migration -> $.rows = 12', r.report && r.report.failures.some((f) => /\$\.rows = 12, expected equals 48/.test(f.message)));

  r = prove(cwd);
  check('fixed migration -> exit 0', r.status === 0, r.stderr);
  check('fixed migration -> 18 passed', r.report && r.report.passed === 18 && r.report.failed === 0, JSON.stringify(r.report && r.report.failures));
}

// --- Demo 3: video QC -------------------------------------------------------
{
  console.log('demo 3: video-qc');
  const cwd = path.join(examples, 'video-qc');
  let made = node(['make.mjs', '--broken'], cwd);
  check('broken video generated', made.status === 0, made.stderr);
  let r = prove(cwd);
  check('frozen video -> exit 1', r.status === 1);
  check('frozen video -> ok:false', r.report && r.report.ok === false);
  check('frozen video -> only motion fails', r.report && r.report.failed === 1 && r.report.failures[0].assertion === 'motion', r.report ? JSON.stringify(r.report.failures) : r.stderr);

  made = node(['make.mjs'], cwd);
  check('fixed video generated', made.status === 0, made.stderr);
  r = prove(cwd);
  check('animated video -> exit 0', r.status === 0, r.stderr);
  check('animated video -> 7 passed', r.report && r.report.passed === 7 && r.report.failed === 0, JSON.stringify(r.report && r.report.failures));
}

console.log(failures === 0 ? '\nall demos behaved as expected' : `\n${failures} demo assertion(s) FAILED`);
process.exitCode = failures === 0 ? 0 : 1;
