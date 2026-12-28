# Known limitations

Honest notes on what `provecheck` does not do yet (and where it might surprise you).

## Scope

- **No browser driving.** `provecheck` never opens a page, clicks, or inspects the DOM. If you
  need "log in, click export, check the modal", drive the browser with Playwright (or a tool
  like prove-it / proofshot / proofrun / reticle) and then point `provecheck` at the artifacts
  that were produced (files, screenshots, JSON, PDFs).
- **No OCR.** PDF `contains` / `page_text` only see real text layers. Scanned image PDFs have
  no extractable text.
- **No OCR / object detection for images** either: "is this the right chart?" is approximated by
  dimensions, distinct colors, luma, regions and a baseline diff. A wrong chart with the same
  colors still needs a baseline or a human look.
- **No HTML/CSS parsing, no JSON Schema, no SQL.** Only what is listed in
  [spec.md](spec.md).

## Image metrics

- Distinct colors are quantized to **4 bits per channel** (4096 buckets). Photos of a real scene
  easily exceed thousands of quantized colors, so `max_colors` is mostly useful for synthetic
  graphics; `min_colors` is the blank-detector.
- `luma` is the mean over every pixel — a small bright element on a dark background barely
  moves it. Use `regions` for local checks.
- Transparent pixels are composited over **white** before measuring.
- Animated GIF/WebP: only the first frame is decoded.
- EXIF orientation is ignored for raw pixel metrics (no auto-rotate); dimensions are the stored
  pixel dimensions.
- `diff` requires identical dimensions and compares raw RGB after flattening; color-profile or
  alpha differences can show up as changes. Set `tolerance` accordingly.
- Cross-platform baselines: rendering the same source on different OSes / font stacks / library
  versions can differ. Make baselines with the same environment you test in (for example, commit
  a baseline produced in CI, or accept a `max_diff` that covers antialiasing noise).

## Video

- Requires **ffmpeg** on `PATH`, or `PROVECHECK_FFMPEG` pointing at the binary, or the optional
  `ffmpeg-static` npm package installed in the **same project** as provecheck
  (`npm i -D provecheck ffmpeg-static`). Note that `npm i -g ffmpeg-static` does not put an
  `ffmpeg` command on your `PATH` — install ffmpeg system-wide instead
  (`winget install Gyan.FFmpeg`, `brew install ffmpeg`, `apt install ffmpeg`, or download it).
- Duration is parsed from ffmpeg's human-readable `Duration:` line (centisecond precision).
  Videos without a duration header (some raw streams) are not supported.
- Frame extraction uses input seeking (`-ss` before `-i`), which is fast but not frame-exact
  for every codec; expect a few frames of drift around the requested timestamp.
- Codecs that the installed ffmpeg cannot decode will fail the check with ffmpeg's message.
- No audio analysis, no perceptual quality metrics (SSIM/PSNR/VMAF).

## Data & text

- JSON path syntax is intentionally small: keys, array indexes and quoted keys. No wildcards
  (`$.items[*].id`), filters, slices or recursive descent. Write one assertion per index.
- YAML data files are parsed with YAML 1.2 semantics (`yaml` package); YAML 1.1 oddities
  (e.g. `yes`/`no` as booleans) do not apply.
- Regexes are tested against the entire text as one string with no flags. `^` and `$` mean start
  and end of the whole output, not of each line, and trailing newlines matter. For commands,
  `contains` is usually friendlier than anchored regexes.
- `text` checks read UTF-8 (other encodings may produce replacement characters).

## Command checks

- `run` uses the platform shell (`cmd.exe` on Windows, `/bin/sh` elsewhere) — quoting rules
  differ between them. Use `argv` for anything with tricky quoting.
- On timeout, Windows kills the process tree with `taskkill /T /F`; POSIX systems send `SIGKILL`
  to the shell process. Grandchildren that detach themselves may survive on POSIX.
- Output is buffered fully in memory; a command that prints gigabytes will use gigabytes.
- Commands always run with `stdio: pipe` and stdin closed — interactive prompts will hang until
  the timeout.

## PDF

- Powered by `unpdf` (bundled PDF.js). Encrypted or malformed PDFs fail with a check error.
- Text order and spacing follow PDF.js extraction; whitespace is normalized before matching.
- No layout, image or form-field assertions.

## Execution model

- Checks run **sequentially**, in spec order. Total time = sum of all checks.
- Baselines are updated in place by `--update-baseline`; if a check errors before that point
  some baselines may already have been rewritten.
- A check that throws unexpectedly is reported as a check error (counted as one failure) and
  the run continues with the next check.

## Platforms

- Requires **Node.js 22+** (CI-tested on Node 22 and 24 on Linux, macOS and Windows). Node 18
  and 20 lack the global `Iterator` helpers that PDF.js (via `unpdf`) uses, so PDF checks cannot
  work there; on older Node the CLI exits immediately with a version error. Other Node versions
  and platforms are not tested.
- `sharp` ships prebuilt binaries for common platforms; unusual architectures (some ARM Linux
  distros) may need to build `sharp` themselves.
- Skill install paths were verified against vendor docs in October 2026 (Claude Code, Codex,
  Cursor, GitHub Copilot, Gemini CLI, OpenCode). Agents change their discovery rules; use
  `provecheck skills list` and `--dir` if a path moves.
