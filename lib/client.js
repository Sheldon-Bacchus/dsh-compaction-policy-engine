/**
 * Browser half of dsh-compaction-policy-engine: the policy card in the settings page
 * and the in-session indicator beside the composer.
 *
 * The server half publishes the `compaction-control` settings section; this file
 * renders it. It is served verbatim (no build step), so the client-safe policy
 * view is inlined below and must stay textually identical to
 * `lib/client-policy.js` — `test/client-policy.test.js` fails if it drifts.
 *
 * @module dsh-compaction-policy-engine/client
 */

window.__ModuleLoader__.load({
	id: '@magic6/dsh-compaction-policy-engine',
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;

		const react = require('react');
		const jsx = require('react/jsx-runtime');

		/** Settings namespace owned by the host half of this plugin. */
		const NS = 'compaction-control';
		/** npm package name: matches `plugins.bundle.config` and `pluginNavigation.openBundle`. */
		const PACKAGE_NAME = '@magic6/dsh-compaction-policy-engine';

		/** Copy for both locales the Web client ships. */
		const zh = {
			title: '压缩策略',
			hint: '上下文达到触发比例时自动压缩；也可以直接填固定 token 数（≥1 的整数）。留白表示沿用部署配置的默认值。',
			threshold: '触发阈值',
			retain: '保留最近',
			maxTokens: '摘要长度上限',
			model: '摘要模型',
			auto: 'auto（沿用当前会话的模型）',
			reset: '重置',
			save: '保存',
			discard: '放弃更改',
			invalid: '请输入 0–1 之间的比例，或 ≥1 的整数 token 数',
			maxTokensInvalid: '摘要长度上限必须是 ≥1 的整数',
			headroomInvalid: '安全余量必须是 ≥0 的整数',
			retainAbove: '保留比例必须小于触发阈值',
			unavailable: '设置服务不可用，当前策略来自部署配置。',
			memoryNote: '这个浏览器不是环回地址（例如用局域网 IP 打开），dsh 只给它内存态视图：读不到主机上真正生效的压缩策略，写也不会保存。下面输入框里的提示数字是插件默认值，不是实际阈值——百分比请以本机 127.0.0.1 打开的界面为准。',
			writeRefused: '写入未被主机接受：这台浏览器是内存态，改动不会保存。',
			enable: '当前层自动压缩',
			enableHint: '控制当前层的自动压缩；留白或重置后继承下层设置。外部调度不受此开关控制。',
			modelAuto: 'auto（沿用当前会话的模型）',
			modelLoading: '正在读取模型列表…',
			modelEmpty: '当前没有可用的模型路由，只能选 auto。',
			modelFailed: '模型列表读取失败，只能选 auto。',
			// ── 引擎实际生效的策略（设置页卡片 + 会话头部弹层）────────────
			engineLabel: '引擎状态',
			engineHint: '策略引擎当前实际采用的值；与上方设置不一致时以引擎为准',
			engineMismatch: '设置尚未同步到策略引擎（引擎未重载或未挂载）。请重启 DSH 使新策略生效。',
			engineMissing: '策略引擎尚未挂载（当前可能仍按 DSH 默认 80% 运行）。重启 DSH 后会自动生效。',
			engineUnknown: '未挂载',
			presetsLabel: '预设接管',
			presetsHint: '这些预设的压缩组已切换到本引擎，其中的 /compact 也按此策略执行',
			presetsNone: '无预设（headless 组合）',
			// ── 摘要模型的回退链与安全余量 ────────────────────────────────
			headroom: '安全余量（token）',
			headroomHint: '留空沿用下层',
			fallback: '备用模型链',
			fallbackOrder: '主模型失败时按顺序尝试：强免费 → 弱免费 → 收费。留空表示不重试。',
			fallbackNone: '还没有备用路由。主模型失败时压缩会直接报错。',
			fallbackPick: '选择一个路由…',
			fallbackAdd: '添加',
			fallbackRemove: '移除',
			fallbackUp: '上移',
			fallbackDown: '下移',
			fallbackNoChoices: '没有更多可添加的路由（不能是主模型，也不能重复）。',
			// ── 策略层（全局默认 / 按供应商 / 按模型）──────────────────────
			layer: '策略层',
			layerRemove: '移除这一层',
			layerAdd: '按供应商新增覆盖',
			layerAddButton: '新增',
			layerAddHint: '选中一层后，下面的输入框改的就是那一层；留白表示继承下一层。',
			layerRoute: '供应商路由名',
			layerPick: '选择供应商…',
			layerOther: '手填路由名…',
			// ── 会话内策略指示器 ──────────────────────────────────────────
			badgeOff: '压缩已关',
			badgeAria: '当前会话压缩策略',
			badgeTitle: '压缩策略',
			badgeUnknown: '策略未读到',
			badgeUnknownHint: '这个浏览器读不到主机上的压缩策略（非环回地址为内存态视图）。请在本机 127.0.0.1 查看真实阈值。',
			badgeInactive: '未生效',
			badgeMismatch: '未同步',
			badgeCompacting: '压缩中…',
			openConfig: '完整配置 →',
			jumpToConfig: '跳到配置',
			moreDetails: '更多详情',
			quickSave: '保存',
			quickCancel: '取消',
			quickLayerHint: '当前由更高策略层覆盖，点右上角「完整配置」修改',
			pEffective: '生效值',
			pLayerDefault: '全局默认',
			pLayerProvider: '按供应商',
			pLayerModel: '按模型',
			pLayerEngine: '引擎内置',
			pUser: '已自定义',
			pThreshold: '触发阈值',
			pThresholdHint: '上下文达到窗口的这个比例（或固定 token 数）时自动触发压缩',
			pRetain: '保留最近',
			pRetainHint: '压缩时原样保留的最近对话比例（或固定 token 数），越新越完整',
			pGap: '可压缩空间',
			pGapHint: '触发阈值与保留最近之间的区间，至少需留 8K 才能写出更短的摘要',
			pGapWarn: '触发点与保留区之间空隙不足 8K，摘要难以比原文更短，建议调大阈值或调小保留比例。',
			pSummary: '摘要模型',
			pSummaryHint: '压缩时用来生成摘要的模型，默认 auto 沿用当前会话模型',
			pFallback: '备用模型链',
			pFallbackHint: '主摘要模型失败时按顺序尝试的备用路由',
			pFallbackNone: '无',
			pEffort: '摘要思考',
			pEffortHint: '摘要只是机械整理已有上下文，固定关闭深度思考以省时省费',
			pEffortFixed: '关闭（固定）',
			pMaxTokens: '摘要上限',
			pMaxTokensHint: '单次压缩生成摘要的最大输出 token 数',
			pMaxTokensUnit: 'tokens',
			pWindow: '上下文窗口',
			pWindowUnknown: '首条消息发出后显示',
			pTriggerAt: '当前进度',
			pTriggerAtHint: '当前已用上下文 / 触发压缩阈值（括号内为模型总窗口）',
			pApproachingHint: '临近触发阈值，下一轮将自动压缩',
			pAuto: '自动压缩',
			pAutoHint: '本路由的策略开关；外部调度、显式调用和手动压缩不受此开关控制。',
			pOn: '开',
			pOff: '关',
			pOffHint: '本路由的自动压缩策略已关闭。',
			pUnits: 'tokens',
			pModelAuto: 'auto（沿用当前模型）',
			pTarget: '当前模型',
			pTargetNone: '尚未发起对话（按全局默认）',
			pEdit: '更多选项（按供应商覆盖、备用模型链等）请点右上角「完整配置」。',
			// ── 最近一次压缩：谁做的、哪条路由写的 ────────────────────────
			lastSummary: '最近压缩',
			lastSummaryNone: '还没有压缩过',
			lastSummaryHint: '最近一次压缩实际写成功摘要的模型路由（触发备用链时可能与主模型不同）',
			lastManual: '手动',
			lastAuto: '自动',
			lastCount: '上次压缩量',
			lastTokens: 'tokens',
		};
		const en = {
			title: 'Compaction policy',
			hint: 'Compact once the session reaches this fraction of the context window — or type a whole token count (1 or more). Blank inherits the deployment default.',
			threshold: 'Threshold',
			retain: 'Retain recent',
			maxTokens: 'Summary cap',
			model: 'Summary model',
			auto: 'auto (reuse the conversation model)',
			reset: 'Reset',
			save: 'Save',
			discard: 'Discard',
			invalid: 'Enter a ratio between 0 and 1, or a whole number of tokens (1 or more)',
			maxTokensInvalid: 'Summary cap must be a whole number (1 or more)',
			headroomInvalid: 'Reserve must be a whole number (0 or more)',
			retainAbove: 'Retain must be below the threshold',
			unavailable: 'Settings service unavailable; the policy comes from deployment config.',
			memoryNote: 'This browser is not loopback (opened via a LAN address), so dsh gives it a memory-only view: it cannot read the host\'s effective policy and cannot save a change. The hint numbers below are plugin defaults, not your threshold — check the real value from the host at 127.0.0.1.',
			writeRefused: 'The host refused the write: this browser is in memory mode, so changes are not saved.',
			enable: 'Automatic compaction at this layer',
			enableHint: 'Controls automatic compaction at this layer. Leave blank or reset to inherit from the lower layer. External schedulers are independent.',
			modelAuto: 'auto (reuse the conversation model)',
			modelLoading: 'Reading the model list…',
			modelEmpty: 'No model route is currently available, so only auto can be chosen.',
			modelFailed: 'The model list could not be read, so only auto can be chosen.',
			engineLabel: 'Engine status',
			engineHint: 'What the policy engine actually applies right now; when it differs from settings, the engine wins',
			engineMismatch: 'Settings have not reached the policy engine yet. Restart DSH to sync.',
			engineMissing: 'Policy engine is not mounted yet (DSH default 80% may still be running). Restart DSH to activate automatically.',
			engineUnknown: 'Not mounted',
			presetsLabel: 'Preset takeover',
			presetsHint: "These presets' compaction groups run this engine, so /compact follows this policy too",
			presetsNone: 'No agent presets in this composition',
			// ── Summarization fallback chain and reserve ──────────────────
			headroom: 'Reserve (tokens)',
			headroomHint: 'blank inherits the layer below',
			fallback: 'Fallback chain',
			fallbackOrder: 'Tried in order when primary fails: strongest free → weaker free → paid. Empty means no retry.',
			fallbackNone: 'No fallback route yet. A failing primary aborts the compaction.',
			fallbackPick: 'Choose a route…',
			fallbackAdd: 'Add',
			fallbackRemove: 'Remove',
			fallbackUp: 'Move up',
			fallbackDown: 'Move down',
			fallbackNoChoices: 'No further route can be added (not the primary, and no repeats).',
			// ── Policy layers (global default / per provider / per model) ──
			layer: 'Policy layer',
			layerRemove: 'Remove this layer',
			layerAdd: 'Add a per-provider override',
			layerAddButton: 'Add',
			layerAddHint: 'The fields below edit the selected layer; a blank field inherits the layer under it.',
			layerRoute: 'Provider route id',
			layerPick: 'Choose a provider…',
			layerOther: 'Type a route id…',
			// ── In-session policy indicator ──────────────────────────────
			badgeOff: 'Compaction off',
			badgeAria: 'Current compaction policy',
			badgeTitle: 'Compaction policy',
			badgeUnknown: 'Policy unreadable',
			badgeUnknownHint: 'This browser cannot read the host policy (non-loopback memory-only view). Check the real threshold on 127.0.0.1.',
			badgeInactive: 'Inactive',
			badgeMismatch: 'Out of sync',
			badgeCompacting: 'Compacting…',
			openConfig: 'Full settings →',
			jumpToConfig: 'Jump to config',
			moreDetails: 'More details',
			quickSave: 'Save',
			quickCancel: 'Cancel',
			quickLayerHint: 'Overridden by a higher layer; open Full settings to edit',
			pEffective: 'Effective',
			pLayerDefault: 'Global default',
			pLayerProvider: 'Per provider',
			pLayerModel: 'Per model',
			pLayerEngine: 'Engine default',
			pUser: 'custom',
			pThreshold: 'Threshold',
			pThresholdHint: 'Compact automatically once context reaches this share of the window (or token count)',
			pRetain: 'Retain recent',
			pRetainHint: 'Recent context kept verbatim across a compaction (ratio or token count)',
			pGap: 'Compactable room',
			pGapHint: 'Room between threshold and retained tail; leave at least 8K so summaries can shrink context',
			pGapWarn: 'Less than 8K room between threshold and retained tail; raise threshold or lower retain.',
			pSummary: 'Summary model',
			pSummaryHint: 'Model used to write compaction summaries; auto reuses the current session model',
			pFallback: 'Fallback chain',
			pFallbackHint: 'Backup routes tried in order if the primary summary model fails',
			pFallbackNone: 'None',
			pEffort: 'Summary thinking',
			pEffortHint: 'Summarizing only compresses existing context, so thinking stays off to save time and cost',
			pEffortFixed: 'Off (fixed)',
			pMaxTokens: 'Summary cap',
			pMaxTokensHint: 'Maximum output tokens allowed for a single compaction summary',
			pMaxTokensUnit: 'tokens',
			pWindow: 'Context window',
			pWindowUnknown: 'Shown after first message',
			pTriggerAt: 'Progress',
			pTriggerAtHint: 'Current context used / compaction trigger (total model window in parentheses)',
			pApproachingHint: 'Near threshold — will auto-compact next',
			pAuto: 'Auto compact',
			pAutoHint: 'Policy for this route; external scheduling, explicit calls and manual compaction are independent.',
			pOn: 'On',
			pOff: 'Off',
			pOffHint: 'Automatic compaction policy is off for this route.',
			pUnits: 'tokens',
			pModelAuto: 'auto (session model)',
			pTarget: 'Current model',
			pTargetNone: 'No message sent yet (global default)',
			pEdit: 'Use Full settings above for per-provider overrides and fallback chains.',
			// ── The last compaction: who did it, which route wrote it ──────
			lastSummary: 'Last compaction',
			lastSummaryNone: 'No compaction yet',
			lastSummaryHint: 'The model route that actually wrote the most recent summary (may differ if fallback ran)',
			lastManual: 'manual',
			lastAuto: 'auto',
			lastCount: 'Last compacted',
			lastTokens: 'tokens',
		};

		/**
		 * Shared config-card kit (`cc*` classes) — the plugin-form layout vocabulary
		 * for settings pages, expressed only in `--dsw-alias-*` theme tokens.
		 *
		 * Provenance: grown inside dsh-compaction-policy-engine's card, promoted to the
		 * shared standard (WorkSpaces/ui-unification-plan-2026-10-26.md). This exact
		 * text is vendored into every hand-written client that renders a config
		 * card; `plugin-devkit/ui-kit/check.mjs` fails when a copy drifts. The
		 * injector is idempotent on the shared `data-plugin-css="dsh-ui-kit"` id, so
		 * the first client to boot owns the single <style> tag and the rest no-op —
		 * no plugin may grow a runtime dependency on another plugin's stylesheet.
		 */
		const UI_KIT_CSS = [
			'.ccWrap{display:flex;flex-direction:column;gap:8px;padding:12px 0}',
			'.ccTitle{color:var(--dsw-alias-label-primary);font-size:13px;font-weight:500}',
			'.ccHint{color:var(--dsw-alias-label-tertiary);margin:0;font-size:12px;line-height:1.5}',
			'.ccRow{display:flex;align-items:center;gap:10px}',
			'.ccLabel{color:var(--dsw-alias-label-secondary);flex:1;font-size:13px}',
			'.ccInput{border:.5px solid var(--dsw-alias-border-l4);background:var(--dsw-alias-bg-layer-3);height:32px;font:inherit;color:var(--dsw-alias-label-primary);border-radius:8px;padding:0 10px;width:104px;font-size:13px;font-variant-numeric:tabular-nums}',
			'.ccInput:focus-visible{border-color:var(--dsw-alias-brand-primary);outline:none}',
			'.ccInputInvalid{border-color:var(--dsw-alias-state-error-primary)}',
			'.ccInputWide{width:170px}',
			'.ccReset{font:inherit;color:var(--dsw-alias-label-secondary);cursor:pointer;background:0 0;border:none;padding:0;font-size:12px}',
			'.ccReset:hover:not(:disabled){color:var(--dsw-alias-label-primary)}',
			'.ccReset:disabled{cursor:default;opacity:.5}',
			'.ccError{color:var(--dsw-alias-state-error-primary);margin:0;font-size:12px}',
			'.ccReadonly{color:var(--dsw-alias-label-secondary);font-size:13px}',
			'.ccSelect{border:.5px solid var(--dsw-alias-border-l4);background:var(--dsw-alias-bg-layer-3);height:32px;font:inherit;color:var(--dsw-alias-label-primary);border-radius:8px;padding:0 8px;max-width:240px;font-size:13px;cursor:pointer}',
			'.ccSelect:focus-visible{border-color:var(--dsw-alias-brand-primary);outline:none}',
			'.ccSelect:disabled{cursor:default;opacity:.6}',
			'.ccCheck{width:16px;height:16px;accent-color:var(--dsw-alias-brand-primary);cursor:pointer;flex:none;margin:0}',
			'.ccSubHint{color:var(--dsw-alias-label-tertiary);margin:0;font-size:12px;line-height:1.5;padding-left:26px}',
			'.ccList{margin:0;padding-left:1.2em;max-height:9em;overflow:auto;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:1.5}',
			// 回退链是一张有序表，缩进让它读起来像“主模型之下的第 1、2、3 选择”，
			// 而不是一组与阈值平级的设置。
			'.ccChain{display:flex;flex-direction:column;gap:6px;border-left:2px solid var(--dsw-alias-border-l4);padding-left:10px;margin:4px 0}',
			'.ccChainRow{gap:8px}',
			'.ccChainIndex{color:var(--dsw-alias-label-tertiary);font-size:12px;min-width:14px}',
			'.ccChainValue{flex:1;font-size:13px;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
		].join('');

		if (
			typeof document !== 'undefined' &&
			document.querySelector('style[data-plugin-css="dsh-ui-kit"]') === null
		) {
			const uiKitTag = document.createElement('style');
			uiKitTag.dataset.pluginCss = 'dsh-ui-kit';
			uiKitTag.textContent = UI_KIT_CSS;
			document.head.appendChild(uiKitTag);
		}

		/** Session-header badge and flyout — compaction-specific surfaces, stay with this plugin. */
		const css = [
			// ── 会话头部指示器 ────────────────────────────────────────────
			'.ccbRoot{display:inline-flex;position:relative;align-items:center}',
			'.ccbBadge{position:relative;overflow:hidden;display:inline-flex;align-items:center;justify-content:center;gap:6px;min-width:112px;height:26px;padding:0 10px;border-radius:999px;background:0 0;border:1px solid var(--dsw-alias-border-l4);color:var(--dsw-alias-label-secondary);font:inherit;font-size:12px;line-height:1;cursor:pointer;white-space:nowrap;font-variant-numeric:tabular-nums;transition:border-color .18s ease,background-color .18s ease,color .18s ease}',
			'.ccbBadge > :not(.ccbFill):not(.ccbWave){position:relative;z-index:1}',
			'.ccbBadge:hover{background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
			'.ccbBadge:focus-visible{outline:none;border-color:var(--dsw-alias-brand-primary)}',
			// 进度水位填充（左深右浅单层平滑渐变，无拼接断层）
			'.ccbFill{position:absolute;inset:0 auto 0 0;z-index:0;pointer-events:none;background:linear-gradient(90deg,color-mix(in srgb,var(--dsw-alias-brand-primary) 24%,transparent) 0%,color-mix(in srgb,var(--dsw-alias-brand-primary) 13%,transparent) 78%,color-mix(in srgb,var(--dsw-alias-brand-primary) 5%,transparent) 100%);transition:width .45s cubic-bezier(.22,1,.36,1),background .3s ease}',
			'.ccbFillWarn{background:linear-gradient(90deg,color-mix(in srgb,var(--dsw-alias-state-warn-primary) 28%,transparent) 0%,color-mix(in srgb,var(--dsw-alias-state-warn-primary) 15%,transparent) 78%,color-mix(in srgb,var(--dsw-alias-state-warn-primary) 6%,transparent) 100%)}',
			// 临近触发（≥80% 阈值）：暖琥珀呼吸光环 + 脉冲琥珀点
			'.ccbBadgeApproaching{border-color:color-mix(in srgb,var(--dsw-alias-state-warn-primary) 65%,transparent);color:var(--dsw-alias-label-primary);animation:ccbApproachGlow 2s ease-in-out infinite}',
			// 压缩进行中：左深右浅冰蓝渐变 + 斜向扫光 + 棱晶指示点
			'.ccbBadgeCompacting{border-color:color-mix(in srgb,var(--dsw-alias-brand-primary) 55%,#7dd3fc 45%);color:var(--dsw-alias-label-primary);background:linear-gradient(90deg,color-mix(in srgb,var(--dsw-alias-brand-primary) 26%,#38bdf8 14%) 0%,color-mix(in srgb,var(--dsw-alias-brand-primary) 14%,#bae6fd 10%) 62%,color-mix(in srgb,var(--dsw-alias-brand-primary) 5%,transparent) 100%);box-shadow:0 0 0 2px color-mix(in srgb,#7dd3fc 16%,transparent),inset 0 0 8px color-mix(in srgb,#e0f2fe 18%,transparent)}',
			'.ccbWave{position:absolute;inset:0;z-index:0;pointer-events:none;background:linear-gradient(115deg,transparent 18%,color-mix(in srgb,#e0f2fe 36%,transparent) 42%,color-mix(in srgb,#ffffff 46%,transparent) 50%,color-mix(in srgb,#bae6fd 22%,transparent) 58%,transparent 82%);background-size:240% 100%;animation:ccbIceSheen 1.5s ease-in-out infinite}',
			// 引擎未挂载 / 设置未同步：明确红框告警，绝不让用户误以为 42% 已生效
			'.ccbBadgeAlert{border-color:var(--dsw-alias-state-error-primary);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 10%,transparent);color:var(--dsw-alias-state-error-primary)}',
			'.ccbBadgeAlert:hover{background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 16%,transparent);color:var(--dsw-alias-state-error-primary)}',
			'@keyframes ccbApproachGlow{0%,100%{box-shadow:0 0 0 0 color-mix(in srgb,var(--dsw-alias-state-warn-primary) 0%,transparent)}50%{box-shadow:0 0 0 3px color-mix(in srgb,var(--dsw-alias-state-warn-primary) 22%,transparent)}}',
			'@keyframes ccbIceSheen{0%{background-position:140% 0}100%{background-position:-60% 0}}',
			'@keyframes ccbIceCrystal{0%,100%{transform:rotate(45deg) scale(1);opacity:1}50%{transform:rotate(45deg) scale(.76);opacity:.65}}',
			'@keyframes ccbPulse{0%,100%{opacity:1;transform:scale(1)}50%{opacity:.45;transform:scale(.82)}}',
			'@media (prefers-reduced-motion:reduce){.ccbWave,.ccbBadgeApproaching,.ccbDotPulse,.ccbDotIce{animation:none}}',
			'.ccbDot{width:6px;height:6px;border-radius:999px;background:var(--dsw-alias-brand-primary);flex:none}',
			'.ccbDotIce{width:7px;height:7px;border-radius:1.5px;background:color-mix(in srgb,var(--dsw-alias-brand-primary) 55%,#bae6fd 45%);transform:rotate(45deg);flex:none;animation:ccbIceCrystal 1.5s ease-in-out infinite}',
			'.ccbOff{background:var(--dsw-alias-label-tertiary)}',
			'.ccbDotBad{background:var(--dsw-alias-state-warn-primary)}',
			'.ccbDotErr{background:var(--dsw-alias-state-error-primary)}',
			'.ccbDotPulse{animation:ccbPulse 1.2s ease-in-out infinite}',
			'.ccbApproachingNote{margin:5px 0 0;color:var(--dsw-alias-state-warn-primary);font-size:11px;line-height:15px}',
			'.ccbStrong{color:var(--dsw-alias-label-primary);font-weight:500}',
			'.ccbLast{color:var(--dsw-alias-label-tertiary);font-size:11px;max-width:160px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
			// ── 头部弹层：轻量核心视图 + 折叠更多详情 ─────────────────────
			'.ccbPanel{position:absolute;top:calc(100% + 8px);right:0;z-index:100;box-sizing:border-box;width:340px;max-height:min(78vh,640px);overflow-y:auto;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l4);box-shadow:var(--dsw-elevation-prominent);color:var(--dsw-alias-label-secondary);border-radius:12px;padding:14px;font-size:12px;line-height:17px;text-align:left}',
			'.ccbPanel *{box-sizing:border-box}',
			'.ccbHeader{display:flex;align-items:flex-start;justify-content:space-between;gap:10px;padding-bottom:10px;border-bottom:1px solid var(--dsw-alias-border-l4)}',
			'.ccbHeaderText{min-width:0;flex:1}',
			'.ccbTitle{margin:0;color:var(--dsw-alias-label-primary);font-size:13px;font-weight:600;line-height:18px}',
			'.ccbTarget{margin:2px 0 0;color:var(--dsw-alias-label-tertiary);font-size:11px;line-height:15px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
			'.ccbConfigBtn{flex:none;height:24px;padding:0 8px;border-radius:8px;border:1px solid var(--dsw-alias-border-l4);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font:inherit;font-size:11px;font-weight:500;cursor:pointer;white-space:nowrap;display:inline-flex;align-items:center}',
			'.ccbConfigBtn:hover{background:var(--dsw-alias-interactive-bg-hover);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-brand-primary)}',
			'.ccbAlertBox{margin:10px 0 2px;padding:8px 10px;border-radius:8px;border:1px solid color-mix(in srgb,var(--dsw-alias-state-error-primary) 45%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 10%,transparent);color:var(--dsw-alias-state-error-primary);font-size:11px;line-height:16px}',
			'.ccbRows{margin:4px 0 0;display:flex;flex-direction:column;gap:0}',
			'.ccbRow{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:4px 12px;padding:7px 0;border-bottom:.5px solid var(--dsw-alias-border-l2)}',
			'.ccbRow:last-child{border-bottom:none}',
			'.ccbKeyWrap{position:relative;display:inline-flex;align-items:center;min-width:0;cursor:default}',
			'.ccbKey{color:var(--dsw-alias-label-secondary);min-width:0;transition:color .15s ease}',
			'.ccbKeyWrap:hover .ccbKey,.ccbKeyWrap:focus-within .ccbKey{color:var(--dsw-alias-label-primary)}',
			'.ccbTip{display:none;position:absolute;left:0;top:calc(100% + 5px);z-index:120;width:max-content;max-width:236px;padding:6px 9px;border-radius:8px;background:var(--dsw-alias-bg-layer-3);border:1px solid var(--dsw-alias-border-l4);box-shadow:var(--dsw-elevation-prominent);color:var(--dsw-alias-label-primary);font-size:11px;line-height:15px;font-weight:400;white-space:normal;pointer-events:none}',
			'.ccbKeyWrap:hover .ccbTip,.ccbKeyWrap:focus-within .ccbTip{display:block;animation:ccbTipIn .12s ease}',
			'@keyframes ccbTipIn{from{opacity:0;transform:translateY(-2px)}to{opacity:1;transform:translateY(0)}}',
			'.ccbDetailsRows .ccbTip{top:auto;bottom:calc(100% + 5px)}',
			'.ccbVal{color:var(--dsw-alias-label-primary);font-variant-numeric:tabular-nums;text-align:right;min-width:0;overflow-wrap:anywhere;display:inline-flex;align-items:center;justify-content:flex-end;gap:6px}',
			'.ccbMiniInput{width:76px;height:24px;padding:0 7px;border-radius:6px;border:1px solid var(--dsw-alias-border-l4);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;text-align:right;font-variant-numeric:tabular-nums}',
			'.ccbMiniInput:focus-visible{outline:none;border-color:var(--dsw-alias-brand-primary)}',
			'.ccbMiniInputInvalid{border-color:var(--dsw-alias-state-error-primary)}',
			'.ccbQuickBar{display:flex;align-items:center;justify-content:flex-end;gap:6px;padding:6px 0 4px}',
			'.ccbQuickBtn{height:24px;padding:0 10px;border-radius:6px;border:1px solid var(--dsw-alias-border-l4);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font:inherit;font-size:11px;font-weight:500;cursor:pointer}',
			'.ccbQuickBtn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}',
			'.ccbQuickBtn:disabled{opacity:.45;cursor:default}',
			'.ccbQuickBtnPrimary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-layer-1)}',
			'.ccbQuickBtnPrimary:hover:not(:disabled){opacity:.9;background:var(--dsw-alias-brand-primary)}',
			'.ccbRow:has(+ .ccbProgWrap){border-bottom:none;padding-bottom:4px}',
			'.ccbProgWrap{padding:0 0 8px}',
			'.ccbProgTrack{height:4px;border-radius:999px;background:var(--dsw-alias-border-l2);overflow:hidden}',
			'.ccbProgBar{height:100%;border-radius:999px;background:var(--dsw-alias-brand-primary);transition:width .3s ease}',
			'.ccbProgBarWarn{background:var(--dsw-alias-state-warn-primary)}',
			'.ccbDisclosure{margin-top:6px;padding-top:6px;border-top:1px solid var(--dsw-alias-border-l2)}',
			'.ccbDisclosureBtn{width:100%;display:flex;align-items:center;justify-content:space-between;padding:4px 0;border:none;background:0 0;color:var(--dsw-alias-label-tertiary);font:inherit;font-size:11px;cursor:pointer;text-align:left}',
			'.ccbDisclosureBtn:hover{color:var(--dsw-alias-label-primary)}',
			'.ccbDetailsRows{margin-top:2px;display:flex;flex-direction:column}',
			'.ccbDetailsRows .ccbRow{padding:5px 0;font-size:11px}',
			'.ccbHint{color:var(--dsw-alias-label-tertiary);font-size:11px;margin:0}',
			'.ccbSrc{color:var(--dsw-alias-label-tertiary);font-size:11px}',
			'.ccbWarn{color:var(--dsw-alias-state-error-primary);margin:6px 0 0;font-size:11px;line-height:15px}',
			// 插件详情页顶部的「跳到配置」快捷按钮
			'.cccJumpBtn{display:inline-flex;align-items:center;justify-content:center;height:28px;padding:0 12px;border-radius:8px;border:1px solid var(--dsw-alias-border-l2);background:transparent;color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;line-height:1;cursor:pointer;white-space:nowrap}',
			'.cccJumpBtn:hover{background:var(--dsw-alias-interactive-bg-hover);border-color:var(--dsw-alias-border-l4)}',
			// ── 模型设置页底部的策略卡片 ──────────────────────────────────
			// 全部以 `.ccWrap.cccCard` 作用域隔离，避免与同页其他插件注入的 `.ccWrap` 样式碰撞。
			'.ccWrap.cccCard{box-sizing:border-box;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l4);border-radius:12px;padding:16px;margin-top:12px;gap:14px}',
			'.ccWrap.cccCard *{box-sizing:border-box}',
			'.ccWrap.cccCard .cccHead{display:flex;align-items:flex-start;justify-content:space-between;gap:16px}',
			'.ccWrap.cccCard .cccHeadText{display:flex;flex-direction:column;gap:4px;min-width:0;flex:1}',
			'.ccWrap.cccCard .cccTitle{color:var(--dsw-alias-label-primary);font-size:14px;font-weight:600;line-height:20px;margin:0}',
			'.ccWrap.cccCard .cccToggle{display:inline-flex;align-items:center;gap:8px;flex:none;cursor:pointer;padding-top:1px;user-select:none}',
			'.ccWrap.cccCard .cccToggleLabel{color:var(--dsw-alias-label-primary);font-size:13px;font-weight:500;white-space:nowrap}',
			'.ccWrap.cccCard .ccCheck.cccSwitch{appearance:none;-webkit-appearance:none;position:relative;width:34px;height:18px;border-radius:999px;background:var(--dsw-alias-border-l4);border:none;margin:0;padding:0;flex:none;cursor:pointer;transition:background .15s ease}',
			'.ccWrap.cccCard .ccCheck.cccSwitch::after{content:"";position:absolute;top:2px;left:2px;width:14px;height:14px;border-radius:50%;background:var(--dsw-alias-bg-layer-1);box-shadow:0 1px 2px rgba(0,0,0,.22);transition:transform .15s ease}',
			'.ccWrap.cccCard .ccCheck.cccSwitch:checked{background:var(--dsw-alias-brand-primary)}',
			'.ccWrap.cccCard .ccCheck.cccSwitch:checked::after{transform:translateX(16px)}',
			'.ccWrap.cccCard .ccCheck.cccSwitch:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}',
			'.ccWrap.cccCard .ccCheck.cccSwitch:disabled{opacity:.5;cursor:default}',
			'.ccWrap.cccCard .cccStatusBox{display:flex;flex-direction:column;gap:4px;padding:8px 10px;border-radius:8px;background:var(--dsw-alias-bg-layer-3);border:1px solid var(--dsw-alias-border-l4)}',
			'.ccWrap.cccCard .cccStatusBoxAlert{border-color:color-mix(in srgb,var(--dsw-alias-state-error-primary) 50%,transparent);background:color-mix(in srgb,var(--dsw-alias-state-error-primary) 8%,var(--dsw-alias-bg-layer-3))}',
			'.ccWrap.cccCard .cccEngine{display:flex;align-items:center;gap:8px;margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}',
			'.ccWrap.cccCard .cccEngineErr{color:var(--dsw-alias-state-error-primary)}',
			'.ccWrap.cccCard .cccSection{display:flex;flex-direction:column;gap:10px;padding-top:12px;border-top:1px solid var(--dsw-alias-border-l4)}',
			'.ccWrap.cccCard .cccGrid2{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px 14px}',
			'.ccWrap.cccCard .cccField{display:flex;flex-direction:column;gap:5px;min-width:0}',
			'.ccWrap.cccCard .cccFieldHead{display:flex;align-items:center;justify-content:space-between;gap:8px;min-height:18px}',
			'.ccWrap.cccCard .cccFieldLabel{color:var(--dsw-alias-label-secondary);font-size:12px;font-weight:500;line-height:18px}',
			'.ccWrap.cccCard .ccInput,.ccWrap.cccCard .ccInputWide,.ccWrap.cccCard .ccSelect{width:100%;max-width:none;min-width:0;height:32px;border:1px solid var(--dsw-alias-border-l4);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);border-radius:8px;padding:0 10px;font-size:13px}',
			'.ccWrap.cccCard .ccInput.ccInputInvalid{border-color:var(--dsw-alias-state-error-primary)}',
			'.ccWrap.cccCard .ccInput:disabled,.ccWrap.cccCard .ccSelect:disabled{opacity:.55;cursor:default}',
			'.ccWrap.cccCard .cccInlineControl{display:flex;align-items:center;gap:6px;min-width:0}',
			'.ccWrap.cccCard .cccInlineControl > .ccSelect,.ccWrap.cccCard .cccInlineControl > .ccInput{flex:1;min-width:0}',
			'.ccWrap.cccCard .cccNote{color:var(--dsw-alias-label-tertiary);margin:0;font-size:12px;line-height:1.5}',
			'.ccWrap.cccCard .ccReset{font:inherit;color:var(--dsw-alias-label-tertiary);cursor:pointer;background:0 0;border:none;padding:0;font-size:12px;line-height:18px;white-space:nowrap}',
			'.ccWrap.cccCard .ccReset:hover:not(:disabled){color:var(--dsw-alias-label-primary)}',
			'.ccWrap.cccCard .ccReset:disabled{cursor:default;opacity:.45}',
			'.ccWrap.cccCard .cccBtn{height:32px;padding:0 12px;border-radius:8px;border:1px solid var(--dsw-alias-border-l4);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font:inherit;font-size:12px;font-weight:500;cursor:pointer;white-space:nowrap;flex:none;display:inline-flex;align-items:center;justify-content:center}',
			'.ccWrap.cccCard .cccBtn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover)}',
			'.ccWrap.cccCard .cccBtn:disabled{opacity:.45;cursor:default}',
			'.ccWrap.cccCard .cccBtnPrimary{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-bg-layer-1)}',
			'.ccWrap.cccCard .cccBtnPrimary:hover:not(:disabled){opacity:.9;background:var(--dsw-alias-brand-primary)}',
			'.ccWrap.cccCard .cccChainBox{display:flex;flex-direction:column;gap:8px;padding:10px 12px;border-radius:8px;background:var(--dsw-alias-bg-layer-3);border:1px solid var(--dsw-alias-border-l4)}',
			'.ccWrap.cccCard .cccChainList{display:flex;flex-direction:column;gap:6px}',
			'.ccWrap.cccCard .ccChainRow{display:flex;align-items:center;gap:6px;padding:5px 8px;border-radius:6px;background:var(--dsw-alias-bg-layer-1);border:1px solid var(--dsw-alias-border-l4)}',
			'.ccWrap.cccCard .ccChainIndex{display:inline-flex;align-items:center;justify-content:center;width:18px;height:18px;border-radius:999px;background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-tertiary);font-size:11px;font-variant-numeric:tabular-nums;flex:none}',
			'.ccWrap.cccCard .ccChainValue{flex:1;min-width:0;font-size:12px;color:var(--dsw-alias-label-primary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
			'.ccWrap.cccCard .cccMiniBtn{height:24px;min-width:24px;padding:0 6px;border-radius:6px;border:1px solid var(--dsw-alias-border-l4);background:0 0;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;cursor:pointer;white-space:nowrap;flex:none;display:inline-flex;align-items:center;justify-content:center}',
			'.ccWrap.cccCard .cccMiniBtn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}',
			'.ccWrap.cccCard .cccMiniBtn:disabled{opacity:.35;cursor:default}',
			'.ccWrap.cccCard .cccActions{display:flex;align-items:center;justify-content:flex-end;gap:8px;padding-top:12px;border-top:1px solid var(--dsw-alias-border-l4)}',
		].join('');

		if (
			typeof document !== 'undefined' &&
			document.querySelector('style[data-plugin-css="dsh-compaction-policy-engine"]') === null
		) {
			const tag = document.createElement('style');
			tag.dataset.plugin = 'dsh-compaction-policy-engine';
			tag.dataset.pluginCss = 'dsh-compaction-policy-engine';
			tag.textContent = css;
			document.head.appendChild(tag);
		}

		/**
		 * Whether a staged budget is neither a ratio in (0, 1) nor a whole token
		 * count. Blank means "inherit", which is always valid.
		 *
		 * The two units are told apart by shape rather than by a separate control:
		 * a value below 1 can only be a ratio, and a whole number of 1 or more can
		 * only be a token count. That keeps one input per setting — the same shape
		 * the setting has in `settings.yaml`.
		 */
		function budgetInvalid(text) {
			if (text === '') return false;
			const value = Number(text);
			if (Number.isNaN(value)) return true;
			if (value > 0 && value < 1) return false;
			return !Number.isInteger(value) || value < 1;
		}

		/** Which unit a staged value is written in. */
		function unitOf(text) {
			const value = Number(text);
			return Number.isInteger(value) && value >= 1 ? 'tokens' : 'ratio';
		}

		/** Positive integer (>= 1); blank means inherit. */
		function positiveIntInvalid(text) {
			if (text === '') return false;
			return !/^[1-9]\d*$/.test(text);
		}

		/**
		 * One numeric policy field.
		 *
		 * Renders the effective value and whether the user layer overrides it,
		 * and reports edits upward. It never writes: the card owns the single
		 * commit point, so a half-typed number cannot reach the document.
		 */
		function RatioField(props) {
			const { label, text, overridden, placeholder, invalid, disabled, onEdit, onReset, t } = props;
			return jsx.jsxs('div', {
				className: 'cccField',
				children: [
					jsx.jsxs('div', {
						className: 'cccFieldHead',
						children: [
							jsx.jsx('label', { className: 'cccFieldLabel', children: label }),
							overridden
								? jsx.jsx('button', { type: 'button', className: 'ccReset', disabled, onClick: onReset, children: t('reset') })
								: null,
						],
					}),
					jsx.jsx('input', {
						className: invalid ? 'ccInput ccInputInvalid' : 'ccInput',
						inputMode: 'decimal',
						value: text,
						placeholder: placeholder,
						disabled,
						'aria-label': label,
						onChange: (event) => onEdit(event.target.value),
					}),
				],
			});
		}

		/**
		 * Every key a policy layer can carry.
		 *
		 * Used by "remove this layer": the settings document has no
		 * "delete this mapping" op, so removing a layer means unsetting each of
		 * its fields. Listing them here — rather than only the fields this card
		 * renders — is what makes the button mean what it says for a layer
		 * hand-written with `compactionRetries` and the like.
		 */
		const LAYER_KEYS = [
			'auto',
			'threshold',
			'thresholdTokens',
			'retain',
			'retainTokens',
			'headroomTokens',
			'maxTokens',
			'summarizationModel',
			'summarizationFallback',
			'compactionRetries',
			'maxOverflowRetries',
		];

		/**
 * The compaction policy card: the three override layers (global / per-provider /
 * per-model), each editable in either unit, with the effective value per routed
 * model shown as the host would resolve it.
 */
		function CompactionCard(props) {
			const { t, provider, useScope, useCatalog } = props;
			const snapshot = useScope((value) => value);
			const catalog = useCatalog();
			const [draft, setDraft] = react.useState({});
			const [error, setError] = react.useState(null);
			/**
			 * The layer the fields below edit; `null` is the global default.
			 *
			 * A `provider` prop, when the host ever supplies one, only picks the
			 * starting layer — the selector can still move away from it.
			 */
			const [layer, setLayer] = react.useState(provider?.id ?? null);
			/** Routes added in this session that the document does not carry yet. */
			const [added, setAdded] = react.useState([]);
			/** The route staged in the add control. */
			const [candidate, setCandidate] = react.useState('');
			/** The fallback route staged in the chain's add control. */
			const [candidateSelection, setCandidateSelection] = react.useState('');

			const resolvedProviders = snapshot?.value?.providers ?? {};
			const userProviders = snapshot?.user?.providers ?? {};
			const providerKey = (providers, id) => id == null ? undefined : Object.keys(providers ?? {}).find((key) => key.toLowerCase() === id.toLowerCase());
			/** Every route with a layer, plus the ones added in this session. */
			const routes = [];
			for (const id of [...Object.keys(resolvedProviders), ...Object.keys(userProviders), ...added]) {
				if (!routes.some((route) => route.toLowerCase() === id.toLowerCase())) routes.push(id);
			}
			const userKeysOf = (id) => Object.keys(userProviders[providerKey(userProviders, id)] ?? {});

			const layerPath = layer === null ? ['default'] : ['providers', providerKey(userProviders, layer) ?? providerKey(resolvedProviders, layer) ?? layer];
			const resolved = (layer === null ? snapshot?.value?.default : resolvedProviders[providerKey(resolvedProviders, layer)]) ?? {};
			const user = (layer === null ? snapshot?.user?.default : userProviders[providerKey(userProviders, layer)]) ?? {};
			/**
			 * What a cleared field falls back to: the composition's own document for
			 * this namespace (`base`) — where the deployment states
			 * `default.threshold`/`default.retain`.
			 *
			 * The hints used to be the plugin's schema defaults (0.8/0.16), which only
			 * apply to a host that declares nothing. On this host, which declares 0.6,
			 * they advertised a number nothing like the effective trigger while the
			 * card's own copy ("blank inherits the deployment default") made it read
			 * as the real one.
			 */
			const baseProviders = snapshot?.base?.providers ?? {};
			const base = (layer === null ? snapshot?.base?.default : baseProviders[providerKey(baseProviders, layer)]) ?? {};
			const baseText = (field, fallback) => {
				const raw = base[`${field}Tokens`] ?? base[field];
				return typeof raw === 'number' ? String(raw) : fallback;
			};

			/**
			 * A remote browser is a `memory` client: the host never gives it the
			 * settings document and never accepts a write from it — by design, since
			 * the config plane has no authentication. Saying so plainly is the
			 * difference between "your threshold is 0.8" and "this browser cannot see
			 * your threshold".
			 */
			const locked = snapshot?.mode === 'memory' || snapshot?.status === 'unavailable';

			/**
			 * Move to another layer, discarding staged edits.
			 *
			 * A draft belongs to the layer it was typed on; carrying it over
			 * would silently write one layer's number into another.
			 */
			const selectLayer = (next) => {
				setDraft({});
				setError(null);
				setLayer(next);
			};

			const addLayer = (id) => {
				const route = id.trim();
				if (route === '') return;
				const existing = routes.find((entry) => entry.toLowerCase() === route.toLowerCase());
				if (!existing) setAdded((current) => [...current, route]);
				setCandidate('');
				selectLayer(existing ?? route);
			};

			/**
			 * Remove the selected route layer from the user document.
			 *
			 * Only the user layer: a route the *composition* declares stays, and
			 * the card then shows its inherited values again — which is the
			 * point of the button, not a failure.
			 */
			const removeLayer = async () => {
				if (layer === null) return;
				setError(null);
				const ops = LAYER_KEYS.map((key) => ({ op: 'unset', path: [...layerPath, key] }));
				try {
					if (!(await props.mutate(ops))) throw new Error(t('writeRefused'));
					setDraft({});
					setAdded((current) => current.filter((entry) => entry.toLowerCase() !== layer.toLowerCase()));
					setLayer(null);
				} catch (failure) {
					setError(failure?.message ?? String(failure));
				}
			};

			/**
			 * The two keys one budget field can be stored under.
			 *
			 * A layer states a budget in one unit only — a ratio or an absolute
			 * token count — so an edit that changes the unit has to remove the
			 * form it replaces in the same commit. That keeps the file honest;
			 * the *merged* document can still carry both, because the settings
			 * provider overlays the user section on the composition base.
			 */
			const formsOf = (field) => [field, `${field}Tokens`];

			/**
			 * Effective text for a field: the draft wins, then the resolved layer.
			 *
			 * Within a layer the token form is the effective one, matching the
			 * host's own precedence (`pickForm`) — so the number the card shows is
			 * the number the engine acts on even when the composition base left a
			 * ratio of the same setting in the merged document.
			 */
			const textOf = (field) => {
				if (draft[field] !== undefined) return draft[field];
				const raw = resolved[`${field}Tokens`] ?? resolved[field];
				return typeof raw === 'number' ? String(raw) : '';
			};

			/** Whether the user layer overrides this field in either unit. */
			const overriddenOf = (field) => formsOf(field).some((key) => user[key] !== undefined);

			/**
			 * Move one chain entry one position, returning a new array.
			 *
			 * The chain's order *is* its meaning — strongest free first, paid last —
			 * so reordering has to be a first-class edit rather than "remove and
			 * re-add", which would also silently move the entry to the weakest slot.
			 *
			 * @param entries - the current chain.
			 * @param index - the entry to move.
			 * @param delta - -1 for one step earlier, +1 for one step later.
			 * @returns the reordered chain.
			 */
			const moveIn = (entries, index, delta) => {
				const next = [...entries];
				const [moved] = next.splice(index, 1);
				next.splice(index + delta, 0, moved);
				return next;
			};

			const thresholdInvalid = budgetInvalid(textOf('threshold'));
			const retainInvalid = budgetInvalid(textOf('retain'));
			const maxTokensInvalid = positiveIntInvalid(textOf('maxTokens'));
			const headroomText = draft.headroomTokens ?? (typeof resolved.headroomTokens === 'number' ? String(resolved.headroomTokens) : '');
			const headroomInvalid = headroomText !== '' && !/^\d+$/.test(headroomText);
			// Only comparable within one unit: 200000 and 0.2 are not ordered by
			// magnitude, so a mixed pair is left for the host, which compares them
			// in tokens once it has the window.
			const ordering =
				!thresholdInvalid &&
				!retainInvalid &&
				textOf('threshold') !== '' &&
				textOf('retain') !== '' &&
				unitOf(textOf('threshold')) === unitOf(textOf('retain')) &&
				Number(textOf('retain')) >= Number(textOf('threshold'));
			const blocked = thresholdInvalid || retainInvalid || ordering || maxTokensInvalid || headroomInvalid;
			const dirty = Object.keys(draft).length > 0;

			/**
			 * Commit staged edits.
			 *
			 * One `mutate` rather than per-field writes, for two reasons: clearing
			 * an override must *remove* the key rather than write a value the user
			 * never chose, and a threshold change that also moves `retain` must
			 * land atomically — otherwise the intermediate document is one the
			 * host resolver rejects.
			 */
			const commit = async () => {
				if (blocked) return;
				const ops = [];
				for (const field of ['threshold', 'retain']) {
					const text = draft[field];
					if (text === undefined) continue;
					const forms = formsOf(field);
					const keep = text === '' ? undefined : unitOf(text) === 'tokens' ? forms[1] : forms[0];
					for (const key of forms) {
						if (key === keep) ops.push({ op: 'set', path: [...layerPath, key], value: Number(text) });
						// The other unit is removed even when this layer does not
						// currently state it: it may come from the composition base,
						// where leaving it would make the merged layer ambiguous.
						else ops.push({ op: 'unset', path: [...layerPath, key] });
					}
				}
				if (draft.maxTokens !== undefined) {
					const text = draft.maxTokens;
					if (text === '') ops.push({ op: 'unset', path: [...layerPath, 'maxTokens'] });
					else ops.push({ op: 'set', path: [...layerPath, 'maxTokens'], value: Number(text) });
				}
				if (draft.headroomTokens !== undefined) {
					const text = draft.headroomTokens;
					// Blank removes the key rather than storing 0: 0 is a real policy
					// ("no reserve"), while blank means "inherit the layer below".
					if (text === '') ops.push({ op: 'unset', path: [...layerPath, 'headroomTokens'] });
					else ops.push({ op: 'set', path: [...layerPath, 'headroomTokens'], value: Number(text) });
				}
				if (draft.summarizationModel !== undefined) {
					// `auto` is a real stored value, not an absence: writing it back is
					// what lets the user return to inheriting the conversation model
					// without also losing the explicit override they had chosen before.
					ops.push({ op: 'set', path: [...layerPath, 'summarizationModel'], value: draft.summarizationModel });
				}
				if (draft.summarizationFallback !== undefined) {
					// An emptied chain is unset, not stored as `[]`: the host resolver
					// treats a missing field as "no fallback" and an empty list the same,
					// but leaving `[]` in the file would make the layer look like it
					// overrides the chain when it means to inherit one.
					if (draft.summarizationFallback.length === 0) ops.push({ op: 'unset', path: [...layerPath, 'summarizationFallback'] });
					else ops.push({ op: 'set', path: [...layerPath, 'summarizationFallback'], value: [...draft.summarizationFallback] });
				}
				if (draft.auto !== undefined) ops.push({ op: 'set', path: [...layerPath, 'auto'], value: draft.auto });
				if (ops.length === 0) return setDraft({});
				setError(null);
				try {
					if (!(await props.mutate(ops))) throw new Error(t('writeRefused'));
					setDraft({});
				} catch (failure) {
					setError(failure?.message ?? String(failure));
				}
			};

			/**
			 * The fields that exist in two units, and so have two keys to clear.
			 *
			 * Only these may be expanded through `formsOf`. Applying it to every
			 * reset produced a bogus sibling for each single-unit field — resetting
			 * `maxTokens` also unset `maxTokensTokens`, and a chain reset would unset
			 * `summarizationFallbackTokens`. Unsetting a key that cannot exist is not
			 * harmless: it writes a path into the operator's document that the host
			 * resolver then has to reject or ignore.
			 */
			const UNIT_PAIRED = new Set(['threshold', 'retain']);

			const resetField = async (field) => {
				setError(null);
				// Both units, because either may be the one this layer states.
				const keys = UNIT_PAIRED.has(field) ? formsOf(field) : [field];
				const ops = keys.map((key) => ({ op: 'unset', path: [...layerPath, key] }));
				try {
					if (!(await props.mutate(ops))) throw new Error(t('writeRefused'));
					setDraft((current) => {
						const next = { ...current };
						delete next[field];
						return next;
					});
				} catch (failure) {
					setError(failure?.message ?? String(failure));
				}
			};

			/**
			 * Edit the staged fallback chain.
			 *
			 * Staged rather than written: the chain is one array, so adding three
			 * routes should be one commit — three writes would put the document
			 * through two intermediate states, and each is a chain the host resolver
			 * could reject (a chain whose first entry is the primary route, say).
			 *
			 * @param change - receives the current chain, returns the next one.
			 */
			const editChain = (change) => setDraft((current) => ({ ...current, summarizationFallback: change(current.summarizationFallback ?? chain) }));

			const model = resolved.summarizationModel;
			// 与同组件的 chain / autoShown 一致：草稿优先，否则回读 resolved。
			// 这样用户刚选中的值会立刻回显，且 resetField 删除草稿后仍会回到 resolved。
			const modelText = draft.summarizationModel ?? (model === undefined || model === '' ? 'auto' : model);
			/**
			 * The fallback chain shown in the editor: the draft while one is staged,
			 * otherwise the layer's resolved chain.
			 *
			 * Resolved (not just the user layer) so the row shows the chain this target
			 * will actually use, which is the whole point of showing it at all.
			 */
			const chain = draft.summarizationFallback ?? resolved.summarizationFallback ?? [];
			const autoEnabled = resolved.auto ?? (layer === null ? undefined : snapshot?.value?.default?.auto) ?? snapshot?.value?.auto ?? true;
			const draftedAuto = draft.auto;
			const autoShown = draftedAuto === undefined ? autoEnabled : draftedAuto;

			/**
			 * The catalog's flat `provider/model` options.
			 *
			 * A group with no models still contributes its provider: an empty
			 * catalog is a route that can serve, and a route the user configured
			 * a summarization model for must not silently vanish from the list.
			 * The value's shape is the same one `policy.js` validates
			 * (`assertModelRef`), so the picker cannot produce a document the
			 * host rejects.
			 */
			const options = [];
			for (const group of catalog?.groups ?? []) {
				for (const entry of group.models ?? []) options.push({ value: `${group.id}/${entry.id}`, label: `${group.name} · ${entry.name}` });
				if ((group.models ?? []).length === 0) options.push({ value: `${group.id}/`, label: group.name, disabled: true });
			}

			/**
			 * Routes the catalog knows that have no layer yet.
			 *
			 * The same catalog the model picker reads, so a route offered here
			 * is one this host can actually serve. While it is still loading —
			 * or when it cannot be read at all — the control falls back to a
			 * free-text id, because "the catalog failed" must not mean "you
			 * cannot configure a provider".
			 */
			const seenRoutes = new Set(routes.map((route) => route.toLowerCase()));
			const routeChoices = [];
			for (const group of catalog?.groups ?? []) {
				const key = group.id.toLowerCase();
				if (seenRoutes.has(key)) continue;
				seenRoutes.add(key);
				routeChoices.push({ id: group.id, label: group.name ?? group.id });
			}
			const stagedRoute = candidate.trim();

			/**
			 * The route the primary summarization call will use, when this card can
			 * know it.
			 *
			 * An explicit `summarizationModel` names it outright. Under `auto` the
			 * primary is the *conversation's* routed model, which this settings card
			 * has no way to read — so the filter below is simply absent, and the host
			 * resolver stays the authority: it rejects a chain entry naming the
			 * resolved primary, and this card surfaces that as a save error. Hiding
			 * routes on a guess would be worse than letting the host speak.
			 */
			const primaryRoute = modelText === 'auto' ? undefined : modelText;
			/** Catalog routes a chain entry may name: not the known primary, not already in the chain. */
			const chainChoices = options.filter((option) => option.value !== primaryRoute && !chain.includes(option.value));
			const stagedChainEntry = candidateSelection.trim();
			const stagedChainValid =
				stagedChainEntry.length > 0 && stagedChainEntry !== primaryRoute && !chain.includes(stagedChainEntry);

			// The engine's own report, so "saved" and "in force" are two different
			// lines on screen. A document that never reached the engine used to look
			// exactly like one that did.
			const engineState = props.useEngineRuntime?.();
			// The engine reports the global default layer it resolved; the card
			// compares against that layer, whichever layer is being edited below.
			const engine = engineReport(
				engineState?.value,
				{ thresholdRatio: snapshot?.value?.default?.threshold, thresholdTokens: snapshot?.value?.default?.thresholdTokens },
				t,
			);
			const presets = presetsText(engineState?.value, t);
			const validationMessage = thresholdInvalid || retainInvalid
				? t('invalid')
				: ordering
					? t('retainAbove')
					: maxTokensInvalid
						? t('maxTokensInvalid')
						: headroomInvalid
							? t('headroomInvalid')
							: null;
			return jsx.jsxs('div', {
				className: 'ccWrap cccCard',
				children: [
					jsx.jsxs('div', {
						className: 'cccHead',
						children: [
							jsx.jsxs('div', {
								className: 'cccHeadText',
								children: [
									jsx.jsx('span', { className: 'cccTitle', children: t('title') }),
									jsx.jsx('p', { className: 'ccHint', children: t('hint') }),
								],
							}),
							jsx.jsxs('label', {
								className: 'cccToggle',
								children: [
									jsx.jsx('span', { className: 'cccToggleLabel', children: t('enable') }),
									user.auto !== undefined ? jsx.jsx('button', { type: 'button', className: 'ccReset', disabled: locked, onClick: () => resetField('auto'), children: t('reset') }) : null,
									jsx.jsx('input', {
										type: 'checkbox',
										className: 'ccCheck cccSwitch',
										checked: autoShown,
										'aria-label': t('enable'),
										disabled: locked,
										onChange: (event) => setDraft((current) => ({ ...current, auto: event.target.checked })),
									}),
								],
							}),
						],
					}),
					autoShown ? null : jsx.jsx('p', { className: 'cccNote', children: t('enableHint') }),
					jsx.jsxs('div', {
						className: engine.level === 'missing' || engine.level === 'warn' ? 'cccStatusBox cccStatusBoxAlert' : 'cccStatusBox',
						children: [
							jsx.jsxs('p', {
								className: engine.level === 'missing' || engine.level === 'warn' ? 'cccEngine cccEngineErr' : 'cccEngine',
								children: [
									jsx.jsx('span', {
										className: engine.level === 'ok' ? 'ccbDot' : 'ccbDot ccbDotErr',
									}),
									`${t('engineLabel')}: ${
										engine.level === 'missing'
											? t('engineMissing')
											: `${engine.text}${engine.mismatch ? ` — ${t('engineMismatch')}` : ''}`
									}`,
								],
							}),
							presets === null
								? null
								: jsx.jsx('p', {
										className: 'cccEngine',
										children: `${t('presetsLabel')}: ${presets} — ${t('presetsHint')}`,
									}),
						],
					}),
					locked ? jsx.jsx('p', { className: 'ccError', children: t('memoryNote') }) : null,
					jsx.jsxs('div', {
						className: 'cccSection',
						children: [
							jsx.jsxs('div', {
								className: 'cccGrid2',
								children: [
									jsx.jsxs('div', {
										className: 'cccField',
										children: [
											jsx.jsxs('div', {
												className: 'cccFieldHead',
												children: [
													jsx.jsx('span', { className: 'cccFieldLabel', children: t('layer') }),
													layer !== null && userKeysOf(layer).length > 0
														? jsx.jsx('button', {
																type: 'button',
																className: 'ccReset',
																disabled: locked,
																onClick: () => void removeLayer(),
																children: t('layerRemove'),
															})
														: null,
												],
											}),
											jsx.jsxs('select', {
												className: 'ccSelect',
												'aria-label': t('layer'),
												value: layer === null ? '' : (routes.find((id) => id.toLowerCase() === layer.toLowerCase()) ?? layer),
												onChange: (event) => selectLayer(event.target.value === '' ? null : event.target.value),
												children: [
													jsx.jsx('option', { value: '', children: t('pLayerDefault') }),
													layer !== null && !routes.some((id) => id.toLowerCase() === layer.toLowerCase())
														? jsx.jsx('option', { value: layer, children: layer })
														: null,
													routes.map((id) =>
														jsx.jsx(
															'option',
															{
																value: id,
																children: userKeysOf(id).length > 0 ? `${id} · ${t('pUser')}` : id,
															},
															id,
														),
													),
												],
											}),
										],
									}),
									jsx.jsxs('div', {
										className: 'cccField',
										children: [
											jsx.jsx('div', {
												className: 'cccFieldHead',
												children: jsx.jsx('span', { className: 'cccFieldLabel', children: t('layerAdd') }),
											}),
											jsx.jsxs('div', {
												className: 'cccInlineControl',
												children: [
													routeChoices.length > 0
														? jsx.jsxs('select', {
																className: 'ccSelect',
																'aria-label': t('layerAdd'),
																disabled: locked,
																value: '',
																onChange: (event) => addLayer(event.target.value),
																children: [
																	jsx.jsx('option', { value: '', children: t('layerPick') }),
																	routeChoices.map((choice) =>
																		jsx.jsx('option', { value: choice.id, children: choice.label }, choice.id),
																	),
																],
															})
														: jsx.jsx('input', {
																className: 'ccInput ccInputWide',
																placeholder: t('layerRoute'),
																disabled: locked,
																value: candidate,
																'aria-label': t('layerAdd'),
																onChange: (event) => setCandidate(event.target.value),
															}),
													jsx.jsx('button', {
														type: 'button',
														className: 'cccBtn',
														disabled: locked || stagedRoute === '',
														onClick: () => addLayer(stagedRoute),
														children: t('layerAddButton'),
													}),
												],
											}),
										],
									}),
								],
							}),
							jsx.jsx('p', { className: 'cccNote', children: t('layerAddHint') }),
						],
					}),
					jsx.jsx('div', {
						className: 'cccSection',
						children: jsx.jsxs('div', {
							className: 'cccGrid2',
							children: [
								jsx.jsx(RatioField, {
									label: t('threshold'),
									text: textOf('threshold'),
									overridden: overriddenOf('threshold'),
									placeholder: baseText('threshold', '0.8'),
									disabled: locked,
									invalid: thresholdInvalid,
									onEdit: (text) => setDraft((current) => ({ ...current, threshold: text })),
									onReset: () => void resetField('threshold'),
									t,
								}),
								jsx.jsx(RatioField, {
									label: t('retain'),
									text: textOf('retain'),
									overridden: overriddenOf('retain'),
									placeholder: baseText('retain', '0.16'),
									disabled: locked,
									invalid: retainInvalid || ordering,
									onEdit: (text) => setDraft((current) => ({ ...current, retain: text })),
									onReset: () => void resetField('retain'),
									t,
								}),
								jsx.jsx(RatioField, {
									label: t('maxTokens'),
									text: textOf('maxTokens'),
									overridden: user.maxTokens !== undefined,
									placeholder: baseText('maxTokens', '8192'),
									disabled: locked,
									invalid: maxTokensInvalid,
									onEdit: (text) => setDraft((current) => ({ ...current, maxTokens: text })),
									onReset: () => void resetField('maxTokens'),
									t,
								}),
								jsx.jsx(RatioField, {
									label: t('headroom'),
									text: headroomText,
									overridden: user.headroomTokens !== undefined,
									placeholder: t('headroomHint'),
									disabled: locked,
									invalid: headroomInvalid,
									onEdit: (text) => setDraft((current) => ({ ...current, headroomTokens: text })),
									onReset: () => void resetField('headroomTokens'),
									t,
								}),
							],
						}),
					}),
					jsx.jsxs('div', {
						className: 'cccSection',
						children: [
							jsx.jsxs('div', {
								className: 'cccField',
								children: [
									jsx.jsxs('div', {
										className: 'cccFieldHead',
										children: [
											jsx.jsx('span', { className: 'cccFieldLabel', children: t('model') }),
											user.summarizationModel !== undefined
												? jsx.jsx('button', {
														type: 'button',
														className: 'ccReset',
														disabled: locked,
														onClick: () => void resetField('summarizationModel'),
														children: t('reset'),
													})
												: null,
										],
									}),
									jsx.jsxs('select', {
										className: 'ccSelect',
										'aria-label': t('model'),
										disabled: locked,
										value: modelText,
										onChange: (event) => {
											const value = event.target.value;
											setDraft((current) => ({ ...current, summarizationModel: value }));
										},
										children: [
											jsx.jsx('option', { value: 'auto', children: t('modelAuto') }),
											options.map((option) =>
												jsx.jsx('option', { value: option.value, disabled: option.disabled, children: option.label }, option.value),
											),
											// A stored model whose route has since disappeared must stay
											// selectable, otherwise merely opening the card would look like
											// an edit and saving would silently drop the operator's choice.
											options.some((option) => option.value === modelText) || modelText === 'auto'
												? null
												: jsx.jsx('option', { value: modelText, children: `${modelText}（${t('modelEmpty')}）` }),
										],
									}),
									// `undefined` is still loading, `null` a failed read, an object the list.
									// The condition used to be inverted: the loading line rendered once
									// the catalog had resolved and never while it was pending (2026-11-30).
									catalog === undefined
										? jsx.jsx('p', { className: 'cccNote', children: t('modelLoading') })
										: catalog === null
											? jsx.jsx('p', { className: 'cccNote', children: t('modelFailed') })
											: null,
								],
							}),
							// ── 摘要模型的 fallback 链 ────────────────────────────────
							// 顺序即语义：从强到弱依次尝试，最强的免费大模型在前、收费的在后。
							// 单向不可逆，所以每一行都给出上移/下移，而不是只让用户删了重加。
							jsx.jsxs('div', {
								className: 'cccChainBox',
								children: [
									jsx.jsxs('div', {
										className: 'cccFieldHead',
										children: [
											jsx.jsx('span', { className: 'cccFieldLabel', children: t('fallback') }),
											user.summarizationFallback !== undefined
												? jsx.jsx('button', {
														type: 'button',
														className: 'ccReset',
														disabled: locked,
														onClick: () => void resetField('summarizationFallback'),
														children: t('reset'),
													})
												: null,
										],
									}),
									jsx.jsx('p', { className: 'cccNote', children: t('fallbackOrder') }),
									chain.length === 0
										? jsx.jsx('p', { className: 'cccNote', children: t('fallbackNone') })
										: jsx.jsx('div', {
												className: 'cccChainList',
												children: chain.map((entry, index) =>
													jsx.jsxs(
														'div',
														{
															className: 'ccChainRow',
															children: [
																jsx.jsx('span', { className: 'ccChainIndex', children: String(index + 1) }),
																jsx.jsx('span', { className: 'ccChainValue', children: entry }),
																jsx.jsx('button', {
																	type: 'button',
																	className: 'cccMiniBtn',
																	disabled: locked || index === 0,
																	'aria-label': t('fallbackUp'),
																	onClick: () => editChain((current) => moveIn(current, index, -1)),
																	children: '↑',
																}),
																jsx.jsx('button', {
																	type: 'button',
																	className: 'cccMiniBtn',
																	disabled: locked || index === chain.length - 1,
																	'aria-label': t('fallbackDown'),
																	onClick: () => editChain((current) => moveIn(current, index, 1)),
																	children: '↓',
																}),
																jsx.jsx('button', {
																	type: 'button',
																	className: 'cccMiniBtn',
																	disabled: locked,
																	'aria-label': t('fallbackRemove'),
																	onClick: () => editChain((current) => current.filter((_, position) => position !== index)),
																	children: t('fallbackRemove'),
																}),
															],
														},
														`${entry}-${index}`,
													),
												),
											}),
									jsx.jsxs('div', {
										className: 'cccInlineControl',
										children: [
											jsx.jsxs('select', {
												className: 'ccSelect',
												'aria-label': t('fallbackAdd'),
												disabled: locked || chainChoices.length === 0,
												value: candidateSelection,
												onChange: (event) => setCandidateSelection(event.target.value),
												children: [
													jsx.jsx('option', { value: '', children: t('fallbackPick') }),
													chainChoices.map((option) =>
														jsx.jsx('option', { value: option.value, children: option.label }, option.value),
													),
												],
											}),
											jsx.jsx('button', {
												type: 'button',
												className: 'cccBtn',
												disabled: locked || !stagedChainValid,
												onClick: () => {
													editChain((current) => [...current, stagedChainEntry]);
													setCandidateSelection('');
												},
												children: t('fallbackAdd'),
											}),
										],
									}),
									chainChoices.length === 0 ? jsx.jsx('p', { className: 'cccNote', children: t('fallbackNoChoices') }) : null,
								],
							}),
						],
					}),
					validationMessage === null ? null : jsx.jsx('p', { className: 'ccError', children: validationMessage }),
					error === null ? null : jsx.jsx('p', { className: 'ccError', children: error }),
					!dirty
						? null
						: jsx.jsxs('div', {
								className: 'cccActions',
								children: [
									jsx.jsx('button', {
										type: 'button',
										className: 'cccBtn',
										onClick: () => {
											setDraft({});
											setError(null);
										},
										children: t('discard'),
									}),
									jsx.jsx('button', {
										type: 'button',
										className: 'cccBtn cccBtnPrimary',
										disabled: blocked || locked,
										onClick: () => void commit(),
										children: t('save'),
									}),
								],
							}),
				],
			});
		}

		// ── 会话头部指示器：当前会话正在跑什么压缩策略 ─────────────────────
		//
		// Inlined view of `lib/client-policy.js`: this file is served verbatim and
		// cannot `import`. `test/client-policy.test.js` extracts these declarations and
		// asserts they match the module AND agree with the host's `policy.js`, so this
		// cannot silently drift from what the engine resolves.

		/** The literal `auto` sentinel, meaning "inherit the conversation's own model". */
		const AUTO = 'auto';

		/** `compaction-basic`'s own default trigger ratio, shown when no layer states one. */
		const ENGINE_DEFAULT_THRESHOLD = 0.8;

		/** `compaction-basic`'s own default retention ratio. */
		const ENGINE_DEFAULT_RETAIN = 0.16;

		/**
		 * Minimum room a compaction must free, mirrored from the host's
		 * `policy.js` (which cannot be imported here — this bundle is served
		 * verbatim and has no module graph). The panel states the shortfall
		 * instead of leaving the operator to infer it from two numbers.
		 */
		const MIN_COMPACT_GAP_TOKENS = 8192;

		function isPlainObject(value) {
			return typeof value === 'object' && value !== null && !Array.isArray(value);
		}

		function routeOf(modelSelection) {
			const candidate = modelSelection?.lastUsed ?? modelSelection?.next;
			if (!isPlainObject(candidate)) return undefined;
			const { provider, model } = candidate;
			if (typeof provider !== 'string' || provider.length === 0) return undefined;
			if (typeof model !== 'string' || model.length === 0) return undefined;
			return { provider, model };
		}

		function layersOf(value, user, target) {
			const key = target?.provider?.toLowerCase();
			const matches = (entry) => entry?.provider?.toLowerCase() === key && entry?.model === target?.model;
			const override = Array.isArray(value?.models) ? value.models.find(matches) : undefined;
			const userOverride = Array.isArray(user?.models) ? user.models.find(matches) : undefined;
			const routeName = target?.provider;
			const providerLayer = (document) => Object.entries(document?.providers ?? {}).find(([id]) => id.toLowerCase() === key)?.[1];
			const route = providerLayer(value);
			const userRoute = providerLayer(user);
			return {
				routeName,
				layers: [
					{ kind: 'model', layer: override, user: userOverride !== undefined },
					{ kind: 'provider', layer: route, user: userRoute !== undefined },
					{ kind: 'default', layer: value?.default, user: user?.default !== undefined },
				],
			};
		}

		function resolveView(value, user, target) {
			const { routeName, layers } = layersOf(value, user, target);
			const pick = (field) => {
				for (const candidate of layers) {
					const declared = candidate.layer?.[field];
					if (declared !== undefined) {
						return { value: declared, source: candidate.kind, overridden: candidate.user };
					}
				}
				return { value: undefined, source: 'engine', overridden: false };
			};
			/** The winning declaration of a field that may be stated in either unit. */
			const pickForm = (ratioKey, tokensKey) => {
				for (const candidate of layers) {
					const layer = candidate.layer;
					if (layer === undefined) continue;
					if (layer[tokensKey] !== undefined) {
						return { value: layer[tokensKey], unit: 'tokens', source: candidate.kind, overridden: candidate.user };
					}
					if (layer[ratioKey] !== undefined) {
						return { value: layer[ratioKey], unit: 'ratio', source: candidate.kind, overridden: candidate.user };
					}
				}
				return { value: undefined, unit: 'ratio', source: 'engine', overridden: false };
			};

			const threshold = pickForm('threshold', 'thresholdTokens');
			const retain = pickForm('retain', 'retainTokens');
			const maxTokens = pick('maxTokens');
			const summarization = pick('summarizationModel');
			const fallback = pick('summarizationFallback');
			// Its own field, not a second name for the derived `gapTokens` below: this is
			// the engine's reserve *below the threshold*, and an operator who set it needs
			// to see it. The gap is computed from the two budgets and means something else
			// entirely, which is why the derived one was renamed.
			const headroom = pick('headroomTokens');

			return {
				target,
				routeName,
				auto: pick('auto').value ?? value?.auto ?? true,
				thresholdRatio: threshold.unit === 'ratio' ? threshold.value : undefined,
				retainRatio: retain.unit === 'ratio' ? retain.value : undefined,
				thresholdTokens: threshold.unit === 'tokens' ? threshold.value : undefined,
				retainTokens: retain.unit === 'tokens' ? retain.value : undefined,
				/** The winning declarations themselves, units included. */
				declared: { threshold, retain },
				maxTokens: maxTokens.value,
				summarizationModel: summarization.value ?? AUTO,
				/** The winning layer's ordered chain, or empty when no layer states one. */
				summarizationFallback: fallback.value ?? [],
				headroomTokens: headroom.value,
				source: {
					threshold: threshold.source,
					retain: retain.source,
					maxTokens: maxTokens.source,
					summarizationModel: summarization.source,
					summarizationFallback: fallback.source,
					headroomTokens: headroom.source,
				},
				/** Per-field provenance, including whether the user layer stated it. */
				fields: {
					threshold,
					retain,
					maxTokens,
					summarizationModel: summarization,
					summarizationFallback: fallback,
					headroomTokens: headroom,
				},
				/** Whether any layer for this target came from the user document. */
				overridden: layers.some((candidate) => candidate.user),
			};
		}

		function budgetsOf(view, contextWindow) {
			const window = typeof contextWindow === 'number' && Number.isFinite(contextWindow) ? contextWindow : undefined;
			const tokensOf = (absolute, ratio, fallbackRatio) => {
				if (typeof absolute === 'number') return absolute;
				if (window === undefined) return null;
				const effective = typeof ratio === 'number' ? ratio : fallbackRatio;
				return Math.floor(window * effective);
			};
			const thresholdTokens = tokensOf(view.thresholdTokens, view.thresholdRatio, ENGINE_DEFAULT_THRESHOLD);
			const retainTokens = tokensOf(view.retainTokens, view.retainRatio, ENGINE_DEFAULT_RETAIN);
			return {
				thresholdTokens,
				retainTokens,
				/**
				 * What a compaction would free. Below `MIN_COMPACT_GAP_TOKENS` the summary can
				 * end up no smaller than what it replaces, so the view says so.
				 *
				 * Named `gapTokens`, not `headroomTokens`: the engine's own `headroomTokens` is
				 * the reserve *below the threshold* and is a configurable knob, so sharing the
				 * name would make the panel's derived number indistinguishable from a setting.
				 */
				gapTokens: thresholdTokens === null || retainTokens === null ? null : thresholdTokens - retainTokens,
			};
		}

		/** Count tokens the way the conversation's own meter does (K / M). */
		function tokenText(value) {
			if (value === null || value === undefined) return '—';
			if (value < 1000) return String(value);
			const scaled = (candidate) => (candidate >= 100 ? String(Math.round(candidate)) : String(Math.round(candidate * 10) / 10));
			if (value < 1e6) return `${scaled(value / 1e3)}K`;
			return `${scaled(value / 1e6)}M`;
		}

		/** `0.2` → `20%`, without trailing zeroes. */
		function ratioText(ratio) {
			if (typeof ratio !== 'number') return null;
			return `${Math.round(ratio * 1000) / 10}%`;
		}

		/** Panel copy for one policy field's winning layer. */
		function layerText(t, source, overridden) {
			const name =
				source === 'model'
					? t('pLayerModel')
					: source === 'provider'
						? t('pLayerProvider')
						: source === 'default'
							? t('pLayerDefault')
							: t('pLayerEngine');
			return overridden ? `${name} · ${t('pUser')}` : name;
		}

		/**
		 * One panel row: label, effective value, and the layer that produced it.
		 *
		 * @param props - row content; `hint` renders under the label as the
		 * explanation, `unit` as a muted suffix on the value.
		 */
		/**
		 * What the engine says it applies, next to what the document says.
		 *
		 * `runtime` is the engine's report from the companion's volatile cell.
		 * `level` is `ok` when it matches the document, `warn` when it does not
		 * (the Win11 state: card 42 %, engine 80 %), `missing` when no engine has
		 * reported, and `none` while the report has not been read yet.
		 */
		function engineReport(runtime, view, t) {
			if (runtime === undefined) return { level: 'missing', text: t('engineUnknown') };
			// Either unit, tokens first — the resolver's own precedence. A document can
			// carry both (a ratio from the composition base under a token override
			// the card saved); showing the ratio would name the number the engine
			// is *not* applying. And a token-only policy must not degrade to a bare
			// source name.
			const budget = (ratio, tokens) => (tokens !== undefined ? tokenText(tokens) : ratio !== undefined ? ratioText(ratio) : null);
			const text = [budget(runtime.threshold, runtime.thresholdTokens), budget(runtime.retain, runtime.retainTokens), runtime.source].filter(Boolean).join(' · ');
			const declared = view.thresholdTokens ?? view.thresholdRatio ?? undefined;
			const applied = runtime.thresholdTokens ?? runtime.threshold ?? undefined;
			const mismatch = declared !== undefined && applied !== undefined && declared !== applied;
			return { level: mismatch ? 'warn' : 'ok', text, mismatch };
		}

		/**
		 * Which agent presets had their stock engine swapped for this one.
		 *
		 * `runtime.presets` is written by the preset-takeover row through the
		 * engine's report; `undefined` means that row is not mounted, and the
		 * line is omitted rather than shown empty.
		 */
		function presetsText(runtime, t) {
			if (!Array.isArray(runtime?.presets)) return null;
			return runtime.presets.length === 0 ? t('presetsNone') : runtime.presets.join(', ');
		}

		function KeyLabel(props) {
			const { label, hint } = props;
			if (hint === undefined) return jsx.jsx('span', { className: 'ccbKey', children: label });
			return jsx.jsxs('span', {
				className: 'ccbKeyWrap',
				tabIndex: 0,
				children: [
					jsx.jsx('span', { className: 'ccbKey', children: label }),
					jsx.jsx('span', { className: 'ccbTip', role: 'tooltip', children: hint }),
				],
			});
		}

		function PolicyRow(props) {
			const { label, value, source, hint, unit } = props;
			return jsx.jsxs('div', {
				className: 'ccbRow',
				children: [
					jsx.jsx(KeyLabel, { label, hint }),
					jsx.jsxs('span', {
						className: 'ccbVal',
						children: [
							value,
							unit === undefined ? null : jsx.jsx('span', { className: 'ccbHint', children: ` ${unit}` }),
							source === undefined ? null : jsx.jsx('span', { className: 'ccbSrc', children: ` · ${source}` }),
						],
					}),
				],
			});
		}

		/**
		 * Read one session projection with a plain subscription: the indicator must
		 * follow the live session, not a snapshot taken when it mounted.
		 */
		function useSessionProjection(session, key) {
			const face = session?.projections?.faceOf(key);
			const [value, setValue] = react.useState(() => face?.getSnapshot());
			react.useEffect(() => {
				if (face === undefined || typeof face.subscribe !== 'function') return undefined;
				setValue(face.getSnapshot());
				return face.subscribe(() => setValue(face.getSnapshot()));
			}, [face]);
			return value;
		}

		/**
		 * The route that actually wrote the most recent compaction's summary, read
		 * live from the session's own event window.
		 *
		 * @param param0 - `{ session }`, the object `useSession()` returns.
		 * @returns the last summary's route and cost, or `undefined`.
		 */
		function useLastCompaction({ session } = {}) {
			const source = session?.eventSource;
			const [value, setValue] = react.useState(() => lastCompactionOf(source));
			react.useEffect(() => {
				if (source === undefined || typeof source.subscribe !== 'function') return undefined;
				setValue(lastCompactionOf(source));
				return source.subscribe(() => setValue(lastCompactionOf(source)));
			}, [source]);
			return value;
		}

		/** Read the last `compaction/summary` entry out of one event window. */
		function lastCompactionOf(source) {
			const snapshot = typeof source?.getSnapshot === 'function' ? source.getSnapshot() : undefined;
			const entries = Array.isArray(snapshot?.entries) ? snapshot.entries : undefined;
			if (entries === undefined) return undefined;
			for (let index = entries.length - 1; index >= 0; index -= 1) {
				const entry = entries[index];
				if (entry?.type !== 'event') continue;
				const event = entry.event;
				if (event?.type !== 'compaction/summary') continue;
				const data = event.data;
				if (!isPlainObject(data)) continue;
				const { provider, model } = data;
				if (typeof provider !== 'string' || provider.length === 0) continue;
				if (typeof model !== 'string' || model.length === 0) continue;
				const usage = isPlainObject(data.usage) ? data.usage : undefined;
				return {
					provider,
					model,
					manual: data.sourceCommandId !== undefined && data.sourceCommandId !== null,
					itemCount: Array.isArray(data.shadowedSeqs) ? data.shadowedSeqs.length : null,
					tokenCount: typeof data.shadowedTokenCount === 'number' ? data.shadowedTokenCount : null,
					usage,
					time: typeof event.time === 'number' ? event.time : 0,
				};
			}
			return undefined;
		}

		/**
		 * Whether a compaction run is currently in flight: true when the newest
		 * compaction lifecycle event in the session window is `compaction/start`
		 * with no matching completion event after it.
		 */
		function isCompactingOf(source) {
			const snapshot = typeof source?.getSnapshot === 'function' ? source.getSnapshot() : undefined;
			const entries = Array.isArray(snapshot?.entries) ? snapshot.entries : undefined;
			if (entries === undefined) return false;
			for (let index = entries.length - 1; index >= 0; index -= 1) {
				const entry = entries[index];
				if (entry?.type !== 'event') continue;
				const type = entry.event?.type;
				if (type === 'compaction/start') return true;
				if (type === 'compaction/end' || type === 'compaction/summary' || type === 'session/end-seed') {
					return false;
				}
			}
			return false;
		}

		/** Live boolean tracking whether this session is actively compacting right now. */
		function useCompactionActivity({ session } = {}) {
			const source = session?.eventSource;
			const [active, setActive] = react.useState(() => isCompactingOf(source));
			react.useEffect(() => {
				if (source === undefined || typeof source.subscribe !== 'function') return undefined;
				setActive(isCompactingOf(source));
				return source.subscribe(() => setActive(isCompactingOf(source)));
			}, [source]);
			return active;
		}

		/** Switch to this plugin's settings section if the Settings modal is already open. */
		function selectSettingsSection(label) {
			if (typeof document === 'undefined' || !label) return false;
			const navButtons = document.querySelectorAll('nav button, [role="tablist"] button, aside button');
			for (const button of navButtons) {
				if ((button.textContent ?? '').trim() === label) {
					button.click();
					return true;
				}
			}
			return false;
		}

		/** Plugin detail page header action: scroll smoothly down to the config card. */
		function JumpToConfigButton(props) {
			const { t } = props;
			const jump = () => {
				const el = typeof document === 'undefined' ? null : document.querySelector('.cccCard');
				if (el !== null && typeof el.scrollIntoView === 'function') {
					el.scrollIntoView({ behavior: 'smooth', block: 'start' });
				}
			};
			return jsx.jsx('button', {
				type: 'button',
				className: 'cccJumpBtn',
				onClick: jump,
				children: t('jumpToConfig'),
			});
		}

		/**
		 * In-session indicator for the policy this conversation is actually
		 * running under:
		 *   - Subtle progress fill showing current context / compaction threshold
		 *   - Approaching-trigger amber state (>= 80% of threshold)
		 *   - Live wave animation + pulsing dot while `compaction/start` is active
		 *   - Honest red alert pill when the engine is not mounted or out of sync
		 *   - Decluttered popover with hover tooltips, inline quick-edit for
		 *     auto / threshold / retain, one-click jump to full settings, and a
		 *     collapsed-by-default "More details" disclosure.
		 */
		function CompactionBadge(props) {
			const { t, usePolicy, useSession, mutate, openConfig } = props;
			// Keep `open` as the FIRST useState call (index 0) so tests and hook order
			// remain independent of injected hooks.
			const [open, setOpen] = react.useState(false);
			const [detailsOpen, setDetailsOpen] = react.useState(false);
			const [quickDraft, setQuickDraft] = react.useState({});
			const [quickError, setQuickError] = react.useState(null);
			const rootRef = react.useRef(null);
			const policy = usePolicy((value) => value);
			const engineState = props.useEngineRuntime?.();
			const policyKnown = policy !== undefined && policy !== null && policy.status !== 'unavailable';
			const session = useSession();
			const pressure = useSessionProjection(session, 'contextPressure');
			const selection = useSessionProjection(session, 'modelSelection');
			const last = useLastCompaction({ session });
			const compacting = useCompactionActivity({ session });

			const view = resolveView(policy?.value, policy?.user, routeOf(selection));
			const contextWindow = pressure?.contextWindow;
			const budgets = budgetsOf(view, contextWindow);
			const used = pressure?.projectedTokens ?? pressure?.pressureTokens;

			react.useEffect(() => {
				if (!open) {
					setQuickDraft({});
					setQuickError(null);
					return undefined;
				}
				const onPointerDown = (event) => {
					if (event.target instanceof Node && rootRef.current?.contains(event.target) === true) return;
					setOpen(false);
				};
				const onKeyDown = (event) => {
					if (event.key === 'Escape') setOpen(false);
				};
				if (typeof document === 'undefined') return undefined;
				document.addEventListener('pointerdown', onPointerDown);
				document.addEventListener('keydown', onKeyDown);
				return () => {
					document.removeEventListener('pointerdown', onPointerDown);
					document.removeEventListener('keydown', onKeyDown);
				};
			}, [open]);

			const engineCompare = {
				thresholdRatio: policy?.value?.default?.threshold,
				thresholdTokens: policy?.value?.default?.thresholdTokens,
			};
			const badgeEngine = engineReport(engineState?.value, engineCompare, t);
			const engineAlert =
				badgeEngine.level === 'warn' ||
				(badgeEngine.level === 'missing' && engineState?.status === 'ready');

			const thresholdText = !policyKnown
				? '—'
				: (ratioText(
						view.thresholdRatio ??
							(budgets.thresholdTokens === null ? undefined : budgets.thresholdTokens / contextWindow),
					) ?? ratioText(ENGINE_DEFAULT_THRESHOLD));
			const autoOn = view.auto;

			const rawFill =
				autoOn &&
				policyKnown &&
				!engineAlert &&
				typeof used === 'number' &&
				typeof budgets.thresholdTokens === 'number' &&
				budgets.thresholdTokens > 0
					? Math.min(1, Math.max(0, used / budgets.thresholdTokens))
					: null;
			const fillPct = rawFill === null ? null : Math.round(rawFill * 100);
			const approaching = rawFill !== null && rawFill >= 0.8 && !compacting;

			const baseHeadline = !policyKnown
				? t('badgeUnknown')
				: autoOn
					? budgets.thresholdTokens === null
						? `${t('pThreshold')} ${thresholdText}`
						: `${thresholdText} · ${tokenText(budgets.thresholdTokens)}`
					: t('badgeOff');
			const headline = compacting
				? t('badgeCompacting')
				: engineAlert
					? `${baseHeadline} · ${badgeEngine.level === 'warn' ? t('badgeMismatch') : t('badgeInactive')}`
					: baseHeadline;
			const aria = `${t('badgeAria')}: ${headline}`;

			const badgeClass = [
				'ccbBadge',
				engineAlert
					? 'ccbBadgeAlert'
					: compacting
						? 'ccbBadgeCompacting'
						: approaching
							? 'ccbBadgeApproaching'
							: '',
			]
				.filter(Boolean)
				.join(' ');
			const dotClass = engineAlert
				? 'ccbDot ccbDotErr'
				: compacting
					? 'ccbDotIce'
					: !autoOn
						? 'ccbDot ccbOff'
						: approaching
							? 'ccbDot ccbDotBad ccbDotPulse'
							: badgeEngine.level === 'ok'
								? 'ccbDot'
								: 'ccbDot ccbDotBad';

			const lastSummary = last === undefined ? undefined : `${last.provider}/${last.model}`;
			const lastSummaryText =
				lastSummary === undefined ? undefined : `${lastSummary} · ${last.manual ? t('lastManual') : t('lastAuto')}`;

			const budgetText = (ratio, tokens, fallback) => {
				if (!policyKnown) return '—';
				const shown =
					typeof ratio === 'number'
						? ratio
						: typeof tokens === 'number' && Number.isFinite(contextWindow) && contextWindow > 0
							? tokens / contextWindow
							: undefined;
				const ratioPart = ratioText(shown) ?? ratioText(fallback);
				return tokens === null ? ratioPart : `${ratioPart} · ${tokenText(tokens)}`;
			};

			// ── 弹层快捷编辑：自动压缩开关 + 全局默认触发阈值 / 保留最近 ──────
			const locked = !policyKnown || policy?.mode === 'memory' || typeof mutate !== 'function';
			const higherLayerActive =
				view.fields.threshold.source === 'provider' ||
				view.fields.threshold.source === 'model' ||
				view.fields.retain.source === 'provider' ||
				view.fields.retain.source === 'model';
			const quickEditable = !locked && !higherLayerActive;

			const quickValueOf = (field) => {
				if (quickDraft[field] !== undefined) return quickDraft[field];
				const raw = policy?.value?.default?.[`${field}Tokens`] ?? policy?.value?.default?.[field];
				if (typeof raw === 'number') return String(raw);
				return field === 'threshold' ? String(ENGINE_DEFAULT_THRESHOLD) : String(ENGINE_DEFAULT_RETAIN);
			};

			const quickSuffixOf = (field, tokens) => {
				if (tokens === null) return null;
				const val = quickValueOf(field);
				if (val !== '' && !budgetInvalid(val) && unitOf(val) === 'tokens') {
					return Number.isFinite(contextWindow) && contextWindow > 0 ? ratioText(tokens / contextWindow) : null;
				}
				return tokenText(tokens);
			};
			const qThresholdText = quickValueOf('threshold');
			const qRetainText = quickValueOf('retain');
			const qThresholdSuffix = quickSuffixOf('threshold', budgets.thresholdTokens);
			const qRetainSuffix = quickSuffixOf('retain', budgets.retainTokens);
			const qThresholdInvalid = budgetInvalid(qThresholdText);
			const qRetainInvalid = budgetInvalid(qRetainText);
			const qOrdering =
				!qThresholdInvalid &&
				!qRetainInvalid &&
				qThresholdText !== '' &&
				qRetainText !== '' &&
				unitOf(qThresholdText) === unitOf(qRetainText) &&
				Number(qRetainText) >= Number(qThresholdText);
			const qBlocked = qThresholdInvalid || qRetainInvalid || qOrdering;
			const qDirty = Object.keys(quickDraft).length > 0;
			const qValidationMessage =
				qThresholdInvalid || qRetainInvalid ? t('invalid') : qOrdering ? t('retainAbove') : null;

			const commitQuick = async () => {
				if (qBlocked || !quickEditable) return;
				const ops = [];
				for (const field of ['threshold', 'retain']) {
					const text = quickDraft[field];
					if (text === undefined) continue;
					const forms = [field, `${field}Tokens`];
					const keep = text === '' ? undefined : unitOf(text) === 'tokens' ? forms[1] : forms[0];
					for (const key of forms) {
						if (key === keep) ops.push({ op: 'set', path: ['default', key], value: Number(text) });
						else ops.push({ op: 'unset', path: ['default', key] });
					}
				}
				if (ops.length === 0) return setQuickDraft({});
				setQuickError(null);
				try {
					if (!(await mutate(ops))) throw new Error(t('writeRefused'));
					setQuickDraft({});
				} catch (failure) {
					setQuickError(failure?.message ?? String(failure));
				}
			};

			const gap = budgets.gapTokens;
			const gapShort = gap !== null && gap < MIN_COMPACT_GAP_TOKENS;
			const targetText =
				view.target === undefined ? t('pTargetNone') : `${view.target.provider}/${view.target.model}`;
			const presets = presetsText(engineState?.value, t);

			return jsx.jsxs('span', {
				ref: rootRef,
				className: 'ccbRoot',
				children: [
					jsx.jsxs('button', {
						type: 'button',
						className: badgeClass,
						'aria-label': aria,
						'aria-haspopup': 'dialog',
						'aria-expanded': open,
						title: lastSummaryText === undefined ? aria : `${aria} (${t('lastSummary')}: ${lastSummaryText})`,
						onClick: () => setOpen(!open),
						children: [
							compacting
								? jsx.jsx('span', { className: 'ccbWave', 'aria-hidden': 'true' })
								: fillPct !== null
									? jsx.jsx('span', {
											className: approaching ? 'ccbFill ccbFillWarn' : 'ccbFill',
											style: { width: `${fillPct}%` },
											'aria-hidden': 'true',
										})
									: null,
							jsx.jsx('span', { className: dotClass }),
							jsx.jsx('span', { children: headline }),
						],
					}),
					!open
						? null
						: jsx.jsxs('div', {
								className: 'ccbPanel',
								role: 'dialog',
								'aria-label': t('badgeTitle'),
								children: [
									jsx.jsxs('div', {
										className: 'ccbHeader',
										children: [
											jsx.jsxs('div', {
												className: 'ccbHeaderText',
												children: [
													jsx.jsx('p', { className: 'ccbTitle', children: t('badgeTitle') }),
													jsx.jsx('p', {
														className: 'ccbTarget',
														title: `${t('pTarget')}: ${targetText}`,
														children: targetText,
													}),
												],
											}),
											typeof openConfig === 'function'
												? jsx.jsx('button', {
														type: 'button',
														className: 'ccbConfigBtn',
														onClick: () => {
															setOpen(false);
															openConfig();
														},
														children: t('openConfig'),
													})
												: null,
										],
									}),
									engineAlert
										? jsx.jsx('div', {
												className: 'ccbAlertBox',
												children: badgeEngine.level === 'warn' ? t('engineMismatch') : t('engineMissing'),
											})
										: null,
									!policyKnown ? jsx.jsx('p', { className: 'ccbWarn', children: t('badgeUnknownHint') }) : null,
									autoOn ? null : jsx.jsx('p', { className: 'ccbWarn', children: t('pOffHint') }),
									autoOn && gapShort ? jsx.jsx('p', { className: 'ccbWarn', children: t('pGapWarn') }) : null,
									jsx.jsxs('div', {
										className: 'ccbRows',
										children: [
											quickEditable
												? jsx.jsxs('div', {
														className: 'ccbRow',
														children: [
															jsx.jsx(KeyLabel, {
																label: t('pThreshold'),
																hint: t('pThresholdHint'),
															}),
															jsx.jsxs('span', {
																className: 'ccbVal',
																children: [
																	jsx.jsx('input', {
																		className: qThresholdInvalid
																			? 'ccbMiniInput ccbMiniInputInvalid'
																			: 'ccbMiniInput',
																		inputMode: 'decimal',
																		'aria-label': t('pThreshold'),
																		value: qThresholdText,
																		onChange: (event) =>
																			setQuickDraft((current) => ({
																				...current,
																				threshold: event.target.value,
																			})),
																	}),
																	qThresholdSuffix === null
																		? null
																		: jsx.jsx('span', {
																				className: 'ccbSrc',
																				children: qThresholdSuffix,
																			}),
																],
															}),
														],
													})
												: jsx.jsx(PolicyRow, {
														label: t('pThreshold'),
														hint: t('pThresholdHint'),
														value: budgetText(view.thresholdRatio, budgets.thresholdTokens, ENGINE_DEFAULT_THRESHOLD),
														source: layerText(t, view.fields.threshold.source, view.fields.threshold.overridden),
													}),
											quickEditable
												? jsx.jsxs('div', {
														className: 'ccbRow',
														children: [
															jsx.jsx(KeyLabel, {
																label: t('pRetain'),
																hint: t('pRetainHint'),
															}),
															jsx.jsxs('span', {
																className: 'ccbVal',
																children: [
																	jsx.jsx('input', {
																		className:
																			qRetainInvalid || qOrdering
																				? 'ccbMiniInput ccbMiniInputInvalid'
																				: 'ccbMiniInput',
																		inputMode: 'decimal',
																		'aria-label': t('pRetain'),
																		value: qRetainText,
																		onChange: (event) =>
																			setQuickDraft((current) => ({
																				...current,
																				retain: event.target.value,
																			})),
																	}),
																	qRetainSuffix === null
																		? null
																		: jsx.jsx('span', {
																				className: 'ccbSrc',
																				children: qRetainSuffix,
																			}),
																],
															}),
														],
													})
												: jsx.jsx(PolicyRow, {
														label: t('pRetain'),
														hint: t('pRetainHint'),
														value: budgetText(view.retainRatio, budgets.retainTokens, ENGINE_DEFAULT_RETAIN),
														source: layerText(t, view.fields.retain.source, view.fields.retain.overridden),
													}),
											qValidationMessage === null
												? null
												: jsx.jsx('p', { className: 'ccbWarn', children: qValidationMessage }),
											quickError === null ? null : jsx.jsx('p', { className: 'ccbWarn', children: quickError }),
											qDirty
												? jsx.jsxs('div', {
														className: 'ccbQuickBar',
														children: [
															jsx.jsx('button', {
																type: 'button',
																className: 'ccbQuickBtn',
																onClick: () => {
																	setQuickDraft({});
																	setQuickError(null);
																},
																children: t('quickCancel'),
															}),
															jsx.jsx('button', {
																type: 'button',
																className: 'ccbQuickBtn ccbQuickBtnPrimary',
																disabled: qBlocked,
																onClick: () => void commitQuick(),
																children: t('quickSave'),
															}),
														],
													})
												: null,
											!quickEditable && !locked
												? jsx.jsx('p', { className: 'ccbHint', children: t('quickLayerHint') })
												: null,
											budgets.thresholdTokens !== null
												? jsx.jsxs(react.Fragment, {
														children: [
															jsx.jsx(PolicyRow, {
																label: t('pTriggerAt'),
																hint: t('pTriggerAtHint'),
																value:
																	used === undefined
																		? `— / ${tokenText(budgets.thresholdTokens)}`
																		: `${tokenText(used)} / ${tokenText(budgets.thresholdTokens)}`,
																source: contextWindow === undefined ? undefined : `(${tokenText(contextWindow)})`,
															}),
															jsx.jsxs('div', {
																className: 'ccbProgWrap',
																children: [
																	jsx.jsx('div', {
																		className: 'ccbProgTrack',
																		children: jsx.jsx('div', {
																			className: approaching ? 'ccbProgBar ccbProgBarWarn' : 'ccbProgBar',
																			style: { width: `${fillPct ?? 0}%` },
																		}),
																	}),
																	approaching
																		? jsx.jsx('p', {
																				className: 'ccbApproachingNote',
																				children: t('pApproachingHint'),
																			})
																		: null,
																],
															}),
														],
													})
												: jsx.jsx(PolicyRow, {
														label: t('pWindow'),
														value: t('pWindowUnknown'),
													}),
											jsx.jsx(PolicyRow, {
												label: t('lastSummary'),
												hint: t('lastSummaryHint'),
												value:
													lastSummary === undefined
														? t('lastSummaryNone')
														: `${lastSummary} · ${last.manual ? t('lastManual') : t('lastAuto')}`,
											}),
										],
									}),
									jsx.jsxs('div', {
										className: 'ccbDisclosure',
										children: [
											jsx.jsxs('button', {
												type: 'button',
												className: 'ccbDisclosureBtn',
												'aria-expanded': detailsOpen,
												onClick: () => setDetailsOpen(!detailsOpen),
												children: [
													jsx.jsx('span', { children: t('moreDetails') }),
													jsx.jsx('span', { 'aria-hidden': 'true', children: detailsOpen ? '▾' : '▸' }),
												],
											}),
											!detailsOpen
												? null
												: jsx.jsxs('div', {
														className: 'ccbDetailsRows',
														children: [
															jsx.jsx(PolicyRow, {
																label: t('pAuto'),
																hint: t('pAutoHint'),
																value: autoOn ? t('pOn') : t('pOff'),
															}),
															jsx.jsx(PolicyRow, {
																label: t('pSummary'),
																hint: t('pSummaryHint'),
																value: view.summarizationModel === AUTO ? t('pModelAuto') : view.summarizationModel,
																source: layerText(
																	t,
																	view.fields.summarizationModel.source,
																	view.fields.summarizationModel.overridden,
																),
															}),
															jsx.jsx(PolicyRow, {
																label: t('pFallback'),
																hint: t('pFallbackHint'),
																value:
																	view.summarizationFallback.length === 0
																		? t('pFallbackNone')
																		: view.summarizationFallback.join(' → '),
																source:
																	view.summarizationFallback.length === 0
																		? undefined
																		: layerText(
																				t,
																				view.fields.summarizationFallback.source,
																				view.fields.summarizationFallback.overridden,
																			),
															}),
															jsx.jsx(PolicyRow, {
																label: t('pMaxTokens'),
																hint: t('pMaxTokensHint'),
																value: view.maxTokens === undefined ? '—' : view.maxTokens,
																unit: view.maxTokens === undefined ? undefined : t('pMaxTokensUnit'),
																source: layerText(t, view.fields.maxTokens.source, view.fields.maxTokens.overridden),
															}),
															gap === null
																? null
																: jsx.jsx(PolicyRow, {
																		label: t('pGap'),
																		hint: t('pGapHint'),
																		value: tokenText(gap),
																	}),
															jsx.jsx(PolicyRow, {
																label: t('pEffort'),
																hint: t('pEffortHint'),
																value: t('pEffortFixed'),
															}),
															lastSummary === undefined
																? null
																: jsx.jsx(PolicyRow, {
																		label: t('lastCount'),
																		value:
																			last?.tokenCount === null || last?.tokenCount === undefined
																				? '—'
																				: tokenText(last.tokenCount),
																		unit:
																			last?.tokenCount === null || last?.tokenCount === undefined
																				? undefined
																				: t('lastTokens'),
																		source:
																			last?.itemCount === null || last?.itemCount === undefined
																				? undefined
																				: `${last.itemCount}`,
																	}),
															jsx.jsx(PolicyRow, {
																label: t('engineLabel'),
																hint: t('engineHint'),
																value: badgeEngine.text,
															}),
															presets === null
																? null
																: jsx.jsx(PolicyRow, {
																		label: t('presetsLabel'),
																		hint: t('presetsHint'),
																		value: presets,
																	}),
															jsx.jsx(PolicyRow, {
																label: t('layer'),
																value: layerText(t, view.fields.threshold.source, view.fields.threshold.overridden),
															}),
														],
													}),
										],
									}),
								],
							}),
				],
			});
		}

		/**
		 * Register the policy card into the Models page, dedicated settings section,
		 * plugin detail actions, and the in-session header badge.
		 */
		function apply(ctx) {
			const t = ctx.locale.bind(NS);
			ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'compaction-control: card copy');

			const SETTINGS_ENTRIES = ['compaction-control-settings', 'compaction-control-host', 'compaction-control'];
			const forms = SETTINGS_ENTRIES.map((id) => ctx.configForms.get(id));
			const scopeOf = () => forms.find((form) => form.getSnapshot?.()?.status !== 'unavailable') ?? forms[0];
			const scope = {
				getSnapshot: () => scopeOf().getSnapshot(),
				subscribe: (listener) => {
					const disposers = forms.map((form) => form.subscribe(listener));
					return () => {
						for (const dispose of disposers) dispose();
					};
				},
				mutate: (ops, expectedRevision) => scopeOf().mutate(ops, expectedRevision),
			};

			const resolveModelCatalogRemote = () => {
				const models =
					(typeof ctx?.get === 'function' ? ctx.get('remote.models') : undefined) ?? ctx?.remote?.models;
				if (typeof models?.catalog === 'function') return () => models.catalog();
				const session =
					(typeof ctx?.get === 'function' ? ctx.get('remote.session') : undefined) ?? ctx?.remote?.session;
				if (typeof session?.modelCatalog === 'function') return () => session.modelCatalog();
				return null;
			};

			let catalogState = { status: 'idle', value: undefined };
			const catalogListeners = new Set();
			const notifyCatalog = () => {
				for (const listener of catalogListeners) listener();
			};
			const loadCatalog = () => {
				if (catalogState.status === 'loading') return;
				if (catalogState.status === 'ready') return;
				const fetchCatalog = resolveModelCatalogRemote();
				if (fetchCatalog === null) {
					catalogState = { status: 'failed', value: null };
					notifyCatalog();
					return;
				}
				catalogState = { status: 'loading', value: undefined };
				notifyCatalog();
				Promise.resolve()
					.then(() => fetchCatalog())
					.then((response) => {
						if (!response?.ok) {
							throw new Error(
								response?.error === undefined
									? 'modelCatalog failed'
									: `${response.error.code}: ${response.error.message}`,
							);
						}
						catalogState = { status: 'ready', value: response.value };
					})
					.catch(() => {
						catalogState = { status: 'failed', value: null };
					})
					.finally(notifyCatalog);
			};
			if (typeof ctx?.inject === 'function') {
				ctx.inject(['remote.models'], () => {
					if (catalogState.status === 'failed' || catalogState.status === 'idle') loadCatalog();
				});
			}

			const useCatalog = () => {
				const [value, setValue] = react.useState(() => catalogState.value);
				react.useEffect(() => {
					loadCatalog();
					const listener = () => setValue(catalogState.value);
					catalogListeners.add(listener);
					listener();
					return () => {
						catalogListeners.delete(listener);
					};
				}, []);
				return value;
			};

			let runtimeState = { status: 'idle', value: undefined };
			const runtimeListeners = new Set();
			const readRuntime = async () => {
				if (runtimeState.status === 'loading' || ctx.remote?.settings?.describe === undefined) return;
				runtimeState = { ...runtimeState, status: 'loading' };
				try {
					const response = await ctx.remote.settings.describe();
					if (!response.ok) throw new Error(`${response.error.code}: ${response.error.message}`);
					const namespaces = response.value?.namespaces ?? [];
					const row = SETTINGS_ENTRIES.map((id) => namespaces.find((entry) => entry.ns === id)).find(
						(entry) => entry !== undefined && entry.value?.runtime !== undefined,
					);
					runtimeState = { status: 'ready', value: row?.value?.runtime };
				} catch {
					runtimeState = { status: 'error', value: undefined };
				}
				for (const listener of runtimeListeners) listener();
			};
			const useEngineRuntime = () => {
				const [snapshot, setSnapshot] = react.useState(runtimeState);
				react.useEffect(() => {
					void readRuntime();
					const listener = () => setSnapshot(runtimeState);
					runtimeListeners.add(listener);
					const timer = setInterval(() => void readRuntime(), 8000);
					timer.unref?.();
					return () => {
						clearInterval(timer);
						runtimeListeners.delete(listener);
					};
				}, []);
				return snapshot;
			};

			// Optional `pluginNavigation` service: never block plugin boot if absent,
			// but use it to jump directly from the header badge to this plugin's config.
			let navService = null;
			if (typeof ctx.inject === 'function') {
				ctx.inject(['pluginNavigation'], (navCtx) => {
					navService = navCtx.pluginNavigation;
					navCtx.on?.('dispose', () => {
						navService = null;
					});
				});
			}

			const openConfig = () => {
				if (selectSettingsSection(t('title'))) return;
				if (navService && typeof navService.openBundle === 'function') {
					navService.openBundle(PACKAGE_NAME);
					setTimeout(() => {
						const el = typeof document === 'undefined' ? null : document.querySelector('.cccCard');
						if (el !== null && typeof el.scrollIntoView === 'function') {
							el.scrollIntoView({ behavior: 'smooth', block: 'start' });
						}
					}, 180);
				}
			};

			const cardProps = () => ({
				t,
				scope,
				useCatalog,
				useEngineRuntime,
				useScope: (select) => {
					const [snapshot, setSnapshot] = react.useState(() => scope.getSnapshot());
					react.useEffect(() => scope.subscribe(() => setSnapshot(scope.getSnapshot())), []);
					return select(snapshot);
				},
				mutate: (ops) => scope.mutate(ops),
			});

			ctx.slots.inject('settings.section', function* () {
				yield ctx.slots.register(
					{
						name: 'settings.section',
						id: NS,
						order: 16,
						locale: NS,
						label: () => t('title'),
						inject: cardProps,
					},
					CompactionCard,
				);
			});

			ctx.slots.inject('plugins.bundle.config', function* () {
				yield ctx.slots.register(
					{
						name: 'plugins.bundle.config',
						id: `${NS}-bundle-config`,
						key: PACKAGE_NAME,
						order: 30,
						locale: NS,
						inject: cardProps,
					},
					CompactionCard,
				);
			});

			ctx.slots.inject('plugins.detail.actions', function* () {
				yield ctx.slots.register(
					{
						name: 'plugins.detail.actions',
						id: `${NS}-jump`,
						order: 10,
						locale: NS,
						inject: () => ({ t }),
					},
					JumpToConfigButton,
				);
			});

			const sessions = ctx.sessions;
			ctx.slots.inject('conversation.session.header.utilities', function* () {
				yield ctx.slots.register(
					{
						name: 'conversation.session.header.utilities',
						id: `${NS}-session-badge`,
						order: 20,
						locale: NS,
						inject: (sessionId) => {
							const binding = sessionId === undefined ? undefined : sessions.binding(sessionId);
							if (binding === undefined) {
								throw new Error(`compaction-control: session "${String(sessionId)}" is unavailable`);
							}
							return {
								useSession: () => binding.session,
								useEngineRuntime,
								mutate: (ops) => scope.mutate(ops),
								openConfig,
								usePolicy: (select) => {
									const [snapshot, setSnapshot] = react.useState(() => scope.getSnapshot());
									react.useEffect(() => scope.subscribe(() => setSnapshot(scope.getSnapshot())), []);
									return select(snapshot);
								},
							};
						},
					},
					CompactionBadge,
				);
			});
		}

		/**
		 * Required client services (cordis fiber inject). Listed in one place so the
		 * bundle's dependencies are auditable against the host's provided services.
		 */
		const inject = [
			'locale',
			'remote',
			'remote.session',
			'remote.settings',
			'sessions',
			'configForms',
			'slots',
		];

		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	},
});
