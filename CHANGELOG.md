# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/).

## [0.5.24] - 2026-12-14

### 兼容与修复

- **全面兼容 DSH `0.3.x`（基于 `0.3.0-rc.2` 实测）**：
  - 将 `engines.dsh` 与 `peerDependencies["@deepseek-ai/dsh-compaction-basic"]` 放宽至 `>=0.2.1-0 <0.4.0-0`。
  - **Cordis 4.2 根上下文适配**：`lib/index.js` 与 `lib/presets.js` 优先通过 `Symbol.for('cordis.root')`（兼容回退 `ctx.root`）读取根上下文，修复 Cordis 4.2 中 `ctx.root` 为 `undefined` 导致 `TypeError` 的问题。
  - **模型目录遥测适配**：`lib/client.js` 优先调用 `0.3.x` 的 `remote.models.catalog()` 并回退兼容 `0.2.x` 的 `remote.session.modelCatalog()`，并挂接可选 `ctx.inject(['remote.models'])` 异步重试。
  - **单测对齐新基类合约**：为测试上下文补全 `BasicCompactionEngine` 构造函数所需的 `sessionProjections.register().stateOf` 桩，对齐 `CompactionControlEngine.inject` 与 `COMPACTION_INSTRUCTION` 新文案断言，补充 `remote.models.catalog` 回归单测。
- **验证**：在隔离 DSH `0.3.0-rc.2` 宿主中跑通全部 **255/255** 单元测试、**6/6** E2E 场景（含 V4 会话冷读门禁 0 损坏）、以及中英深浅双主题 4 组 Playwright UI 视觉与交互测试。

### Compatibility & Fixes (English Summary)

- **DSH `0.3.x` compatibility (`0.3.0-rc.2`)**:
  - Widened `engines.dsh` and `@deepseek-ai/dsh-compaction-basic` peer ranges to `>=0.2.1-0 <0.4.0-0`.
  - Updated `lib/index.js` and `lib/presets.js` to resolve the Cordis root context via `Symbol.for('cordis.root')` with fallback to `ctx.root` for Cordis 4.1/4.2 dual compatibility.
  - Updated `lib/client.js` to prefer `remote.models.catalog()` (`0.3.x`) with fallback to `remote.session.modelCatalog()` (`0.2.x`) and optional `ctx.inject(['remote.models'])` retry.
  - Aligned unit test contexts with `BasicCompactionEngine` `0.3.0-rc.2` (`sessionProjections.register().stateOf`, inherited `inject`, and updated summary instruction text) and added a `remote.models.catalog()` regression test.
- **Verification**: All **255/255** unit tests, **6/6** isolated DSH `0.3.0-rc.2` E2E scenarios (with V4 cold-read gate, 0 corrupt), and 4× dark/light Playwright UI checks pass cleanly.

## [0.5.23] - 2026-12-11

### 修复与测试加固

- **隔离无路由 target 的基线配置**：新增 `baselineParentConfig()`，`compactIfNeeded()` 与 `summarize()` 在未路由目标（`target === undefined`）时始终使用当前全局基线配置，不再继承共享 `this.config` 中前序并发会话的按模型/供应商覆写；`reportUnstatedThreshold()` 同步改为读取本次调用的 `callConfig`。
- **修复摘要回退成功日志的失败原因**：`streamWithFallback()` 在备用路由成功时输出主路由真实失败原因（`reasons[0]`），不再恒定落入 `no summary text`。
- **新增真实宿主 E2E V4 冷读门禁**：新增 `e2e/verify-sessions.mjs`，在 `e2e/run.sh` 的 `fired`、`fallback` 场景与末尾全量扫描中对会话 `.jsonl.zstd` 执行真实 V4 反序列化校验（`compaction/summary` 存在且零损坏），补充 2 条单测回归（全部 **254/254** 单元测试通过）。

### Fixed & Testing (English Summary)

- **Isolate untargeted baseline config**: Added `baselineParentConfig()` so `compactIfNeeded()` and `summarize()` never inherit a prior concurrent session's per-model/provider override from shared `this.config` when `target === undefined`; updated `reportUnstatedThreshold()` to read `callConfig`.
- **Log actual primary failure reason on fallback success**: `streamWithFallback()` now logs `reasons[0]` instead of always falling through to `no summary text`.
- **Real-host E2E V4 cold-read gate**: Added `e2e/verify-sessions.mjs` and wired strict V4 deserialization checks into `fired`, `fallback`, and the final full-sweep gate in `e2e/run.sh` (254/254 unit tests passing).

## [0.5.22] - 2026-12-10

### 优化与新增（使用体验与状态可视化）

- **精简会话右上角弹层（`.ccbPanel`）并改为悬停提示**：移除默认平铺的多行灰色说明，条目名改为悬停气泡提示（`title` + 虚线下划线），仅首屏保留高频核心信息（自动压缩开关、触发阈值、保留最近、当前进度条及最近压缩）；低频/诊断项（摘要模型、备用模型链、摘要上限、可压缩空间、摘要思考、引擎状态、预设接管、策略层）默认收进「更多详情 ▸」折叠区。
- **弹层内快捷编辑与一键跳转完整配置**：支持在右上角弹层内直接切换「自动压缩」开关，并在全局默认层下直接修改「触发阈值」与「保留最近」（自动折算比例 / token 数并带取消/保存操作条）；头部新增「完整配置 →」按钮，同时注册 `settings.section`（「设置 → 压缩策略」独立页签）、`plugins.bundle.config` 与 `plugins.detail.actions`（「跳到配置」），并兼容保留 `settings.models.footer`。
- **诚实的引擎挂载状态机与红框告警胶囊**：当引擎尚未挂载或与保存的设置未同步时，右上角胶囊自动切换为红框告警态（`.ccbBadgeAlert`，文案显式标注 `· 未生效` / `· 未同步`），并在弹层与设置卡片顶部以红色提示框说明「重启 DSH 后自动生效」，杜绝界面显示新阈值但实际仍按默认 80% 运行的误导。
- **动态上下文水位与压缩波浪动效**：胶囊底层增加极轻的进度填充条展示 `已用上下文 / 触发阈值`；达到触发阈值 80% 以上时切换暖琥珀临近提醒；监听会话事件流中的 `compaction/start` 与结束事件，压缩进行中显示柔和波浪扫光动画与脉冲圆点（尊重 `prefers-reduced-motion`）。
- **更合理的开箱默认参数**：`cordis.patch.yml` 出厂默认全局阈值由 `0.8 / 0.16` 调整为 `0.42 / 0.08`，安装重启后即刻享受更积极的上下文压缩体验。
- **测试覆盖**：新增红框告警态、压缩中波浪动效、临近触发态、弹层快捷编辑与配置跳转单元测试，同步真实宿主 E2E 与 4 组中英深浅色 UI 视觉回归验证。

### Improved & Added (English Summary)

- **Decluttered header badge popover (`.ccbPanel`) with hover tooltips**: Replaced dense inline gray hints with hover tooltips (`title` + subtle dotted underline), keeping only high-frequency items visible by default (Auto compact switch, Threshold, Retain recent, Progress bar, and Last compaction when present) while tucking secondary/diagnostic rows into a collapsed-by-default **More details ▸** disclosure.
- **Inline quick-edit & direct settings navigation**: Toggle automatic compaction and edit global default threshold/retain values right inside the popover, or click **Full settings →** to jump directly to the full policy card. Registered dedicated `settings.section`, `plugins.bundle.config`, and `plugins.detail.actions` slots while preserving `settings.models.footer`.
- **Honest engine-mount state machine & red alert pill**: Turns the header pill into an explicit red alert state (`· Inactive` / `· Out of sync`) with top alert banners in both popover and settings card whenever the engine is not mounted or out of sync until DSH restarts.
- **Subtle progress fill, approaching-threshold & compacting wave feedback**: Added a subtle progress fill bar inside the pill, an amber approaching state at ≥80% of threshold, and a live wave animation + pulsing dot during active `compaction/start` runs (respecting `prefers-reduced-motion`).
- **Better out-of-the-box defaults**: Updated `cordis.patch.yml` factory defaults from `0.8 / 0.16` to `0.42 / 0.08`.

## [0.5.21] - 2026-12-06

### 修复（引擎后端 P0 缺陷）

- **手动压缩维护门重试失效（P0-1）**：`compactNow` 调用 `this.compactNowWithRetention(...)` 时补齐 `return await`，确保关闭中的维护门（`isMaintenanceGateError`）能被 `try/catch` 捕获并按预期等待一次后重试。
- **保留预算覆盖全会话时误压尾巴（P0-2）**：`compactNowWithRetention` 在 `keepFromIdx === undefined` 时直接返回 `null`，不再退回 `super.compactNow`（后者硬编码 `retainTokens = 0`，会把用户要求保留的尾巴全部压掉）。
- **多会话并发共享 `this.config` 竞态与手动压缩读旧配置（P0-3）**：新增无副作用的 `buildParentConfig()`，在 `compactIfNeeded` 与 `summarize` 中改用单次调用作用域的 `receiver` 持有独立 `config`，防止并发不同模型/供应商互相污染；`retainTokensForManual` 改为按当前 `agent` 目标与缓存窗口直接经 `toBasicConfig(policyFor(...))` 解析，避免读到其他会话留下的 `this.config`。
- **简易 YAML 解析器误把空集合当字符串（P0-4）**：`lib/settings-file.js` 的 `scalar()` 正确解析行内 `[]` 与 `{}` 为空数组/空对象，避免序列化后的 `models: []`、`providers: {}`、`summarizationFallback: []` 导致 `resolveConfig` 拒绝整份补丁文档。
- **配置热重载来源覆盖与 1 秒轮询回卷（P0-5）**：将 `_fileSectionOrigin` 与 `_fileOrigin` 分离，修复二次 `reloadPolicy()` 丢失 `settings.yaml` 层的问题；引入单调递增的 `_policyEpoch` / `_liveEpoch` / `_patchEpoch`，确保设置卡片保存的新 `livePolicy` 不被陈旧 `_patchEntry` 覆盖，同时手工直接编辑 `cordis.patch.yml` 仍可立即生效。
- **回归测试**：新增 6 条后端 P0 回归测试，全量单元测试 248/248 通过。

## [0.5.20] - 2026-12-06

### 修复（UI 与设置页）

- **重构模型设置页压缩策略卡片（`settings.models.footer`）**：使用 `.ccWrap.cccCard` 独立作用域隔离样式，避免与兄弟插件类名串台；采用 2×2 参数网格、34×18 开关控件、回退链卡片排序列表与底部「放弃/保存」脏状态栏；修复暗色模式下主保存按钮文字对比度（改用 `--dsw-alias-bg-layer-1` 反色）。
- **补全设置页校验与状态同步**：新增 `maxTokens` / `headroomTokens` 非法输入拦截与 `locked` 禁用态联动；修复 `CompactionBadge` 默认层比对逻辑。
- **修复会话顶部压缩徽标弹层（`.ccbPanel`）浅色模式黑底问题**：背景由 `--dsw-alias-hovercard-bg`（浅色主题下为深灰）改为 `--dsw-alias-bg-layer-1` 并补齐边框、行分隔线与最大高度滚动上限（`380px` 宽、最高 `min(78vh, 640px)`）。

### 变更与安全加固

- **CI 发布工作流加固（`publish.yml`）**：三仓库（`dsh-compaction-policy-engine` / `dsh-llm-resilience` / `dsh-web-fallback-chain`）保持逐字一致；OIDC token 交换探测成功分支不再打印包含短期凭据的响应正文，仅输出脱敏字段名；GitHub Release 经由 `release_gate` 门控（仅 tag 放行且兼容本机先发 npm）。
- **新增全 UI 视觉回归测试套件**：新增 `npm run test:ui` 与 `npm run test:ui:watch`，在隔离 profile 上启动真实 `dsh web` + Playwright 覆盖全部 UI 槽位（设置页默认/复杂回退链/校验报错三态 + 会话徽标弹层）的暗/浅双主题截图与零溢出/零缺失 token 断言。

### 文档

- `package.json` 的 `description` 改为**中文优先**（`中文主句。English sentence.` 这种写法）。
  这一行是 npm 列表页和插件市场卡片上显示的内容，也是用户点进 README **之前**看到的唯一
  一句话——此前它是纯英文，而 README 早已是中文优先，于是中文用户第一眼看到的是英文。
  DSH 插件的主要用户是中文用户，中文是主体，英文只能作为附加。

## [0.5.19] - 2026-12-02

### Fixed — error and warning text finally turns red (web)

The shared config-card kit styled `.ccError`, `.ccInputInvalid`, `.cccEngineErr` and
`.ccbWarn` with `var(--dsw-alias-label-error)`. That token does not exist in the
host theme: checked against every token DSH 0.2.2 exposes in both the light and dark
themes (440 tokens), there is no `label-error` alias. An unknown `var()` makes the
whole declaration invalid at computed-value time, so every one of these rules fell
back to the inherited text colour — an engine marked `missing`, a provider override
that fails validation, and the gap warning all read as ordinary text.

All four rules now use `--dsw-alias-state-error-primary`, the alias the host itself
uses for error text. Verified on an isolated dsh 0.2.2-rc.5 host with the plugin
linked: in zh-CN light, zh-CN dark and en-US dark the card renders with no console
errors and no overflow, and `.ccError` / `.ccbWarn` / `.cccEngineErr` compute to
`rgb(236, 19, 19)` (light) and `rgb(242, 90, 90)` (dark) instead of the body colour.
Same fix as dsh-llm-resilience 0.6.2.

## [0.5.18] - 2026-12-01

### Added — every agent preset runs the policy engine, `/compact` included

dsh-web-app's presets (`cordis`, `minimal`, `ptc`, `standard`) each isolate
`ctx.compaction` around the stock `compaction-basic` and disable the host plane's
`command-compact` and `tool-result-pruner`. With the engine on the host plane, a
preset session got the policy for automatic compaction only; `/compact` ran the
stock engine at 0.16 / 65536 with no fallback chain, and pruning was skipped.
Installing the plugin and then picking the standard preset looked like the policy
did not apply.

The bundle now ships a `compaction-control-presets` row. At every start it finds
each preset's isolated compaction group and swaps the stock engine row for this
engine — in memory, through the loader's own entry update, so the preset
re-registers normally and nothing is persisted or snapshotted. A dsh upgrade that
changes a preset is picked up on the next start.

Measured on a real host: every settings save re-applies the composition and used
to hand the presets their stock options back (dismissing the welcome notice was
enough — the next `/compact` in a new standard session ran the stock engine,
65536-token summary). The row re-makes its swap inside the loader's
`loader/patch-context` waterfall before a preset row restarts; if the host-plane
engine ever meets a preset realm on the stock engine it re-runs the takeover and
warns. In a standard-preset session after a re-sync: one gate diagnostic per
step, `FIRED` at the configured threshold, and `/compact` compacted through the
policy engine (8192-token summary).

The host-plane engine stands down for a realm that runs its own policy engine
(the preset's `agent/pre-step` still bubbles to it), so one engine acts per step
and the overflow retry budget is not doubled. Opt out with
`- id: compaction-control-presets / disabled: true`.

### Changed — tests run against the libraries the host actually ships

The suite imported `@deepseek-ai/cordis` and `@deepseek-ai/dsh-compaction`
without declaring them; it worked only because npm hoists a peer's transitive
dependencies (under pnpm's isolated layout nine test files failed to import),
and npm resolved the prerelease peer range to `dsh-compaction-basic` 0.2.1-rc.5
while dsh 0.2.2-rc.5 ships 0.2.2-rc.5 — CI was testing against an older host
library than production runs. Both are now pinned devDependencies matching the
dsh 0.2.2-rc.5 install tree (cordis 4.1.0, schemastery 3.19.0, cosmokit 1.9.0).
Verified on macOS (node 26), Windows 11 with the desktop runtime (node 24,
pnpm) and in CI: 239/239, 0 skipped; headless e2e 2/2.

### Added — the card and the badge say which presets were taken over

The engine's runtime report gains `presets` (and `preset`, for a realm mount);
the settings card and the badge popover show "Preset takeover: standard, minimal,
…" or "no agent presets". `/compact` logs `manual request … preset=<id>` naming
the engine that took it, and an engine logs `engine down` when its realm is
disposed — a session silently falling back to the stock engine used to leave no
trace.

## [0.5.17] - 2026-11-30

### Fixed — the engine is read the companion service with `ctx.get`, not `ctx.inject`

0.5.16 fetched the companion's live policy with `ctx.inject([…])`. In cordis an
inject whose dependency never arrives leaves the fiber pending, and the host
then stops calling the engine at all — no gate check, no diagnostic. It only
shows on a profile whose companion row is absent (the bundle inserts one by
default), which is exactly what the e2e "unstated threshold" scenario strips
down, and that scenario went red in CI. The service is now read on demand with
`ctx.get`, so an engine without a companion row stays usable and keeps
reporting; the signature check in `policyFor` still picks the service up as
soon as the row mounts. The e2e scenario now asserts the engine states the
threshold and layer it applies.

## [0.5.16] - 2026-11-30

### Fixed — the policy reaches the engine through the loader, not a file poll

The engine had three channels for the user's document, and on dsh 0.2.2 two of
them were dead: `installSection` — the `settings` service API the plugin called
since 0.5.0 — exists nowhere in that host, and `settings.yaml` is absent on
profiles that ship the importer. The one channel left was a one-second poll of
`cordis.patch.yml` whose path the plugin derived itself; 0.5.15 fixed the path,
but "the user's policy arrives" still hung on a file read. Measured on a Win11
desktop over 2026-11-24 → 11-30: every automatic compaction ran on the 0.8
baseline while the card read 42%.

The companion row (`compaction-control-settings`) now provides its own config as
a cordis service. The loader resolves that config into volatile cells and
updates them in place on every card save, so the engine's view of the document
is live: no file, no poll, no path. The engine overlays it on the composition
and re-reads it by value before each policy lookup, so a save applies to the
next compaction. The file readers stay as the fallback for a profile without
the companion row, and the engine now uses the exact `profileContext.patchPath`
the host reports instead of deriving one.

### Added — the engine reports the policy it applies

The engine writes the policy it resolved (threshold, retain, `auto`, source,
mount) into a volatile `runtime` cell. The settings card and the session badge
read it and say so when it disagrees with the saved document or never arrives —
"saved but never delivered" used to look exactly like "in force". The card and
the badge popover gain an **Applied by the engine** line; the badge dot turns
amber on a mismatch.

### Fixed — settings card and session badge (web)

- The badge popover was translucent (`--dsw-specific-menu` is a 64 %-alpha tint
  with no backdrop filter, so the conversation showed through it) and its
  two-column layout collapsed — `.ccbKey{flex:none}` let a long label squeeze the
  value column to one character per line. It is now an opaque surface with a
  grid layout; the panel is 320 px wide.
- The model-list notice rendered "Reading the model list…" for as long as the
  card stayed open and never while loading: the condition was inverted. It now
  shows while loading, names a failed read, and disappears once the list is in.
- Card controls had three different widths and a left edge that moved with the
  presence of a Reset button; they are 220 px and right-aligned in every row.

## [0.5.15] - 2026-11-28

### Fixed — the policy now reaches the engine on the Windows desktop host

On Windows the desktop host starts dsh with neither `DSH_HOME` nor `HOME` set
(Windows has no `HOME`) and `cwd = <home>/profiles/desktop`. Both file readers
derived the harness home from `process.env.HOME`, which on that host is the
relative path `.dsh`: every patch candidate resolved to
`<home>/profiles/desktop/.dsh/profiles/desktop/cordis.patch.yml`, a file that
does not exist. A missing candidate is the normal case for every file but one,
so nothing was reported, and the engine ran on its built-in baseline —
`thresholdRatio 0.8`, `retainRatio 0.16`, `maxTokens 8192` — while the settings
card, fed by the loader, read the configured 42%.

Measured on a Win11 `desktop` profile: the only gate-triggered compaction fired
at 680,081 tokens (the 0.8 threshold with the request's 256k `maxTokens`
reserved: 678,464); once the request moved to 131k `maxTokens` the threshold
became 800,000 and the session grew to 745k (74%) without compacting. The
pressure gate measures provider-reported usage, so "42% in the card, compacts at
80%" was the entire symptom.

The home is now resolved the way the host resolves it
(`@deepseek-ai/dsh-home-paths`): the home the running host reports
(`ctx.profileContext.home`, provided before any profile row mounts), then a
non-blank `DSH_HOME` (with `~` expansion), then `os.homedir()/.dsh` — never
`HOME`. The same order applies to `settings.yaml`.

### Changed — a missing patch layer is said once

`watchPatchFile` gains `onMissing`, called once when no candidate file exists at
all; the engine prints `[compaction] WARNING … no profile patch layer found
(tried …)` naming the paths. A candidate that exists but carries no entry for
this plugin stays silent — that is a profile configured elsewhere, not a missing
layer.

## [0.5.10] - 2026-11-26

### Fixed — installing the plugin now actually takes over compaction

The bundle shipped its engine row `disabled: true`, on the theory that "superseding the
stock engine is a deployment decision". That reasoning silently assumed the stock engine
was *running*. On a preset-based host it is not: `dsh-web-app` — which backs both the
`web` and `desktop` profiles — disables the host-plane `compaction-basic` itself. So with
this plugin installed there were **two disabled engines and no owner of `ctx.compaction`**:

- the settings card rendered and returned the configured threshold;
- `engine up` printed nothing, because the engine never mounted;
- nothing compacted, ever.

Observed on a Win11 `desktop` profile: a session grew to 158,118 tokens and then could
not compact at all. Four forced compactions ran (two in turn 27, one in turn 28, one
manual `/compact`) and every one came back `context_length_exceeded` from the gateway,
because the summary request has to carry the same oversized history that triggered it.
The session was unrecoverable — retrying sent the same request, and compaction could not
shrink it.

The fix is for the bundle to do both halves of the swap in one place:

```yaml
- id: compaction-basic
  disabled: true

- insert:
    - id: compaction-control
      name: '@magic6/dsh-compaction-policy-engine/engine'
```

Uninstalling removes both, so the stock engine comes back automatically. The plugin can no
longer leave a profile with no compaction at all.

`ctx.compaction` is a **single-slot service**, not an agreement between engines: a second
engine in the same context throws `service "compaction" has been registered at
<BasicCompactionEngine>` during construction and never mounts (the host only prints
`dsh: warning: 1 entry did not activate`). That is why "leave the stock engine enabled as
a late backstop" is not an option — verified by hand on the same Win11 host.

### Fixed — a test fixture that hid the bug

`e2e/run.sh` wrote `- id: compaction-control / disabled: false` into the fixture profile.
That was intended to mean "the engine has to be on for the test to run", but it also meant
the suite could never observe the bundle's own default. Every scenario stayed green while
the shipped bundle was unusable.

The fixture now overrides only `config:`, leaving `disabled` at whatever the bundle ships.
`fired` additionally asserts that the engine printed its own `[compaction] engine up:` line
before it judges anything about thresholds — the precondition that the old suite silently
assumed.

Regression check with the corrected fixture (same suite, same fake provider):

| version | result |
|:--|:--|
| `0.5.9` (buggy) | **0 passed, 1 failed** — "our engine never started", plus "no compaction fired" |
| this release | 2 passed, 0 failed |

### Changed — README

The mounting section now states that installing the plugin *is* the takeover, that the
stock row must be disabled because the seam is single-slot, and that uninstalling restores
it. The two silent-bad-combination warnings keep their original text but now name which
one this release fixed.

## [0.5.9] - 2026-11-25

### Fixed — three bugs that only a real host could expose

An end-to-end layer (`e2e/`, `npm run test:e2e`) now starts a real `dsh` against a fake
provider and drives the pressure gate across its threshold. It found three defects that
the unit suite could not, because each one lived in an assumption the code made about the
host rather than in the logic it tested.

1. **`source=` named the wrong layer.** When `settings.yaml` does not exist, the watcher
   reports the composition as its fallback section and says so (`origin: 'composition'`),
   but `reloadPolicy` only tested `_fileSection !== undefined` and wrote
   `origin = 'settings.yaml'`. The one diagnostic meant to expose "your config never
   reached the engine" therefore asserted the opposite. Now it reads `_fileOrigin`.

2. **The patch layer was read from the wrong profile.** `patchFilePaths` trusted
   `process.env.DSH_PROFILE`, which the host injects into every *shell tool* execution
   — so a `dsh --profile headless …` launched from inside an agent inherited the parent's
   profile name and watched `profiles/web/cordis.patch.yml` instead of its own. A patch
   layer that was present and correct read as absent, silently, once a second. The engine
   now passes `ctx.get('profileContext').name`, which is the host's own answer; the env
   var remains only as a fallback hint.

3. **`NO THRESHOLD` could never print.** The guard tested
   `policy.thresholdRatio !== undefined`, but `resolvePolicy` always fills that field from
   `DEFAULT_THRESHOLD_RATIO`, so the function returned unconditionally. The warning
   existed for exactly the case it could not report. It now tests
   `policy.source.threshold.layer`, and an unknown layer counts as unstated.

The unit test that was supposed to cover (3) passed because it fed a hand-written policy
shape the resolver never produces. It now uses the resolved shape, and a new case asserts
that an engine-default threshold *is* reported.

### Added

- `e2e/run.sh` with `fired` (threshold crossed → `FIRED`, `source=cordis.patch.yml`, and
  `measured` falling back below the threshold afterwards) and `unstated` (`NO THRESHOLD`
  must be printed when no layer states one).
- Two regression tests for (2) and (3); both fail against 0.5.8 and pass against 0.5.9.

Unit suite: 201 passing.

## [0.5.8] - 2026-11-25

### Documentation

- README (both languages) now carries a **tested platforms** table — macOS, Windows
  and Linux, each with the actual pass count — and a **reporting a problem** section.
- `.github/ISSUE_TEMPLATE/` added: `bug_report.yml` (asks for the effective policy
  and where it came from) and `config_question.yml`.

## [0.5.7] - 2026-11-25

### Fixed

- One more Windows-only test failure, found by the `windows-latest` job added in
  this release: the watcher test built its temp path as
  `process.env.TMPDIR ?? '/tmp'`. `TMPDIR` is unset on Windows, and the fallback
  `/tmp/x.yaml` is drive-relative there, so it resolved to `D:\tmp\x.yaml` and
  the test died with `ENOENT`. Now uses `os.tmpdir()`. This one reached users:
  the suite is what a Windows contributor runs before sending a patch.
## [0.5.6] - 2026-11-25

### Fixed

- Two tests asserted POSIX path literals against `path.join` output and failed on
  every Windows run (`\tmp\cc-home-probe\…` never starts with `/tmp/cc-home-probe/`).
  The product code was correct; the assertions were the platform-specific part.
  They now build the expected path with `join`/`sep`, and the suite passes on
  Windows for the first time (198/198). CI is `ubuntu-latest` only, which is why
  this went unnoticed while the plugin was being used on Windows.

## [0.5.5] - 2026-11-22

### Fixed

- Host compatibility range now includes DSH `0.2.1-rc.x` as well as `0.2.2-rc.x`.
  DSH 0.2.1 rejects `engines.dsh >=0.2.2-0`, so the previous manifest blocked
  installation even though the plugin runs on 0.2.1.
- README: state the supported DSH versions.

## [0.5.4] - 2026-11-16

### Fixed

- Bundle entry, engine subpath, and client module identities now use the scoped
  npm package name, so the installed package resolves at runtime.
- Example bundle: engine entry uses the scoped package name.

## [0.5.3] - 2026-11-16

### Changed

- npm package renamed to `@magic6/dsh-compaction-policy-engine`; npm requires a
  scoped package for the first automated publish.
- README: update the npm installation command.

## [0.5.2] - 2026-11-16

### Added

- npm distribution: install with `dsh plugin --profile web add dsh-compaction-policy-engine`.

### Changed

- README: document npm installation and use absolute links for the language switch.

## [0.5.1] - 2026-11-16

### Changed

- README: add a visible English / Simplified Chinese language switch.

## [0.5.0] - 2026-11-16

First public release.

### Added

- Three-layer compaction policy (`models[]` → `providers{}` → `default`) with per-field
  resolution.
- Ratio and absolute-token budget forms with exact conversion back to the official engine;
  explicit failure when a route declares no window.
- Live reload from `settings.yaml` and the `compaction-control-settings` row without
  restarting DSH; the engine mount row's `config:` is read at load.
- Partial-document merge of the `compaction-control:` settings section with the mount
  config; profile `models[]` layers survive panel saves.
- Per-provider and per-model summarization models, plus a summarization fallback chain.
- Settings panel for the global/provider layers, unit switching, compactable-space warning
  and a session badge showing the current trigger point and the last summarizing route.
- `compaction:context-policy` prompt preventing self-diagnosed "context nearly full"
  refusals.
- Durable manual `/compact` that is not killed by client disconnects, with honest busy
  messages.
- 198 `node --test` cases plus a real start-up smoke script.

### Changed

- Package and repository renamed from `dsh-compaction-control` to
  `dsh-compaction-policy-engine`. Entry ids (`compaction-control`,
  `compaction-control-settings`) and the `compaction-control:` settings namespace are
  unchanged; update the `name:` fields in profiles/presets.
- README rewritten for the public release; added a Chinese README, design document, security
  policy, contribution guide, CI, and an example preset bundle for the web profile.

### Removed

- Internal probe tools and one-off probes are not part of the public release.

Earlier development history is not part of this repository.
