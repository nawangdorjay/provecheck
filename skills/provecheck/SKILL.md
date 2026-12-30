---
name: provecheck
description: "Prove work with numbers, not vibes. Use when a task produces or changes an artifact that can be verified — images, charts, screenshots, video, PDFs, exports, JSON/YAML data, generated files, build output, migrations — or when the user asks to verify, check, or prove that something works. Also use before claiming a task is done: write checks.yaml, run provecheck, fix failures until PASS, and show the PASS table as evidence."
---

# provecheck — make your work provable

`provecheck` is a small CLI. You write a declarative `checks.yaml`; it prints a PASS/FAIL table where every FAIL shows the **actual value** and the **expected value**, and exits 1. You read the failures, fix the artifact, and run it again until it exits 0. The final table is your proof.

> Running it: use `provecheck …` if the command is installed (for example `npm i -g git+https://github.com/nawangdorjay/provecheck.git`). If it is not installed, run it straight from GitHub with the same arguments: `npx github:nawangdorjay/provecheck …` (for example `npx github:nawangdorjay/provecheck --json`).

**The rule: never weaken a check to make it pass.** Fix the artifact, not the threshold. Do not lower `min_colors`, raise `max_diff`, loosen `luma`, delete failing checks, or run `--update-baseline` to hide an unintended change — baselines are only updated when the user approves the new output. If you are about to change a threshold, say so and explain why.

## The loop

1. **Write checks first.** Create or update `checks.yaml` next to the work (or where the project already keeps it). Prefer 3–6 meaningful checks over 30 trivial ones. A good threshold is one a broken artifact would fail:
   - a blank / white / black image fails `min_colors` and `luma`
   - a stub or truncated file fails `size` and `lines`
   - a half-finished export fails `width`/`height`/`length`
   - a frozen video fails `motion`
   - a wrong count or status fails `data` assertions
   - a command that "succeeded" while printing an error fails `stdout` rules
2. **Run it:** `provecheck` (or `provecheck path/to/checks.yaml`; add `--json` when you want to parse the result).
3. **Read the failures.** Each line says `check-id · field = actual, expected X`. Fix the code or the artifact that produced it.
4. **Repeat until exit code 0.** Then paste the final PASS summary line in your reply and point to the spec — that table is the receipt the user asked for.

## checks.yaml quick reference

Top level: `version: 1`, `checks: [ ... ]`, optional `cwd: <dir>` (base directory for relative paths; default is the spec's directory).

### Check types

```yaml
# file — exists (default true), size, sha256
- id: export
  type: file
  path: dist/chart.png
  size: { min: 10kb, max: 5mb }      # sizes: b, kb, mb (1024-based); a number = exact bytes

# image — width, height, min_colors, max_colors, luma, regions, diff
- id: chart
  type: image
  path: dist/chart.png
  width: 1200                        # exact or { min, max }
  height: 630
  min_colors: 24                     # distinct colors, quantized to 4 bits per channel
  luma: { min: 0.1, max: 0.9 }       # mean Rec.709 luma, 0..1
  regions:
    - name: plot
      box: [0.08, 0.18, 0.84, 0.7]   # x, y, width, height as fractions of the image
      min_colors: 8
      luma: { max: 0.95 }
  diff:                              # compare against a stored baseline
    baseline: baselines/chart.png    # default: baselines/<id>.png
    max_diff: 0.02                   # fraction of pixels allowed to change (0.02 = 2%)
    tolerance: 10                    # per-channel delta 0..255 before a pixel counts as changed

# command — run a command, assert exit_code (default 0), stdout and stderr text
- id: migrate
  type: command
  run: node migrate.mjs              # shell string; or argv: ["node", "migrate.mjs"]
  timeout: 120                       # seconds (default 120)
  exit_code: 0
  stdout:
    contains: ["Migrated 48 rows"]
    not_contains: ["ERROR"]
    matches: ["rows? migrated"]
    not_matches: ["Traceback"]
  stderr: { not_contains: "error" }

# data — JSON or YAML file, assertions on paths
- id: report
  type: data
  path: out/report.json              # format inferred from .json/.yaml/.yml, or set format:
  assert:
    - path: "$.rows"                 # $ optional; supports a.b, items[0].id, ["odd key"]
      gte: 40
    - path: "$.rows"
      lte: 60
    - path: "$.status"
      equals: "ok"
    - path: "$.items"
      length: { min: 1, max: 100 }   # also works on strings and objects
    - path: "$.items[0].email"
      matches: "^[^@]+@[^@]+\\.[a-z]{2,}$"
    - path: "$.mode"
      in: ["fast", "full"]

# text — line/byte bounds and text rules
- id: changelog
  type: text
  path: CHANGELOG.md
  lines: { min: 20 }
  bytes: { max: 200kb }
  contains: ["## v1.2.0"]
  not_contains: ["TODO"]
  matches: "^# Changelog"
  not_matches: "\\bWIP\\b"

# video — duration, sampled frames, motion (needs ffmpeg on PATH, PROVECHECK_FFMPEG, or a local ffmpeg-static)
- id: promo
  type: video
  path: out/promo.mp4
  duration: { min: 5, max: 30 }      # seconds
  frames:
    - at: 1.0                        # seconds into the video
      min_colors: 16
      luma: { min: 0.1, max: 0.9 }
  motion:                            # the two frames must differ by >= min_diff of pixels
    from: 0.5
    to: 3.0
    min_diff: 0.01

# pdf — page count, text anywhere, per-page text (whitespace is normalized)
- id: pdf
  type: pdf
  path: out/report.pdf
  pages: { min: 2, max: 10 }
  contains: ["Quarterly Report"]
  not_contains: ["DRAFT"]
  page_text:
    1: ["Summary"]
    2: "Revenue"                     # one string or a list
```

### data assertion operators

`equals`, `not_equals`, `gt`, `gte`, `lt`, `lte`, `contains`, `not_contains`, `matches` (JS regex), `exists` (true/false), `type` (`string|number|boolean|null|array|object`), `length` (number or `{ min, max }`), `in` (array).

Several operators on one path are allowed: `{ path: "$.rows", gte: 40, lte: 60 }`. `exists: false` must be used alone.

### Text rules (`stdout`, `stderr`, `text` checks)

`contains`, `not_contains`, `matches`, `not_matches` — each takes a string or a list of strings. Regexes are JavaScript `RegExp` patterns tested against the whole text (no flags).

## Flags

- `provecheck --json` → machine-readable report: `{ ok, passed, failed, failures: [{ check, message }], checks: [{ id, ok, assertions: [{ name, ok, actual, expected, message }] }] }`. Exit code is 1 on any failure, 2 on a bad spec or usage error.
- `provecheck --only "chart-*"` → run only matching check ids while iterating.
- `provecheck --list` → list check ids and types without running.
- `provecheck --update-baseline` → **only** after the user approves the new output; copies the current image to each baseline path.
- `provecheck init` → write a starter `checks.yaml`.

## Checks that actually catch breakage

- **Blank / white / black images**: `min_colors` (>= 8–24) plus a `luma` range catch them; `diff` catches stale or wrong images.
- **Stub files**: `size` and `lines` catch "the file exists but is empty".
- **Half-done pipelines**: assert counts with `gte`, exact status values, and `not_contains: ["pending", "DRAFT", "TODO"]`.
- **Videos**: include `motion` whenever the video should animate. A frozen render still passes duration and per-frame checks, but fails motion.
- **Screenshots / charts**: combine whole-image `min_colors` and `luma` with `regions` so important areas (plot, header, button) cannot be blank.
- **Don't overfit**: thresholds should describe the promise ("a 1200x630 chart with real content"), not one lucky pixel layout.

## When a check fails

1. Re-read the failure: `check-id · field = actual, expected X`.
2. Inspect the artifact (open the image, print the JSON path, dump stdout).
3. Fix the code that generates the artifact.
4. Re-run. If the check itself was wrong (typo, wrong path, impossible bound), fix the check — not the threshold — and tell the user what you changed.

A spec error (exit code 2) names the offending field, e.g. `checks[1] (chart): unknown field "min_color" (did you mean "min_colors"?)`. Fix the spelling and run again.
