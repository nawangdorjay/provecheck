import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const SKILL_NAME = 'provecheck';
const home = os.homedir();

export function skillDir() {
  return path.resolve(__dirname, '..', 'skills', SKILL_NAME);
}

const LF = (text) => text.replace(/\r\n?/g, '\n');

export function readSkill() {
  return LF(fs.readFileSync(path.join(skillDir(), 'SKILL.md'), 'utf8'));
}

/**
 * Verified skill discovery paths (official docs, Oct 2026):
 * - Claude Code: ~/.claude/skills  | .claude/skills
 * - Codex:       ~/.agents/skills  | .agents/skills
 * - Cursor:      ~/.agents/skills, ~/.cursor/skills
 * - Copilot:     ~/.agents/skills
 * - Gemini CLI:  ~/.agents/skills
 * - OpenCode:    ~/.agents/skills, ~/.config/opencode/skills
 */
export const HOSTS = {
  claude: {
    label: 'Claude Code',
    global: [path.join(home, '.claude', 'skills')],
    project: [path.join('.claude', 'skills')],
  },
  agents: {
    label: 'Codex, Cursor, Gemini CLI, Copilot, OpenCode (shared ~/.agents/skills)',
    global: [path.join(home, '.agents', 'skills')],
    project: [path.join('.agents', 'skills')],
  },
  opencode: {
    label: 'OpenCode (own config dir)',
    global: [path.join(home, '.config', 'opencode', 'skills')],
    project: [path.join('.opencode', 'skills')],
  },
};

const ALIASES = {
  'claude-code': 'claude',
  claudecode: 'claude',
  codex: 'agents',
  cursor: 'agents',
  gemini: 'agents',
  'gemini-cli': 'agents',
  copilot: 'agents',
  'github-copilot': 'agents',
  droid: 'agents',
  antigravity: 'agents',
};

export const ALL_HOSTS = ['claude', 'agents'];

export function resolveHosts(hostArg) {
  if (!hostArg || hostArg === 'all') return ALL_HOSTS.slice();
  const out = [];
  for (const raw of String(hostArg).split(',')) {
    const key = raw.trim().toLowerCase();
    if (!key) continue;
    if (key === 'all') {
      for (const h of ALL_HOSTS) if (!out.includes(h)) out.push(h);
      continue;
    }
    const resolved = ALIASES[key] || key;
    if (!HOSTS[resolved]) {
      throw new Error(
        `unknown host "${raw.trim()}" (known: ${Object.keys(HOSTS).join(', ')}; aliases: codex, cursor, gemini, copilot, claude-code)`,
      );
    }
    if (!out.includes(resolved)) out.push(resolved);
  }
  if (out.length === 0) throw new Error('no hosts given');
  return out;
}

function targetFor(host, project, cwd) {
  if (project) return path.resolve(cwd, host.project[0]);
  return host.global[0];
}

export function listHostTargets({ project = false, cwd = process.cwd() } = {}) {
  const rows = [];
  for (const [key, host] of Object.entries(HOSTS)) {
    const base = targetFor(host, project, cwd);
    rows.push({
      host: key,
      label: host.label,
      file: path.join(base, SKILL_NAME, 'SKILL.md'),
    });
  }
  return rows;
}

export function installSkills({ hosts = [], project = false, dir = null, cwd = process.cwd() } = {}) {
  const src = skillDir();
  const files = fs
    .readdirSync(src, { withFileTypes: true })
    .filter((d) => d.isFile())
    .map((d) => d.name);
  const dests = [];
  if (dir) {
    const base = path.resolve(cwd, dir);
    dests.push({ host: 'custom', file: path.join(base, SKILL_NAME, 'SKILL.md') });
  } else {
    for (const h of hosts) {
      const base = targetFor(HOSTS[h], project, cwd);
      dests.push({ host: h, file: path.join(base, SKILL_NAME, 'SKILL.md') });
    }
  }
  for (const d of dests) {
    const destDir = path.dirname(d.file);
    fs.mkdirSync(destDir, { recursive: true });
    for (const f of files) {
      // Write LF line endings on every platform: SKILL.md parsers expect Unix newlines,
      // and a Windows git checkout may have handed us CRLF.
      fs.writeFileSync(path.join(destDir, f), LF(fs.readFileSync(path.join(src, f), 'utf8')));
    }
  }
  return dests;
}
