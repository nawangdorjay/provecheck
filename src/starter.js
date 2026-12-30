export function starterSpec() {
  return `# provecheck — agents say "done". Make them prove it — with numbers, not vibes.
# Run:  provecheck   (from git: npx github:nawangdorjay/provecheck)
# Docs: https://github.com/nawangdorjay/provecheck
version: 1
checks:
  - id: spec-exists
    type: file
    path: checks.yaml
    size: { min: 100b }

  # Examples — uncomment and adapt to what your agent produces.
  #
  # - id: export-size
  #   type: file
  #   path: dist/chart.png
  #   size: { min: 10kb, max: 5mb }
  #
  # - id: export-looks-real
  #   type: image
  #   path: dist/chart.png
  #   width: 1200
  #   height: 630
  #   min_colors: 24            # distinct colors (4-bit per channel)
  #   luma: { min: 0.1, max: 0.9 }
  #   regions:
  #     - name: plot
  #       box: [0.08, 0.18, 0.84, 0.7]    # x, y, w, h as fractions of the image
  #       min_colors: 8
  #   diff:
  #     baseline: baselines/chart.png
  #     max_diff: 0.02          # <= 2% of pixels may change
  #
  # - id: build-output
  #   type: command
  #   run: node build.mjs
  #   exit_code: 0
  #   stdout:
  #     contains: "Build complete"
  #     not_contains: "ERROR"
  #
  # - id: report-data
  #   type: data
  #   path: dist/report.json
  #   assert:
  #     - path: "$.rows"
  #       gte: 40
  #     - path: "$.status"
  #       equals: "ok"
  #     - path: "$.items"
  #       length: { min: 1 }
  #
  # - id: demo-video
  #   type: video
  #   path: out/demo.mp4
  #   duration: { min: 2, max: 60 }
  #   frames:
  #     - at: 0.5
  #       min_colors: 16
  #       luma: { min: 0.1, max: 0.9 }
  #   motion:
  #     from: 0.5
  #     to: 2.5
  #     min_diff: 0.01          # the two frames must differ by >= 1% of pixels
  #
  # - id: pdf-report
  #   type: pdf
  #   path: out/report.pdf
  #   pages: { min: 1, max: 20 }
  #   contains: ["Quarterly"]
  #   page_text:
  #     1: ["Summary"]
`;
}
