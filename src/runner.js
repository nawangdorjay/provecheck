import { getCheckModule } from './checks/index.js';

export function matchOnly(id, patterns) {
  if (!patterns || patterns.length === 0) return true;
  return patterns.some((p) => {
    if (p.includes('*')) {
      const body = p
        .split('*')
        .map((s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
        .join('.*');
      return new RegExp(`^${body}$`).test(id);
    }
    return id === p;
  });
}

/**
 * Run every (matching) check and return the raw report fields.
 * A check passes only when it has no error and every assertion passed.
 */
export async function runSpec(spec, { updateBaseline = false, only = null } = {}) {
  const checks =
    only && only.length ? spec.checks.filter((c) => matchOnly(c.id, only)) : spec.checks;
  const started = Date.now();
  const results = [];

  for (const check of checks) {
    const t0 = Date.now();
    let res;
    try {
      const mod = getCheckModule(check.type);
      const out = await mod.run(check, { baseDir: spec.baseDir, updateBaseline });
      const assertions = out.assertions || [];
      const error = out.error || (assertions.length === 0 ? 'check produced no assertions' : null);
      const ok = !error && assertions.length > 0 && assertions.every((a) => a.ok);
      res = { id: check.id, type: check.type, ok, duration_ms: Date.now() - t0, error, assertions };
    } catch (err) {
      res = {
        id: check.id,
        type: check.type,
        ok: false,
        duration_ms: Date.now() - t0,
        error: err && err.message ? err.message : String(err),
        assertions: [],
      };
    }
    results.push(res);
  }

  const failures = [];
  let passed = 0;
  let assertionFailed = 0;
  for (const r of results) {
    if (r.error) failures.push({ check: r.id, assertion: null, message: r.error });
    for (const a of r.assertions) {
      if (a.ok) passed++;
      else {
        assertionFailed++;
        failures.push({ check: r.id, assertion: a.name, message: a.message });
      }
    }
  }

  return {
    ok: results.every((r) => r.ok),
    checks_total: results.length,
    checks_passed: results.filter((r) => r.ok).length,
    checks_failed: results.filter((r) => !r.ok).length,
    passed,
    failed: assertionFailed + results.filter((r) => r.error).length,
    duration_ms: Date.now() - started,
    failures,
    checks: results,
  };
}
