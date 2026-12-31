# provecheck

[English](README.md) | 简体中文

**AI 智能体说"完成了"。让它拿数字来证明——而不是凭感觉。**

[![release](https://img.shields.io/github/v/release/nawangdorjay/provecheck.svg)](https://github.com/nawangdorjay/provecheck/releases/latest)
[![CI](https://github.com/nawangdorjay/provecheck/actions/workflows/ci.yml/badge.svg)](https://github.com/nawangdorjay/provecheck/actions/workflows/ci.yml)
[![node](https://img.shields.io/badge/node-%3E%3D22-3c873a.svg)](https://nodejs.org)
[![license](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)
[![listed in agentic-awesome-skills](https://img.shields.io/badge/listed%20in-agentic--awesome--skills-1f6feb.svg)](https://github.com/sickn33/agentic-awesome-skills)

![provecheck 运行前后对比](docs/hero.png)

智能体说图表导出好了——文件只有 **409 字节**、尺寸 160×84。
它说数据迁移成功了——**48 行里有 36 行**没过来。
它说视频渲染完了——**每一帧都一模一样**。

单元测试检查的是代码路径；`provecheck` 检查的是用户真正拿到手的东西：图片、视频、PDF、
JSON、文本文件、命令输出，并且对照"在任何人开始眯眼看图之前就写好的阈值"给出结论。
每一条 FAIL 都会同时打印**实际数值**和**期望数值**；只要两者不一致，退出码就一直是 `1`。

- **一个 CLI，七类产物** —— 图片、视频、PDF、JSON/YAML、文本、文件、命令
- **声明式** —— 一份 `checks.yaml` 搞定；不需要浏览器、不需要 API Key、不需要服务器
- **为智能体而生** —— 自带技能文件 `SKILL.md`，教会 Claude Code / Codex / Cursor /
  Gemini CLI / Copilot / OpenCode 写检查、修问题、把 PASS 表格当作证据贴给你
- **为 CI 而生** —— 文档化的通过/失败结果、`--json` 报告、`--update-baseline` 管理基线

> **从 GitHub 安装**（npm 官方仓库的发布尚未开放）：
> ```bash
> npm install -g git+https://github.com/nawangdorjay/provecheck.git
> ```
> 安装后 `provecheck` 就在 PATH 上，下面所有命令都可以直接照抄。不想全局安装的话，把
> `provecheck` 换成 `npx github:nawangdorjay/provecheck` 即可（用
> `npx github:nawangdorjay/provecheck#v0.1.0` 可以锁定版本）。

## 快速开始

```bash
npm install -g git+https://github.com/nawangdorjay/provecheck.git   # 装一次；或用 npx github:… 代替
provecheck init        # 生成一份 checks.yaml 模板
provecheck             # 运行：2 passed, 0 failed · PASS
```

针对智能体产出的东西加上几条检查，再运行 `provecheck`：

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
    min_colors: 24                 # 空白画布只有 1 种颜色
    luma: { min: 0.05, max: 0.55 }
    regions:
      - name: plot
        box: [0.06, 0.22, 0.88, 0.66]   # 按图片宽高的比例给出 x, y, w, h
        min_colors: 16
    diff:
      baseline: baselines/chart.png
      max_diff: 0.02               # 最多允许 2% 的像素发生变化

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

每条失败都会给出字段名和两个数字：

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

完整字段参考：[docs/spec.md](docs/spec.md)。

## 配合编程智能体使用

```bash
provecheck skills install      # 未全局安装时：npx github:nawangdorjay/provecheck skills install
```

这条命令会把 `provecheck` 技能复制到各家智能体本来就会读取的目录：

| 智能体 | 安装位置 |
|---|---|
| Claude Code | `~/.claude/skills/provecheck/SKILL.md` |
| Codex、Cursor、Gemini CLI、GitHub Copilot、OpenCode | `~/.agents/skills/provecheck/SKILL.md` |
| OpenCode（独立配置目录，可选） | `provecheck skills install --host opencode` |

`--project` 安装到当前仓库的 `.claude/skills` 和 `.agents/skills`；`--dir <path>` 可写入任意
目录。`provecheck skills list` 会列出所有目标路径。

本技能也已收录进 [`sickn33/agentic-awesome-skills`](https://github.com/sickn33/agentic-awesome-skills)
（56k★、4,000+ 技能），条目名 `provecheck`，分类 `testing`。

**Claude Code 插件：**

```bash
claude plugin marketplace add nawangdorjay/provecheck
claude plugin install provecheck@provecheck
```

然后直接对智能体说：

> 把图表导出做出来，并且用 provecheck **证明给我看**。

技能会教智能体完整的循环——先写检查、再干活、运行 `provecheck`、读失败信息、修产物、
重复直到退出码为 0——以及一条不可协商的规则：**绝不为了让检查通过而放宽阈值**。
要修的是产物，不是阈值。

## 能检查什么

| 类型 | 可断言的内容 |
|---|---|
| `file` | 存在 / 不存在、`size`（`min` / `max`，单位 `kb`、`mb` 或字节）、`sha256` |
| `image` | `width`、`height`、`min_colors` / `max_colors`（量化后的颜色数）、`luma`、`regions`、相对基线的 `diff` |
| `video` | `duration`、指定时间点的 `frames`（颜色数 + 亮度）、两个时间点之间的 `motion` |
| `data` | JSON / YAML 路径：`equals`、`not_equals`、`gt`、`gte`、`lt`、`lte`、`contains`、`not_contains`、`matches`、`exists`、`type`、`length`、`in` |
| `text` | `lines`、`bytes`、`contains`、`not_contains`、`matches`、`not_matches` |
| `command` | `exit_code`（默认 0）、`stdout` / `stderr` 的 `contains`、`not_contains`、`matches`、`not_matches` |
| `pdf` | `pages`、`contains`、`not_contains`、按页的 `page_text` |

几个关键定义：

- **`min_colors`** —— 每个通道保留高 4 位（每通道 16 级）后统计的不同颜色数。空白或纯色图片
  只有 `1` 种；真实的图表、照片、截屏通常是几十到几千。
- **`luma`** —— 平均 Rec.709 亮度，`0`（黑）到 `1`（白）。专治"整张全白""整张全黑"。
- **`regions`** —— `box: [x, y, w, h]` 按图片宽高的比例框出局部区域，然后对局部应用同样的
  检查（图表区、标题区、按钮等）。
- **`diff`** —— 相对基线图片发生变化的像素比例（`tolerance` 决定单个像素差多少才算变化）。
  改动是预期内的时候，用 `--update-baseline` 更新基线。
- **`motion`** —— 两个时间点之间发生变化的像素比例。示例 3 里那支"冻结"的视频能通过时长、
  帧颜色、文件大小所有检查，**只有 `motion` 能抓住它**。

## 为什么不直接用……

| | `provecheck` | 浏览器驱动类证明工具（prove-it、proofshot、proofrun、reticle 等） | "智能体说它检查过了" |
|---|---|---|---|
| 输入 | 任意产物：图片、视频、PDF、JSON/YAML、文本、文件、命令输出 | 浏览器里运行的 Web 应用 | 感觉 |
| 结论 | 确定性的数字 PASS/FAIL，附实际值与期望值 | 截图、pass/fail/cannot-tell | 一段小作文 |
| 配置 | `provecheck` | 浏览器 + 运行中的应用 + 安装工具 | 无 |
| CI 无头运行 | 可以 | 通常需要浏览器 | 不适用 |
| 费用 | 零 | 零到 API 费用 | 靠信任 |

两者互补：用浏览器类工具操作页面，再用 `provecheck` 证明**产出物**没问题。

它也和单元测试不同：单测验证的是你想到的代码路径，一张空白导出图照样能通过单测；
`provecheck` 验证的是产物本身——用用户真正在意的那些数字。

## 智能体工作循环

1. **先写检查** —— 3 到 6 条有意义的检查即可。好的阈值应该让"坏产物"必然失败：空白画布过不了
   `min_colors` 和 `luma`；空壳文件过不了 `size` 和 `lines`；半截迁移过不了 `rows`、`invalid`、
   `length`；冻结的渲染过不了 `motion`。
2. **运行** `provecheck`（需要结构化结果时用 `provecheck --json`）。
3. **读失败信息** —— `check-id · 字段 = 实际值, expected 期望值`。
4. **修产物**，不是修检查。重复直到退出码为 0。
5. **回复里贴上 PASS 汇总行** —— 这张表就是你交给用户的凭据。

## 在 CI 中使用

```yaml
- run: npm ci
- run: npx github:nawangdorjay/provecheck   # 任何 FAIL 退出码 1，规格错误退出码 2
```

也可以直接使用仓库自带的 composite Action：

```yaml
- uses: nawangdorjay/provecheck@v0.1.0
  with:
    args: --only "chart-*"        # 可选；也支持 spec: path/to/checks.yaml
```

- 把基线（`baselines/*.png`）和规格文件一起提交；只在改动是预期内的时候运行
  `provecheck --update-baseline`，并把基线变化当作普通资源一样审查。
- `--only "chart-*"` 在迭代时只跑一部分检查（逗号分隔，支持 `*` 通配）。
- `--json` 返回完整报告，每条断言都有 `actual` / `expected` / `message`，详见
  [docs/spec.md](docs/spec.md#json-report)。
- 输出不是 TTY 时自动尊重 `NO_COLOR`，不输出 ANSI 颜色码。

本仓库自己就是最好的例子：CI 在 Linux、macOS、Windows 上对自带示例运行 provecheck
（`npm run demo`），断言每个"坏产物"必须**失败**、每个修好的产物必须**通过**。

发布：推送 `v*` 标签会触发 [`.github/workflows/publish.yml`](.github/workflows/publish.yml)，
先跑测试和示例，再通过 npm **可信发布（OIDC）** 发布——不需要长期 npm token——每次发布都自带
provenance 证明。发布任务默认跳过，直到仓库变量 `NPM_PUBLISH_ENABLED=true` 被设置（在完成一次性的
npm 引导发布和可信发布者配置之后，步骤见 workflow 文件头部的注释）。

## 示例

[`examples/`](examples) 里有三个可直接运行的示例，每个都是"智能体说完成了 → provecheck 不同意
→ 修复 → provecheck 同意"。下面的命令假设已从 git 全局安装了 `provecheck`（见"安装"）；没有安装的话，
把每个 `provecheck` 换成 `npx github:nawangdorjay/provecheck` 即可：

| 示例 | "坏"的状态 | 被什么抓住 |
|---|---|---|
| [chart-export](examples/chart-export) | 本该是 1200×630 的图表，实际是 160×84、409 字节的占位图 | `size`、`width`/`height`、`min_colors`、区域颜色、基线 `diff` |
| [migration](examples/migration) | 48 行只迁了 12 行、邮箱丢失、stdout 只有 "Done."、报告写着 pending | stdout 规则、`$.rows`、`$.invalid`、`length`、正则、`lines` |
| [video-qc](examples/video-qc) | 36 帧完全相同——时长、帧颜色、文件大小全部通过 | **只有** `motion` |

```bash
# 示例 1 —— 2KB 的"导出图"
cd examples/chart-export
node make.mjs --broken && provecheck      # 2 passed, 7 failed · FAIL
node make.mjs && provecheck               # 9 passed, 0 failed · PASS

# 示例 2 —— 迁移回执
cd examples/migration
MIGRATE_BROKEN=1 provecheck               # 6 passed, 12 failed · FAIL   (PowerShell: $env:MIGRATE_BROKEN='1'; provecheck)
provecheck                                # 18 passed, 0 failed · PASS

# 示例 3 —— 冻结的渲染（需要 ffmpeg 或 ffmpeg-static）
cd examples/video-qc
node make.mjs --broken && provecheck      # 6 passed, 1 failed · FAIL
node make.mjs && provecheck               # 7 passed, 0 failed · PASS
```

一次跑完全部：`npm run demo`。

## 命令行速查

```
provecheck [spec] [options]        运行检查（默认 ./checks.yaml）
provecheck --list [spec]           只列出检查项及其类型，不运行
provecheck init [file]             生成起始 checks.yaml
provecheck skills install          为你的智能体安装技能
provecheck skills list             查看技能安装位置
provecheck skills print            把 SKILL.md 打印到标准输出

  --json               以 JSON 输出报告（供智能体和 CI 使用）
  --update-baseline    重写图片基线，而不是与基线对比
  --only <patterns>    只运行 id 匹配的检查（"chart-*,export-*"）
  --no-color           关闭 ANSI 颜色
```

当前目录下的规格文件查找顺序：`checks.yaml`、`checks.yml`、`provecheck.yaml`、`provecheck.yml`。
退出码：`0` 全部通过，`1` 至少一项失败，`2` 用法或规格错误。规格写错时会直接点名字段，例如
`checks[1] (chart): unknown field "min_color" (did you mean "min_colors"?)`。

## 安装

provecheck 目前通过 GitHub 分发（npm 官方仓库的发布尚未开放），以下任意一种方式都可以立即使用：

```bash
# 不安装，直接从 GitHub 运行（建议锁定版本 tag）
npx github:nawangdorjay/provecheck#v0.1.0 init

# 从 git 全局安装命令
npm install -g git+https://github.com/nawangdorjay/provecheck.git

# 或者安装 v0.1.0 GitHub Release 附带的 tarball
npm install -g https://github.com/nawangdorjay/provecheck/releases/download/v0.1.0/provecheck-0.1.0.tgz

# 或者克隆后在原地运行
git clone https://github.com/nawangdorjay/provecheck.git && cd provecheck && npm ci
node bin/provecheck.js --help
```

等包发布到 npm 官方仓库之后，`npx provecheck` 和 `npm install -g provecheck` 也会同样可用；
`.github/workflows/publish.yml` 已经配置好在推送 `v*` 标签时通过 npm 可信发布（OIDC）自动发布。

需要 Node.js **22 及以上**（Node 22 / 24 LTS）。图片检查使用 [`sharp`](https://sharp.pixelplumbing.com/)，PDF 文本提取
使用 [`unpdf`](https://github.com/unjs/unpdf)，开箱即用，无需系统库。视频检查额外需要
`ffmpeg`：系统安装（`winget install Gyan.FFmpeg`、`brew install ffmpeg`、`apt install ffmpeg`，
或从 [ffmpeg.org](https://ffmpeg.org/download.html) 下载）、把 `PROVECHECK_FFMPEG` 指向其路径，
或者在安装了 provecheck 的项目里执行 `npm i -D ffmpeg-static`。

## 局限（如实告知）

详见 [docs/known-limitations.md](docs/known-limitations.md)。简要版：不驱动浏览器；不做 OCR；
图片检查是纯数字的（颜色数 / 亮度 / 区域 / 基线差异）；视频需要 ffmpeg；检查顺序执行；
JSON 路径不支持通配符；技能安装路径依据 2026 年 10 月的各家官方文档。

## 许可证

[MIT](LICENSE)
