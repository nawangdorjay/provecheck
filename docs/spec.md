# checks.yaml reference

Everything `provecheck` understands. A spec is a YAML (or JSON) file with a list of
checks. Unknown fields are rejected with a suggestion, so typos never silently pass.

```yaml
version: 1
cwd: .            # optional. Base directory for relative paths. Default: the spec's directory.
checks: [ ... ]   # required, non-empty
```

- `version` — optional; if present it must be `1`.
- `cwd` — optional; relative paths in checks (including `path`, `run` working directory,
  `diff.baseline`, and command `cwd`) resolve from here. Default: directory of the spec file.
- Every check needs a `type` and may have an `id` (letters, digits, `_ . : -`; default
  `check-<n>`). Ids must be unique.
- Relative paths resolve against the base directory above. A check's `cwd` (command only)
  resolves against the base directory too.

Common concepts:

| Concept | Meaning |
|---|---|
| Range | Either a single value (`5`, `"10kb"`) meaning exact, or `{ min: x, max: y }` (both optional, inclusive) |
| Size | Bytes as a number, or a string with unit `b`, `kb`, `mb`, `gb` (1024-based: `10kb` = 10240 bytes) |
| Regex | JavaScript `RegExp` source string, tested against the whole text, no flags (`^`/`$` anchor the whole string) |
| Text rules | `contains`, `not_contains`, `matches`, `not_matches` — each a string or list of strings; every rule must hold |

Exit codes: `0` all checks passed · `1` at least one assertion failed or check errored · `2` usage or spec error.

---

## `file`

```yaml
- id: export
  type: file
  path: dist/chart.png       # required
  exists: true               # default true; false asserts the path is absent
  size: { min: 10kb, max: 2mb }   # or exact: "512kb" / 1024
  sha256: "a1b2..."          # 64 hex chars; quote it in YAML
```

- `exists: false` cannot be combined with `size` or `sha256`.
- If the file is missing, only the `exists` assertion is reported (dependent assertions are skipped).
- `size` reports bytes; `sha256` compares lowercase hex (quote digit-only hashes so YAML keeps them strings).

## `text`

```yaml
- id: changelog
  type: text
  path: CHANGELOG.md
  lines: { min: 20, max: 2000 }   # count of lines; empty file = 0 lines
  bytes: { min: 100 }             # UTF-8 byte length
  contains: ["## v1.2.0"]
  not_contains: ["TODO", "WIP"]
  matches: ["^# Changelog"]
  not_matches: ["\\bFIXME\\b"]
```

- Line count ignores a single trailing newline (`"a\nb\n"` is 2 lines).
- `contains` etc. are plain substring checks on the file read as UTF-8.

## `command`

```yaml
- id: build
  type: command
  run: npm run build          # shell string (cmd on Windows, sh elsewhere)
  # ...or argv: ["node", "scripts/build.mjs", "--minify"]   (no shell)
  cwd: .                      # working directory, relative to the base directory
  timeout: 120                # seconds, default 120
  env: { NODE_ENV: test }     # extra environment variables (values are stringified)
  exit_code: 0                # default 0
  stdout:
    contains: ["Build complete"]
    not_contains: ["ERROR", "Warning"]
    matches: ["built \\d+ files"]
    not_matches: ["Traceback"]
  stderr:
    not_contains: "error"
```

- Exactly one of `run` or `argv` is required.
- `exit_code` is always asserted (default `0`).
- On timeout the check errors with `command timed out after <n>s` (the process tree is killed).
- Failure messages include a short snippet of the actual stdout/stderr.
- Output is captured, never streamed to the terminal, so `--json` stays valid JSON.

## `data`

```yaml
- id: report
  type: data
  path: out/report.json       # format inferred from .json / .yaml / .yml
  format: json                # optional: json | yaml | auto
  assert:
    - path: "$.rows"
      gte: 40
      lte: 60
    - path: "$.status"
      equals: "ok"
    - path: "$.mode"
      in: ["fast", "full"]
    - path: "$.items"
      type: array
      length: { min: 1 }
    - path: "$.items[0].email"
      matches: "^[^@]+@[^@]+\\.[a-z]{2,}$"
    - path: "$.meta"
      contains: "owner"
    - path: "$.deprecated"
      exists: false
```

### Path syntax

- `$` optional root: `$.rows` and `rows` are the same.
- Dot keys: `meta.owner.name`; array indexes: `items[0].email`; quoted keys: `$["odd key"]`.
- No wildcards, slices or filters in v1.

### Operators

| Operator | Meaning |
|---|---|
| `equals` | Deep equality (objects and arrays compare structurally) |
| `not_equals` | Negated deep equality |
| `gt`, `gte`, `lt`, `lte` | Numeric comparisons; non-number values fail |
| `contains` | Substring for strings; deep-equal member for arrays; key presence for objects |
| `not_contains` | Negation of `contains` |
| `matches` | Regex test on a string value |
| `exists` | `true` (default behavior) or `false`. `exists: false` must be the only operator in its assertion |
| `type` | One of `string`, `number`, `boolean`, `null`, `array`, `object` |
| `length` | Length of a string/array/object; a number (exact) or `{ min, max }` |
| `in` | Value deep-equals one of the items in the given array |

- Multiple operators in one assertion are all evaluated (`gte` + `lte` above).
- A missing path fails every operator with `<path> not found in <file> (expected ...)`.
- YAML files are parsed with the `yaml` package; JSON with `JSON.parse` (pretty-printed JSON works).

## `image`

```yaml
- id: chart
  type: image
  path: out/chart.png
  width: 1200                 # exact or { min, max }
  height: 630
  min_colors: 24              # distinct colors after quantization (see below)
  max_colors: 4000            # optional upper bound
  luma: { min: 0.05, max: 0.6 }   # mean Rec.709 luma, 0..1; either bound optional
  regions:
    - name: plot
      box: [0.06, 0.22, 0.88, 0.66]   # x, y, w, h as fractions of the image (all 0..1)
      min_colors: 16
      max_colors: 3000
      luma: { min: 0.05 }
  diff:
    baseline: baselines/chart.png # default: baselines/<id>.png (relative to base dir)
    max_diff: 0.02                # allowed fraction of changed pixels, default 0
    tolerance: 10                 # per-channel delta (0..255) that makes a pixel "changed", default 10
```

Decoding and metrics:

- Supported inputs: anything `sharp` decodes (PNG, JPEG, WebP, GIF first frame, AVIF, TIFF).
- Images are flattened onto white and converted to 8-bit sRGB before measuring, so transparent
  pixels read as white.
- `min_colors` / `max_colors`: distinct colors after keeping the top 4 bits of each channel
  (16 levels per channel, 4096 possible buckets). A solid blank image scores `1`.
- `luma`: mean of `0.2126 R + 0.7152 G + 0.0722 B` per pixel, divided by 255 → range 0..1
  (white = 1, black = 0).
- `regions`: `box` is `[x, y, width, height]` in fractions of image width/height, converted
  with rounding, clamped to at least one pixel. Region assertion names are prefixed:
  `plot.min_colors`, `plot.luma`, ...
- `diff`: both images must have identical dimensions, otherwise the assertion fails and
  reports both sizes. A pixel counts as changed if any channel differs by more than
  `tolerance`. `diff` = changed pixels / total pixels; passes when `diff <= max_diff`.
- Baselines:
  - missing baseline → FAIL telling you to run `provecheck --update-baseline`;
  - with `--update-baseline` the current image is copied to the baseline path and the
    assertion passes with actual `baseline updated` (other assertions still run);
  - the baseline is decoded with the same pipeline, so `baseline` can be any decodable format.

## `video`

Requires an `ffmpeg` binary. Resolution order: `PROVECHECK_FFMPEG` (or `FFMPEG_PATH`) →
optional `ffmpeg-static` package if resolvable from the installed `provecheck` (works when both
are dependencies of the same project: `npm i -D provecheck ffmpeg-static`) → `ffmpeg` on `PATH`.
If none is found the check errors with installation instructions.

```yaml
- id: promo
  type: video
  path: out/promo.mp4
  duration: { min: 5, max: 30 }   # seconds; exact number allowed
  frames:
    - at: 1.0                     # seconds from the start
      min_colors: 16
      max_colors: 3000
      luma: { min: 0.05, max: 0.9 }
  motion:
    from: 0.5                     # seconds
    to: 3.0                       # must be > from
    min_diff: 0.01                # fraction of pixels that must change between the two frames
    tolerance: 10                 # per-channel delta for "changed", default 10
```

- `duration` comes from ffmpeg's container info (`Duration: hh:mm:ss.xx`).
- Each `frames` entry extracts one frame (`-ss <at> -frames:v 1`) and runs the same
  metrics as `image` (minus dimensions): assertion names look like `frame@1.0s min_colors`.
- `motion` extracts frames at `from` and `to` and computes the same changed-pixel fraction
  as `diff`. A frozen/static render scores `0.00%` and fails. A time past the end fails
  with a message stating the video's real duration.
- Extracted frames go to a temporary directory that is removed afterwards.

## `pdf`

```yaml
- id: report
  type: pdf
  path: out/report.pdf
  pages: { min: 1, max: 20 }      # exact number allowed
  contains: ["Quarterly Report"]
  not_contains: ["DRAFT"]
  page_text:
    1: ["Summary"]
    2: "Revenue"                  # one string or a list (keys are 1-based page numbers)
```

- Text is extracted with `unpdf` (PDF.js) and whitespace-normalized (all runs of whitespace
  collapse to one space), so line breaks inside a sentence do not break matching.
- `contains` / `not_contains` check the whole document text; `page_text` checks each page's text.
- Scanned/image-only PDFs have no extractable text (no OCR) — `contains` / `page_text` will fail.
- A page number beyond the page count fails with `page N does not exist — the PDF has M pages`.

---

## CLI

```
provecheck [spec] [options]        run checks (default spec: ./checks.yaml, checks.yml,
                                   provecheck.yaml, provecheck.yml — or a directory containing one)
provecheck --list [spec]           list check ids and types without running
provecheck init [file]             write a starter checks file (--force to overwrite)
provecheck skills install [opts]   install the agent skill (SKILL.md)
provecheck skills list             show the install locations
provecheck skills print            print SKILL.md to stdout
```

Run options: `--json`, `--update-baseline`, `--only <patterns>` (comma separated, `*` wildcard),
`--no-color`, `--color`, `-h/--help`, `-V/--version`.

Skill options: `--host <list>` (`claude`, `agents`, `opencode`, `all`; aliases `codex`, `cursor`,
`gemini`, `copilot`, `claude-code`), `--project` (install into `.claude/skills` / `.agents/skills`
under the current directory instead of the home directory), `--dir <path>` (custom skills root;
the skill is written to `<dir>/provecheck/SKILL.md`).

## JSON report

`provecheck --json` prints one object:

```json
{
  "tool": "provecheck",
  "version": "0.1.0",
  "spec": "checks.yaml",
  "ok": false,
  "checks_total": 2,
  "checks_passed": 1,
  "checks_failed": 1,
  "passed": 1,
  "failed": 1,
  "duration_ms": 42,
  "failures": [
    { "check": "rows", "assertion": "$.rows", "message": "$.rows = 12, expected >= 40" }
  ],
  "checks": [
    {
      "id": "rows",
      "type": "data",
      "ok": false,
      "duration_ms": 4,
      "error": null,
      "assertions": [
        { "name": "$.rows", "ok": false, "actual": "12", "expected": ">= 40", "message": "$.rows = 12, expected >= 40" }
      ]
    }
  ]
}
```

- `passed` / `failed` count assertions; a check-level error (missing file, undecodable image,
  ffmpeg missing, ...) counts as one failure and appears in `failures` with `"assertion": null`.
- A check passes only when it has no error and all of its assertions passed.
- `duration_ms` values are numbers; outputs are stable for programmatic use.
