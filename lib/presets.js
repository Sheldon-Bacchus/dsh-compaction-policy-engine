/**
 * Take over the compaction group of every declared agent preset.
 *
 * `ctx.compaction` resolves per realm. dsh-web-app's four presets (`cordis`,
 * `minimal`, `ptc`, `standard`) each declare a `compaction` group with
 * `isolate: { compaction: true }` around the stock
 * `@deepseek-ai/dsh-compaction-basic`, and the web-app patch disables the host
 * plane's `command-compact` and `tool-result-pruner`. With the policy engine on
 * the host plane, a preset session therefore got the policy for *automatic*
 * compaction only (the `agent/pre-step` event bubbles past the isolation),
 * while `/compact` ran the stock engine at 0.16 / 65536 with no fallback chain,
 * and tool-result pruning was skipped because the host plane has no pruner.
 *
 * The registry rejects duplicate ids, keeps definitions immutable and offers no
 * "edit" API, so the only declarative route is an id-targeted override of the
 * whole `preset-*` row — a snapshot that drifts the moment the installed
 * preset changes. This row instead rewrites, in memory and at every start, the
 * one line that matters: inside each preset's compaction group the stock engine
 * row becomes this package's engine row. The rewrite goes through the loader
 * entry's own update path, so the preset is re-registered as a new revision
 * with a normal lifecycle, and the registry, the mounted tree and the config
 * editor all agree on what is mounted. Nothing is persisted: the next start
 * derives again from whatever the installed dsh ships.
 *
 * Opt out with `- id: compaction-control-presets / disabled: true` in the
 * profile patch.
 *
 * @module dsh-compaction-policy-engine/presets
 */

/** The row plugin that declares a preset; its `config.plugins` is the realm. */
export const PRESET_PLUGIN = '@deepseek-ai/dsh-agent-preset';
/** The stock engine row every built-in preset places inside its compaction group. */
export const STOCK_ENGINE = '@deepseek-ai/dsh-compaction-basic';
/** This package's engine export — the row `name` the loader mounts. */
export const POLICY_ENGINE = '@magic6/dsh-compaction-policy-engine/engine';
export const PRESETS_SERVICE = 'compactionControlPresets';

const GROUP_NAMES = new Set(['cordis:group', '@deepseek-ai/cordis-plugin-group']);
const DEFAULT_ENGINE_ROW = Object.freeze({ id: 'compaction-control', name: POLICY_ENGINE });
const BILI_GATE = 'biliBasicCompactionPolicy';

// This dependency is declared before the gate has necessarily mounted. Never
// replace a guarded basic row with an engine the gate cannot recognize.
function guarded(options) {
	const inject = options.inject;
	return Array.isArray(inject) ? inject.includes(BILI_GATE) : Object.hasOwn(inject ?? {}, BILI_GATE);
}
/** How long to wait for the host tree to settle before acting anyway. */
const SETTLE_MS = 15_000;

function isRecord(value) {
	if (!value || typeof value !== 'object' || '__jsExpr' in value) return false;
	const prototype = Object.getPrototypeOf(value);
	return prototype === Object.prototype || prototype === null;
}

function isGroup(row) {
	return row.group === true || GROUP_NAMES.has(row.name);
}

/**
 * Rewrite the stock compaction engine inside every isolated compaction group.
 *
 * Pure: returns a new list only when something changed. Rows outside a
 * `isolate.compaction` group are passed through untouched, including `!!js`
 * expression nodes (`{ __jsExpr }`), which stay plain objects.
 *
 * @param plugins - A preset's declared `config.plugins`.
 * @param engineRow - The row that replaces the stock engine.
 * @returns The rewritten list plus what happened: `replaced` (stock row ids),
 *   `ours` (rows already running this engine) and `stockConfig` (stock rows
 *   that carried a config. Only the external scheduler ownership flag is
 *   carried over; the policy document governs the remaining settings).
 */
export function takeOverPlugins(plugins, engineRow = DEFAULT_ENGINE_ROW) {
	const report = { plugins, replaced: [], ours: [], stockConfig: [], untouched: true };
	if (!Array.isArray(plugins)) return report;
	const walk = (rows) => {
		let changed = false;
		const next = rows.map((row) => {
			if (!isRecord(row) || !Array.isArray(row.config)) return row;
			const children = isGroup(row) ? walk(row.config) : row.config;
			if (!isGroup(row)) return row;
			if (row.isolate?.compaction !== true) {
				if (children === row.config) return row;
				changed = true;
				return { ...row, config: children };
			}
			const engines = children.filter((child) => child?.name === STOCK_ENGINE || child?.name === engineRow.name);
			const stock = engines[0];
			const replaceable = engines.length === 1 && stock?.name === STOCK_ENGINE &&
				(stock.disabled ?? false) === false && (stock.config?.auto ?? true) === true;
			let groupChanged = children !== row.config;
			const nextChildren = children.map((child) => {
				if (!isRecord(child)) return child;
				if (child.name === STOCK_ENGINE && replaceable) {
					if (child.config !== undefined && Object.keys(child.config).length > 0) {
						report.stockConfig.push({ group: row.id, id: child.id, keys: Object.keys(child.config) });
					}
					report.replaced.push(child.id ?? STOCK_ENGINE);
					groupChanged = true;
					// Scheduling ownership must survive the engine replacement; otherwise
					// the realm may start a second automatic scheduler.
					const stockConfig = child.config;
					if (!Object.hasOwn(engineRow.config ?? {}, 'externalScheduler') && isRecord(stockConfig) && Object.hasOwn(stockConfig, 'externalScheduler')) {
						return { ...engineRow, config: { ...engineRow.config, externalScheduler: stockConfig.externalScheduler } };
					}
					return { ...engineRow };
				}
				if (child.name === engineRow.name) report.ours.push(child.id ?? engineRow.name);
				return child;
			});
			if (!groupChanged) return row;
			changed = true;
			return { ...row, config: nextChildren };
		});
		return changed ? next : rows;
	};
	report.plugins = walk(plugins);
	report.untouched = report.plugins === plugins;
	return report;
}

/**
 * The engine row a preset realm gets: this package's engine, told which preset
 * it serves so that `engine up` and the runtime report can say so.
 */
function engineRowFor(options, externalScheduler) {
	const config = options.config;
	return { ...DEFAULT_ENGINE_ROW, config: { preset: config?.id ?? options.id.replace(/^preset-/, ''), ...(externalScheduler === undefined ? {} : { externalScheduler }) } };
}

/**
 * Rewrite one loader entry's config in place, before the loader applies it.
 *
 * @returns True when the entry was a preset that still ran the stock engine.
 */
function swapInPlace(entry, externalScheduler) {
	const options = entry?.options;
	if (options?.name !== PRESET_PLUGIN || guarded(options)) return false;
	const result = takeOverPlugins(options.config?.plugins, engineRowFor(options, externalScheduler));
	if (result.untouched) return false;
	options.config = { ...options.config, plugins: result.plugins };
	return true;
}

/**
 * Apply the takeover to every preset row in a loader tree.
 *
 * @param loader - The host `loader` service (`ctx.get('loader')`).
 * @param options - `log` receives one line per outcome; `settleMs` bounds the
 *   wait for the host tree (a row waiting forever for a service must not keep
 *   the presets on the stock engine as well).
 * @returns Which presets were taken over, already ran this engine, or have no
 *   isolated compaction group.
 */
export async function takeOverPresets(loader, { log = () => {}, settleMs = SETTLE_MS, gateMounted = () => false, externalScheduler = () => undefined, signal } = {}) {
	const report = { status: 'done', presets: [], takenOver: [] };
	const aborted = () => { report.status = 'aborted'; return report; };
	if (signal?.aborted) return aborted();
	// The profile composition is loaded through a `cordis:include` row, so the
	// preset rows live in that row's subtree, not in the loader's top-level store
	// (measured 2026-12-01: the top level holds exactly one entry). `entries()`
	// walks every nested subtree.
	const entries = [...(loader?.entries?.() ?? Object.values(loader?.store ?? {}))].filter(
		(entry) => entry.options?.name === PRESET_PLUGIN,
	);
	if (entries.length === 0) {
		report.status = 'no-presets';
		log('presets: no agent presets in this composition (headless?); nothing to take over');
		return report;
	}
	// Never inside this row's own activation: the settle would wait on it (the
	// caller defers with a timer). A tree that never settles must not block the
	// takeover either — the preset rows have long since activated by then.
	let settled = true;
	let timer;
	const timeout = new Promise((resolve) => {
		timer = setTimeout(() => {
			settled = false;
			resolve();
		}, settleMs);
	});
	let onAbort;
	const cancellation = new Promise((resolve) => {
		onAbort = resolve;
		signal?.addEventListener('abort', onAbort, { once: true });
	});
	try {
		await Promise.race([Promise.resolve(loader.await?.()), timeout, cancellation]);
	} finally {
		clearTimeout(timer);
		signal?.removeEventListener('abort', onAbort);
	}
	if (signal?.aborted) return aborted();
	if (!settled) log('presets: host tree did not settle in time; taking over the presets that are declared');
	for (const entry of entries) {
		if (signal?.aborted) return aborted();
		const options = entry.options;
		if (guarded(options) || gateMounted()) {
			report.presets.push({ id: options.id, status: 'external-policy' });
			log(`presets: ${options.id} left intact (${BILI_GATE})`);
			continue;
		}
		if (signal?.aborted) return aborted();
		const config = options.config;
		const result = takeOverPlugins(config?.plugins, engineRowFor(options, externalScheduler()));
		let status;
		if (result.untouched) {
			status = result.ours.length > 0 ? 'already-ours' : 'no-compaction-group';
		} else {
			await entry.update({ config: { ...config, plugins: result.plugins } });
			if (signal?.aborted) return aborted();
			status = 'taken-over';
			// The preset id the registry and the session header use, not the loader row id.
			report.takenOver.push(config?.id ?? options.id.replace(/^preset-/, ''));
		}
		for (const notice of result.stockConfig) {
			log(`presets: ${options.id} configured its stock engine (${notice.id}: ${notice.keys.join(', ')}); only externalScheduler can be carried over — the policy document governs the rest`);
		}
		report.presets.push({ id: options.id, status });
		log(`presets: ${options.id} ${status}${status === 'taken-over' ? ` (${result.replaced.join(', ')} → ${DEFAULT_ENGINE_ROW.id})` : ''}`);
	}
	return report;
}

export const name = 'compaction-control-presets';

/**
 * Mount: publish the outcome where the engine's runtime report can read it,
 * then run once the host tree has settled.
 *
 * @param ctx - The host-plane context of this row.
 */
export function apply(ctx, config = {}) {
	const state = { status: 'pending', presets: [], takenOver: [], reapplied: 0 };
	const controller = new AbortController();
	const root = ctx?.[Symbol.for('cordis.root')] ?? ctx?.root ?? ctx;
	ctx.provide(PRESETS_SERVICE, state);
	const log = (line) => {
		process.stderr.write(`[compaction] ${line}\n`);
		ctx.logger?.info?.(line);
	};
	const gateMounted = () => ctx.get(BILI_GATE) !== undefined;
	// Only explicit host configuration can make a live false authoritative: the
	// engine also exposes false when its option was omitted and defaulted.
	const externalScheduler = () => {
		if (Object.hasOwn(config ?? {}, 'externalScheduler')) return config.externalScheduler;
		const loader = ctx.get('loader');
		const entries = loader?.entries?.() ?? Object.values(loader?.store ?? {});
		const candidates = [];
		for (const entry of entries) {
			const options = entry.options;
			if (options?.name !== POLICY_ENGINE || options.disabled === true || entry.disabled === true ||
				Object.hasOwn(options.config ?? {}, 'preset')) continue;
			let ancestor = entry.parent?.ctx?.fiber?.entry;
			let nested = false;
			const seen = new Set();
			while (ancestor && !seen.has(ancestor)) {
				seen.add(ancestor);
				if (ancestor.options?.name === PRESET_PLUGIN || ancestor.options?.isolate?.compaction) { nested = true; break; }
				ancestor = ancestor.parent?.ctx?.fiber?.entry;
			}
			if (ancestor && seen.has(ancestor) && !nested) nested = true;
			if (!nested) candidates.push(entry);
		}
		// Ambiguous host rows must not accidentally enable another scheduler.
		if (candidates.length > 1) {
			log('presets: multiple host policy engines; conservatively delegating automatic scheduling');
			return true;
		}
		const hostConfig = candidates[0]?.options.config;
		if (Object.hasOwn(hostConfig ?? {}, 'externalScheduler')) return hostConfig.externalScheduler;
		// A true live value still safely delegates scheduling; false alone cannot
		// distinguish an explicit choice from the engine default.
		return ctx.get('compaction')?.externalScheduler === true ? true : undefined;
	};
	let inFlight;
	const run = (loader) => {
		if (controller.signal.aborted) return Promise.resolve(undefined);
		if (inFlight) return inFlight;
		inFlight = takeOverPresets(loader, { log, gateMounted, externalScheduler, signal: controller.signal })
			.then((report) => {
				if (controller.signal.aborted) return undefined;
				state.status = report.status;
				state.presets = report.presets;
				state.takenOver = report.takenOver;
				// Every engine (host plane and each taken-over realm) reads the
				// outcome through its runtime report; tell them it changed.
				root.emit('compaction-control/presets', report);
				return report;
			})
			.catch((error) => {
				if (controller.signal.aborted) return undefined;
				// Loud: a preset left on the stock engine is exactly the state this
				// row exists to end, and it looks identical from the card.
				state.status = 'failed';
				const message = `presets: takeover failed: ${error instanceof Error ? error.message : String(error)}`;
				process.stderr.write(`[compaction] ${message}\n`);
				ctx.logger?.warn?.(message);
				return undefined;
			})
			.finally(() => { inFlight = undefined; });
		return inFlight;
	};
	const loaderOf = () => ctx.get('loader');
	const timer = setTimeout(() => {
		const loader = loaderOf();
		if (loader === undefined) {
			state.status = 'no-loader';
			log('presets: no loader service in this composition; nothing to take over');
			return;
		}
		run(loader);
	}, 0);
	timer.unref?.();
	ctx.effect(() => () => { controller.abort(); clearTimeout(timer); }, 'presets-takeover');

	// A composition re-sync (every settings save re-applies bundles + patch file
	// through the include row) hands every preset entry its *stock* options again.
	// The loader runs this waterfall right before it restarts a row on new
	// config, so the swap is made there: the preset never re-registers on the
	// stock engine, and nothing needs to be persisted. Measured 2026-12-01:
	// without it, dismissing the welcome notice reverted all four presets and
	// the next `/compact` in a new standard session ran the stock engine.
	//
	// The loader emits on its own context, which is not a descendant of this
	// row's, so the listener lives on the root and is tied to this fiber.
	ctx.effect(() => {
		const dispose = root.on('loader/patch-context', (entry, next) => {
			if (!gateMounted() && swapInPlace(entry, externalScheduler())) {
				state.reapplied += 1;
				log(`presets: ${entry.options.id} re-applied after a composition re-sync`);
				root.emit('compaction-control/presets', state);
			}
			return next();
		});
		return dispose;
	}, 'presets-takeover: re-sync hook');

	/** Re-run the takeover now (idempotent); the host engine calls it if it meets a preset realm on the stock engine. */
	state.reapply = () => {
		if (controller.signal.aborted) return Promise.resolve(undefined);
		const loader = loaderOf();
		if (loader === undefined) return Promise.resolve(undefined);
		return run(loader);
	};
}
