# Changelog

## 0.1.0 — 2026-12-29

First release.

- `provecheck` CLI: runs a declarative `checks.yaml`, prints a numeric PASS/FAIL table with
  actual vs expected values, writes a `--json` report, exits `1` on any failure and `2` on
  usage/spec errors.
- Seven check types: `file`, `text`, `command`, `data` (JSON/YAML), `image` (dimensions,
  quantized distinct colors, mean luma, regions, baseline diff), `video` (duration, frame
  samples, motion) and `pdf` (pages, text, per-page text).
- Strict spec validation with typo suggestions (`min_color` → `min_colors`).
- `--update-baseline` for intended image changes, `--only` id patterns for fast iteration,
  `--list`, and `init` with a starter spec that passes out of the box.
- Agent skill `skills/provecheck/SKILL.md` plus `provecheck skills install|list|print`, covering
  Claude Code, Codex, Cursor, Gemini CLI, GitHub Copilot and OpenCode.
- Claude Code plugin manifests and a composite GitHub Action (`action.yml`).
- Three runnable demos (`examples/chart-export`, `examples/migration`, `examples/video-qc`) and
  `npm run demo`, which dogfoods the CLI on the demos in both broken and fixed states.
- Docs: `README.md`, `README.zh-CN.md`, `docs/spec.md`, `docs/known-limitations.md`.
- Requires Node.js 22+ (PDF.js via `unpdf` needs global `Iterator` helpers).
- Skill listed in [`sickn33/agentic-awesome-skills`](https://github.com/sickn33/agentic-awesome-skills)
  (merged 2026-12-31 via PR #3817, consolidated in #3826; catalog entry `provecheck`, category `testing`).
- Distributed from GitHub while the npm registry release is pending: `npx github:nawangdorjay/provecheck`,
  `npm install -g git+https://github.com/nawangdorjay/provecheck.git`, or the `provecheck-0.1.0.tgz`
  asset on the `v0.1.0` GitHub release. `.github/workflows/publish.yml` publishes future `v*` tags
  with npm trusted publishing (OIDC) once `NPM_PUBLISH_ENABLED=true` is set.
