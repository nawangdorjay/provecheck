import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { findSpec, loadSpec, SpecError } from './spec.js';
import { runSpec, matchOnly } from './runner.js';
import { renderTerminal } from './report.js';
import { setColor, bold, dim, red, green } from './lib/color.js';
import { readSkill, installSkills, resolveHosts, listHostTargets } from './skills.js';
import { starterSpec } from './starter.js';
import { nodeVersionError } from './lib/node-version.js';

const require = createRequire(import.meta.url);
const pkg = require('../package.json');
const VERSION = pkg.version;

function helpText() {
  return `provecheck ${VERSION} — agents say "done". Make them prove it.

USAGE
  provecheck [spec] [options]        run checks (default spec: ./checks.yaml)
  provecheck --list [spec]           list checks without running them
  provecheck init [file]             write a starter checks file (default: checks.yaml)
  provecheck skills install [opts]   install the agent skill (SKILL.md) for your agents
  provecheck skills list             show where the skill gets installed
  provecheck skills print            print SKILL.md to stdout

RUN OPTIONS
  --json               print the report as JSON (for agents and CI)
  --update-baseline    rewrite image baselines instead of comparing against them
  --only <patterns>    run only checks whose id matches (comma separated, * wildcard)
  --no-color           disable ANSI colors
  -h, --help           show this help
  -V, --version        show version

SKILL OPTIONS
  --host <list>        claude, agents (Codex/Cursor/Gemini CLI/Copilot/OpenCode),
                       opencode, or all (default: all)
  --project            install into ./.claude or ./.agents instead of your home directory
  --dir <path>         install into a custom skills directory

CHECK TYPES
  command  run a command; assert exit code, stdout / stderr
  file     exists, size, sha256
  text     lines, bytes, contains / matches
  data     JSON / YAML assertions on a path ($.rows, items[0].id, ...)
  image    dimensions, distinct colors, luma, regions, baseline diff
  video    duration, frame checks, motion (needs ffmpeg or ffmpeg-static)
  pdf      page count, text, per-page text

EXIT CODES
  0 all checks passed   1 at least one check failed   2 usage or spec error

Docs: https://github.com/nawangdorjay/provecheck
`;
}

function parseArgs(argv) {
  const opts = {
    json: false,
    updateBaseline: false,
    only: null,
    color: undefined,
    help: false,
    version: false,
    list: false,
    force: false,
    project: false,
    host: null,
    dir: null,
  };
  const positionals = [];
  let i = 0;
  while (i < argv.length) {
    const a = argv[i++];
    if (a === '--') {
      positionals.push(...argv.slice(i));
      break;
    }
    if (a === '-h' || a === '--help') opts.help = true;
    else if (a === '-V' || a === '-v' || a === '--version') opts.version = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--update-baseline') opts.updateBaseline = true;
    else if (a === '--no-color') opts.color = false;
    else if (a === '--color') opts.color = true;
    else if (a === '--list') opts.list = true;
    else if (a === '--force') opts.force = true;
    else if (a === '--project') opts.project = true;
    else if (a === '--only' || a.startsWith('--only=')) {
      const v = a === '--only' ? argv[i++] : a.slice('--only='.length);
      if (!v) return { error: '--only needs a value (e.g. --only "chart-*")' };
      opts.only = v.split(',').map((s) => s.trim()).filter(Boolean);
      if (opts.only.length === 0) return { error: '--only needs at least one pattern' };
    } else if (a === '--host' || a.startsWith('--host=')) {
      const v = a === '--host' ? argv[i++] : a.slice('--host='.length);
      if (!v) return { error: '--host needs a value (e.g. --host claude,agents)' };
      opts.host = v;
    } else if (a === '--dir' || a.startsWith('--dir=')) {
      const v = a === '--dir' ? argv[i++] : a.slice('--dir='.length);
      if (!v) return { error: '--dir needs a path' };
      opts.dir = v;
    } else if (a.startsWith('-') && a !== '-') {
      return { error: `unknown option: ${a}` };
    } else {
      positionals.push(a);
    }
  }
  return { opts, positionals };
}

function displayPath(p) {
  const rel = path.relative(process.cwd(), p);
  const shown = !rel || rel.startsWith('..') || path.isAbsolute(rel) ? p : rel;
  return shown.split(path.sep).join('/');
}

function cmdInit(args, opts, io) {
  const target = path.resolve(args[0] || 'checks.yaml');
  if (fs.existsSync(target) && !opts.force) {
    io.stderr.write(red(`refusing to overwrite ${displayPath(target)}`) + ' (use --force to overwrite)\n');
    return 2;
  }
  fs.mkdirSync(path.dirname(target), { recursive: true });
  fs.writeFileSync(target, starterSpec());
  io.stdout.write(green('created ') + displayPath(target) + '\n');
  io.stdout.write(dim('next: edit it, then run "provecheck" (or: npx github:nawangdorjay/provecheck)') + '\n');
  return 0;
}

function cmdSkills(args, opts, io) {
  const sub = args[0] || 'install';
  if (sub === 'print') {
    io.stdout.write(readSkill());
    return 0;
  }
  if (sub === 'list') {
    const scope = opts.project ? 'project' : 'global';
    io.stdout.write(bold(`provecheck skill locations (${scope})`) + '\n');
    for (const row of listHostTargets({ project: !!opts.project })) {
      io.stdout.write(`  ${row.host.padEnd(9)} ${row.file}\n`);
    }
    io.stdout.write(dim('\ninstall: provecheck skills install [--host claude,agents,opencode] [--project] [--dir <skills-dir>]\n'));
    return 0;
  }
  if (sub !== 'install') {
    io.stderr.write(red(`unknown skills command "${sub}"`) + '\n' + dim('use: provecheck skills install|list|print\n'));
    return 2;
  }
  let hosts = [];
  if (!opts.dir) {
    try {
      hosts = resolveHosts(opts.host);
    } catch (err) {
      io.stderr.write(red(err.message) + '\n');
      return 2;
    }
  }
  const dests = installSkills({ hosts, project: !!opts.project, dir: opts.dir || null });
  io.stdout.write(green('installed skill "provecheck"') + '\n');
  for (const d of dests) io.stdout.write(`  ${d.host.padEnd(9)} ${d.file}\n`);
  io.stdout.write(
    dim('\nYour agent now knows how to write checks and prove its work.\nAsk it: "use provecheck to prove your work"\n'),
  );
  return 0;
}

async function cmdRun(positionals, opts, io) {
  const specArg = positionals[0];
  let specPath;
  if (specArg) {
    specPath = path.resolve(specArg);
    if (!fs.existsSync(specPath)) {
      io.stderr.write(red(`spec not found: ${specArg}`) + '\n');
      return 2;
    }
    if (fs.statSync(specPath).isDirectory()) {
      const found = findSpec(specPath);
      if (!found) {
        io.stderr.write(red(`no checks.yaml in ${specArg}`) + '\n');
        return 2;
      }
      specPath = found;
    }
  } else {
    specPath = findSpec(process.cwd());
    if (!specPath) {
      io.stderr.write(red('no checks file found') + ' — looked for checks.yaml in ' + displayPath(process.cwd()) + '\n');
      io.stderr.write('run "provecheck init" to create one, or pass a spec: provecheck path/to/checks.yaml\n');
      return 2;
    }
  }

  let spec;
  try {
    spec = loadSpec(specPath);
  } catch (err) {
    if (err instanceof SpecError) {
      io.stderr.write(
        red('invalid spec:') + '\n' + err.message.split('\n').map((l) => '  ' + l).join('\n') + '\n',
      );
      return 2;
    }
    throw err;
  }

  const label = displayPath(specPath);

  if (opts.list) {
    io.stdout.write(bold(label) + dim(` — ${spec.checks.length} check${spec.checks.length === 1 ? '' : 's'}`) + '\n');
    const w = Math.max(...spec.checks.map((c) => c.id.length));
    for (const c of spec.checks) io.stdout.write(`  ${c.id.padEnd(w)}  ${dim(c.type)}\n`);
    return 0;
  }

  if (opts.only) {
    const matched = spec.checks.filter((c) => matchOnly(c.id, opts.only));
    if (matched.length === 0) {
      io.stderr.write(red(`no checks match --only ${opts.only.join(',')}`) + '\n');
      return 2;
    }
  }

  const res = await runSpec(spec, { updateBaseline: !!opts.updateBaseline, only: opts.only });
  const report = {
    tool: 'provecheck',
    version: VERSION,
    spec: label,
    ok: res.ok,
    checks_total: res.checks_total,
    checks_passed: res.checks_passed,
    checks_failed: res.checks_failed,
    passed: res.passed,
    failed: res.failed,
    duration_ms: res.duration_ms,
    failures: res.failures,
    checks: res.checks,
  };

  if (opts.json) io.stdout.write(JSON.stringify(report, null, 2) + '\n');
  else io.stdout.write(renderTerminal(report, { specLabel: label }));
  return report.ok ? 0 : 1;
}

export async function main(argv, io = { stdout: process.stdout, stderr: process.stderr }) {
  const versionErr = nodeVersionError();
  if (versionErr) {
    io.stderr.write(`provecheck: ${versionErr}\n`);
    return 2;
  }
  const parsed = parseArgs(argv);
  if (parsed.error) {
    io.stderr.write(red('provecheck: ') + parsed.error + '\n' + dim('Run "provecheck --help" for usage.') + '\n');
    return 2;
  }
  const { opts, positionals } = parsed;
  if (opts.color === false) setColor(false);
  else if (opts.color === true) setColor(true);

  if (opts.version) {
    io.stdout.write(`provecheck ${VERSION}\n`);
    return 0;
  }
  const cmd = positionals[0];
  if (opts.help || cmd === 'help') {
    io.stdout.write(helpText());
    return 0;
  }
  if (cmd === 'init') return cmdInit(positionals.slice(1), opts, io);
  if (cmd === 'skills') return cmdSkills(positionals.slice(1), opts, io);
  return cmdRun(positionals, opts, io);
}
