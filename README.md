# provecheck

**Agents say "done". Make them prove it — with numbers, not vibes.**

[![release](https://img.shields.io/github/v/release/nawangdorjay/provecheck.svg)](https://github.com/nawangdorjay/provecheck/releases/latest)
[![CI](https://github.com/nawangdorjay/provecheck/actions/workflows/ci.yml/badge.svg)](https://github.com/nawangdorjay/provecheck/actions/workflows/ci.yml)
[![node](https://img.shields.io/badge/node-%3E%3D22-3c873a.svg)](https://nodejs.org)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![skill](https://img.shields.io/badge/agent%20skill-Claude%20Code%20%C2%B7%20Codex%20%C2%B7%20Cursor%20%C2%B7%20Gemini%20CLI%20%C2%B7%20OpenCode-8957e5.svg)](#use-it-with-your-coding-agent)
[![listed in agentic-awesome-skills](https://img.shields.io/badge/listed%20in-agentic--awesome--skills-1f6feb.svg)](https://github.com/sickn33/agentic-awesome-skills)

![provecheck before and after](docs/hero.png)

Your agent says it exported the chart. The file is **409 bytes** and 160×84.
It says the migration succeeded. **36 of 48 rows** didn't make it.
It says the video rendered. **Every frame is identical.**

Tests check your code. `provecheck` checks the thing the user actually receives — the image,
the video, the PDF, the JSON, the file, the command output — against thresholds written before
anyone could squint at it. Every FAIL shows the **actual number** and the **expected number**,
and the exit code stays `1` until they agree.

- **One CLI, seven artifact types** — images, video, PDFs, JSON/YAML, text, files, commands
- **Declarative** — one `checks.yaml`; no browser, no API key, no server, nothing to host
- **Agent-native** — ships a skill (`SKILL.md`) that teaches Claude Code / Codex / Cursor /
  Gemini CLI / Copilot / OpenCode to write checks, fix failures, and show the PASS table as proof
- **CI-native** — documents pass/fail, `--json` report, baselines via `--update-baseline`

> **Install from GitHub** (an npm registry release is pending):
> ```bash
> npm install -g git+https://github.com/nawangdorjay/provecheck.git
> ```
> That puts `provecheck` on your PATH, so every command below works as written. Without installing,
> replace `provecheck` with `npx github:nawangdorjay/provecheck` (pin a release with
> `npx github:nawangdorjay/provecheck#v0.1.0`).

## Quickstart

```bash
npm install -g git+https://github.com/nawangdorjay/provecheck.git   # once; or prefix with npx github:…
provecheck init        # writes a starter checks.yaml
provecheck             # runs it: 2 passed, 0 failed · PASS
```

Add a few checks for whatever your agent produces, then run `provecheck`:

```yaml
version: 1
checks:
  - id: export-size
    type: file
    path: dist/chart.png
    size: { min: 10kb, max: 2mb }

  - id: chart-looks-real
    type: image
    path: dist/chart.png
    width: 1200
    height: 630
    min_colors: 24                 # a blank canvas has 1
    luma: { min: 0.05, max: 0.55 }
    regions:
      - name: plot
        box: [0.06, 0.22, 0.88, 0.66]   # x, y, w, h as fractions of the image
        min_colors: 16
    diff:
      baseline: baselines/chart.png
      max_diff: 0.02               # at most 2% of pixels may change

  - id: data-exported
    type: data
    path: dist/report.json
    assert:
      - path: "$.rows"
        gte: 48
      - path: "$.items"
        length: 48
      - path: "$.items[0].email"
        matches: "^[^@]+@[^@]+\\.[a-z]{2,}$"
      - path: "$.errors"
        equals: 0

  - id: cli-says-so
    type: command
    run: node scripts/migrate.mjs
    exit_code: 0
    stdout:
      contains: ["Migrated 48 rows"]
      not_contains: ["Done.", "ERROR"]
```

Every failure names the field and both numbers:

```
  PASS  chart-file      exists           present           present
  FAIL  chart-file      size             409 B             10 KB..2 MB
  FAIL  chart-rendered  min_colors       6                 >= 24
  FAIL  chart-rendered  plot.min_colors  6                 >= 16
  FAIL  data-exported   $.items          12                length 48

FAILURES
  ✗ chart-file  size = 409 B, expected 10 KB..2 MB
  ✗ chart-rendered  min_colors = 6, expected >= 24 (only 6 distinct colors found)
  ✗ data-exported  $.items = 12, expected length 48

1 passed, 4 failed · 18ms · FAIL
```

Full field reference: [docs/spec.md](docs/spec.md).

## Use it with your coding agent

```bash
provecheck skills install      # or, without a global install: npx github:nawangdorjay/provecheck skills install
```

This copies the `provecheck` skill into the directories your agents already read:

| Agent | Installed to |
|---|---|
| Claude Code | `~/.claude/skills/provecheck/SKILL.md` |
| Codex, Cursor, Gemini CLI, GitHub Copilot, OpenCode | `~/.agents/skills/provecheck/SKILL.md` |
| OpenCode (own config dir, optional) | `provecheck skills install --host opencode` |

`--project` installs into `.claude/skills` and `.agents/skills` in the current repo instead of
your home directory; `--dir <path>` writes to anywhere else. `provecheck skills list` shows
every target path. (Verified against vendor docs for Claude Code, Codex, Cursor, Copilot,
Gemini CLI and OpenCode.)

The skill is also listed in [`sickn33/agentic-awesome-skills`](https://github.com/sickn33/agentic-awesome-skills)
(56k★, 4,000+ skills) as `provecheck` in the `testing` category.

**Claude Code plugin:**

```bash
claude plugin marketplace add nawangdorjay/provecheck
claude plugin install provecheck@provecheck
```

Then just ask your agent:

> Build the chart export and **prove it with provecheck**.

The skill teaches the loop — write checks first, do the work, run `provecheck`, read the
failures, fix the artifact, repeat until exit 0 — and one non-negotiable rule:
**never weaken a check to make it pass.** Fix the artifact, not the threshold.

## What it checks

| Type | Assert on |
|---|---|
| `file` | exists / absent, `size` (`min` / `max` in `kb`, `mb`, bytes), `sha256` |
| `image` | `width`, `height`, `min_colors` / `max_colors` (quantized), `luma`, `regions`, `diff` vs baseline |
| `video` | `duration`, per-timestamp `frames` (colors + luma), `motion` between two timestamps |
| `data` | JSON / YAML paths: `equals`, `not_equals`, `gt`, `gte`, `lt`, `lte`, `contains`, `not_contains`, `matches`, `exists`, `type`, `length`, `in` |
| `text` | `lines`, `bytes`, `contains`, `not_contains`, `matches`, `not_matches` |
| `command` | `exit_code` (default 0), `stdout` / `stderr` `contains`, `not_contains`, `matches`, `not_matches` |
| `pdf` | `pages`, `contains`, `not_contains`, `page_text` per page |

A few definitions that matter:

- **`min_colors`** — distinct colors after keeping 4 bits per channel. A blank or solid image
  scores `1`; any real chart, photo or screenshot scores dozens to thousands.
- **`luma`** — mean Rec.709 brightness, `0` (black) to `1` (white). Great for "is it all white?"
  and "is it all black?".
- **`regions`** — `box: [x, y, w, h]` in fractions of the image. The same checks, applied to one
  part of the image (plot area, header, chart, button).
- **`diff`** — fraction of pixels that changed relative to a stored baseline (`tolerance`
  controls how different a pixel must be to count). `--update-baseline` rewrites baselines when
  the change is intended.
- **`motion`** — fraction of pixels that change between two timestamps. The frozen render in
  demo 3 passes duration and frame checks and fails **only** `motion`.

## Why not …?

| | `provecheck` | Browser-driving proof tools (prove-it, proofshot, proofrun, reticle, …) | "My agent says it checked" |
|---|---|---|---|
| Input | any artifact: images, video, PDFs, JSON/YAML, text, files, command output | a web app in a browser | vibes |
| Verdict | deterministic numeric PASS/FAIL with actual vs expected | screenshots, pass/fail/cannot-tell | a paragraph |
| Setup | `provecheck` | browser + app running + tool install | none |
| Works in CI headless | yes | usually needs a browser | n/a |
| Cost | zero | zero to API fees | trust |

They are complementary: drive the browser with one of those tools, then prove the **outputs**
with `provecheck`.

Also distinct from unit tests: tests verify code paths you thought about; a blank export sails
through tests. `provecheck` verifies the artifact itself with the numbers your user cares about.

## The agent loop

1. **Write checks first** — 3–6 meaningful ones. A good threshold is one a broken artifact fails:
   a blank canvas fails `min_colors` and `luma`; a stub fails `size` and `lines`; a half-finished
   migration fails `rows`, `invalid`, `length`; a frozen render fails `motion`.
2. **Run** `provecheck` (or `provecheck --json` to parse the report).
3. **Read the failures** — `check-id · field = actual, expected X`.
4. **Fix the artifact**, not the check. Re-run until exit code 0.
5. **Paste the PASS summary** in the reply — that table is the receipt.

## In CI

```yaml
- run: npm ci
- run: npx github:nawangdorjay/provecheck   # exits 1 on any FAIL, 2 on a bad spec
```

Or as a step with the bundled composite action:

```yaml
- uses: nawangdorjay/provecheck@v0.1.0
  with:
    args: --only "chart-*"        # optional; spec: path/to/checks.yaml also supported
```

- Commit baselines (`baselines/*.png`) alongside the spec; refresh them deliberately with
  `provecheck --update-baseline` and review the diff like any other asset.
- `--only "chart-*"` runs a subset while iterating; `--only` accepts comma-separated patterns
  with `*` wildcards.
- `--json` returns the full report and per-assertion `actual` / `expected` / `message` — see
  [docs/spec.md](docs/spec.md#json-report).
- `NO_COLOR` is respected automatically when stdout is not a TTY.

This repository practices what it preaches: CI runs provecheck on its own demos on Linux, macOS
and Windows (`npm run demo`), asserting that every broken artifact **fails** and every fixed one
**passes**.

Releases: pushing a `v*` tag runs [`.github/workflows/publish.yml`](.github/workflows/publish.yml),
which tests, runs the demos and publishes with npm **trusted publishing (OIDC)** — no long-lived
npm token — so every release carries automatic provenance. The publish job stays skipped until the
repository variable `NPM_PUBLISH_ENABLED=true` is set (after the one-time npm bootstrap and
trusted-publisher setup described at the top of the workflow).

## Demos

Three runnable examples in [`examples/`](examples) — each one is "agent claims done → provecheck
disagrees → fix → provecheck agrees". The commands assume `provecheck` is installed globally from
git (see [Install](#install)); without that, prefix each one with
`npx github:nawangdorjay/provecheck`:

| Demo | Broken state | What catches it |
|---|---|---|
| [chart-export](examples/chart-export) | 160×84, 409 B flat placeholder instead of a 1200×630 chart | `size`, `width`/`height`, `min_colors`, region colors, baseline `diff` |
| [migration](examples/migration) | 12 of 48 rows, emails lost, "Done." on stdout, pending report | stdout rules, `$.rows`, `$.invalid`, `length`, regex, `lines` |
| [video-qc](examples/video-qc) | all 36 frames identical — passes duration, frame colors and size | **only** `motion` |

```bash
# demo 1 — the 2 KB export
cd examples/chart-export
node make.mjs --broken && provecheck      # 2 passed, 7 failed · FAIL
node make.mjs && provecheck               # 9 passed, 0 failed · PASS

# demo 2 — the migration receipt
cd examples/migration
MIGRATE_BROKEN=1 provecheck               # 6 passed, 12 failed · FAIL   (PowerShell: $env:MIGRATE_BROKEN='1'; provecheck)
provecheck                                # 18 passed, 0 failed · PASS

# demo 3 — the frozen render (uses ffmpeg or ffmpeg-static)
cd examples/video-qc
node make.mjs --broken && provecheck      # 6 passed, 1 failed · FAIL
node make.mjs && provecheck               # 7 passed, 0 failed · PASS
```

Or run all of them at once: `npm run demo`.

## CLI cheat sheet

```
provecheck [spec] [options]        run checks (default: ./checks.yaml)
provecheck --list [spec]           list check ids and types
provecheck init [file]             write a starter checks file
provecheck skills install          install the agent skill for your agents
provecheck skills list             show where the skill gets installed
provecheck skills print            print SKILL.md to stdout

  --json               print the report as JSON (for agents and CI)
  --update-baseline    rewrite image baselines instead of comparing
  --only <patterns>    run only checks whose id matches ("chart-*,export-*")
  --no-color           disable ANSI colors
```

Spec lookup order in the current directory: `checks.yaml`, `checks.yml`, `provecheck.yaml`,
`provecheck.yml`. Exit codes: `0` pass, `1` at least one check failed, `2` usage or spec error.
A bad spec names the offending field, e.g.
`checks[1] (chart): unknown field "min_color" (did you mean "min_colors"?)`.

## Install

provecheck is distributed from GitHub (an npm registry release is pending). Any of these work today:

```bash
# run straight from GitHub without installing (pin a tag for reproducibility)
npx github:nawangdorjay/provecheck#v0.1.0 init

# install the command globally from git
npm install -g git+https://github.com/nawangdorjay/provecheck.git

# or install from the tarball attached to the v0.1.0 GitHub release
npm install -g https://github.com/nawangdorjay/provecheck/releases/download/v0.1.0/provecheck-0.1.0.tgz

# or clone and run it in place
git clone https://github.com/nawangdorjay/provecheck.git && cd provecheck && npm ci
node bin/provecheck.js --help
```

Once the package is published to the npm registry, `npx provecheck` and `npm install -g provecheck`
will work as well; `.github/workflows/publish.yml` already publishes `v*` tags via npm trusted
publishing (OIDC).

Requires Node.js **22 or newer** (Node 22 / 24 LTS). Image checks use [`sharp`](https://sharp.pixelplumbing.com/) and
PDF text uses [`unpdf`](https://github.com/unjs/unpdf), so they work out of the box with no
system libraries. Video checks additionally need `ffmpeg`: install it system-wide
(`winget install Gyan.FFmpeg`, `brew install ffmpeg`, `apt install ffmpeg`, or from
[ffmpeg.org](https://ffmpeg.org/download.html)), set `PROVECHECK_FFMPEG` to its path, or — if
provecheck is a dependency of your project — `npm i -D ffmpeg-static`.

## Limitations, honestly

See [docs/known-limitations.md](docs/known-limitations.md). The short version: no browser
driving, no OCR, image checks are numeric (colors / luma / regions / baseline diff), video needs
ffmpeg, checks run sequentially, JSON paths have no wildcards, and skill install paths follow
vendor docs as of October 2026.

## License

[MIT](LICENSE)
