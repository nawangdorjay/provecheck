import * as c from './lib/color.js';

export function formatDuration(ms) {
  if (ms < 1000) return `${Math.max(0, Math.round(ms))}ms`;
  return `${(ms / 1000).toFixed(1)}s`;
}

function padCell(s, width) {
  const str = String(s);
  const t = str.length > width ? str.slice(0, Math.max(0, width - 1)) + '…' : str;
  return t.padEnd(width);
}

export function renderTerminal(report, { specLabel } = {}) {
  const lines = [];
  lines.push(c.dim(`provecheck ${report.version} · ${specLabel || report.spec}`));
  lines.push('');

  const rows = [];
  for (const chk of report.checks) {
    if (chk.error) {
      rows.push({ status: 'ERROR', check: chk.id, assertion: 'check error', actual: chk.error, expected: '', ok: false });
      continue;
    }
    for (const a of chk.assertions) {
      rows.push({
        status: a.ok ? 'PASS' : 'FAIL',
        check: chk.id,
        assertion: a.name,
        actual: a.actual,
        expected: a.expected,
        ok: a.ok,
      });
    }
  }

  const wCheck = Math.min(22, Math.max(5, ...rows.map((r) => r.check.length)));
  const wAssert = Math.min(34, Math.max(9, ...rows.map((r) => r.assertion.length)));
  const wActual = Math.min(32, Math.max(6, ...rows.map((r) => r.actual.length)));

  for (const r of rows) {
    const status = r.ok ? c.green('PASS') : c.red(r.status === 'ERROR' ? 'ERROR' : 'FAIL');
    const statusCell = status + ' '.repeat(Math.max(0, 4 - r.status.length));
    const line = `  ${statusCell}  ${padCell(r.check, wCheck)}  ${padCell(r.assertion, wAssert)}  ${c.dim(padCell(r.actual, wActual))}  ${r.expected}`;
    lines.push(line.replace(/\s+$/, ''));
  }

  lines.push('');
  if (report.failures.length) {
    lines.push(c.bold('FAILURES'));
    for (const f of report.failures) {
      lines.push(`  ${c.red('✗')} ${c.bold(f.check)}  ${f.message}`);
    }
    lines.push('');
  }
  const summary = `${report.passed} passed, ${report.failed} failed · ${formatDuration(report.duration_ms)}`;
  lines.push(`${summary} · ${report.ok ? c.green(c.bold('PASS')) : c.red(c.bold('FAIL'))}`);
  return lines.join('\n') + '\n';
}
