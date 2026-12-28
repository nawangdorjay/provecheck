import { spawn } from 'node:child_process';
import path from 'node:path';
import { pass, fail, textSnippet } from './results.js';
import { textRuleAssertions } from './text-rules.js';

function killTree(child) {
  return new Promise((resolve) => {
    let settled = false;
    let timer = null;
    const done = () => {
      if (settled) return;
      settled = true;
      if (timer) clearTimeout(timer);
      resolve();
    };
    try {
      if (process.platform === 'win32' && child.pid) {
        const tk = spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], {
          windowsHide: true,
          stdio: 'ignore',
        });
        tk.on('close', done);
        tk.on('error', () => {
          try {
            child.kill();
          } catch {
            /* ignore */
          }
          done();
        });
        timer = setTimeout(done, 3000);
      } else {
        if (child.exitCode !== null || child.signalCode !== null) return done();
        child.once('close', done);
        try {
          child.kill('SIGKILL');
        } catch {
          /* ignore */
        }
        timer = setTimeout(done, 2000);
      }
    } catch {
      done();
    }
  });
}

export async function run(check, ctx) {
  const cwd = check.cwd ? path.resolve(ctx.baseDir, check.cwd) : ctx.baseDir;
  const env = { ...process.env, ...(check.env || {}) };
  const timeoutMs = (check.timeout ?? 120) * 1000;
  const useShell = typeof check.run === 'string';

  const res = await new Promise((resolve) => {
    let child;
    try {
      child = useShell
        ? spawn(check.run, { cwd, env, shell: true, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
        : spawn(check.argv[0], check.argv.slice(1), {
            cwd,
            env,
            windowsHide: true,
            stdio: ['ignore', 'pipe', 'pipe'],
          });
    } catch (err) {
      resolve({ spawnError: err, stdout: '', stderr: '', code: null, timedOut: false });
      return;
    }
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let settled = false;
    const finish = (r) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ stdout, stderr, timedOut, ...r });
    };
    const timer = setTimeout(async () => {
      timedOut = true;
      await killTree(child);
      finish({ code: null, spawnError: null });
    }, timeoutMs);
    child.stdout.on('data', (d) => {
      stdout += d.toString('utf8');
    });
    child.stderr.on('data', (d) => {
      stderr += d.toString('utf8');
    });
    child.on('error', (err) => finish({ code: null, spawnError: err }));
    child.on('close', (code) => finish({ code, spawnError: null }));
  });

  if (res.spawnError) {
    return { assertions: [], error: `failed to start command: ${res.spawnError.message}` };
  }
  if (res.timedOut) {
    return { assertions: [], error: `command timed out after ${check.timeout ?? 120}s` };
  }

  const assertions = [];
  const expectedCode = check.exit_code ?? 0;
  if (res.code === expectedCode) {
    assertions.push(pass('exit_code', res.code));
  } else {
    const hint = res.stderr.trim() ? ` (stderr: "${textSnippet(res.stderr, 200)}")` : '';
    assertions.push(
      fail('exit_code', res.code, expectedCode, `exit_code = ${res.code}, expected ${expectedCode}${hint}`),
    );
  }
  if (check.stdout) assertions.push(...textRuleAssertions(res.stdout, check.stdout, 'stdout'));
  if (check.stderr) assertions.push(...textRuleAssertions(res.stderr, check.stderr, 'stderr'));
  return { assertions };
}
