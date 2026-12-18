/**
 * Render-level tests for the browser half.
 *
 * `client.js` is a hand-written bundle: `dsh-client-modules` serves its bytes
 * and never transpiles, and its factory is invoked with a `require` built from
 * the platform seed table. Nothing in a normal test run touches that factory, so
 * a typo in the badge — a wrong prop name, a missing translation key, an
 * `inject` face the renderer cannot bind — would reach the user as "the card
 * silently does not render".
 *
 * This file boots the factory against a minimal `window.__ModuleLoader__` shim,
 * a React stub whose hooks are synchronous, and a JSX-runtime stub that builds a
 * plain tree. That is not a DOM test; it is enough to prove the bundle
 * evaluates, both slots register, the session-scoped `inject` face is shaped the
 * way `dsh-client-ui-renderer` binds it, and the badge's tree carries the
 * numbers the policy actually resolved.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { PATCH_ENTRY_IDS } from '../lib/settings-file.js';

const CLIENT_ENTRY = fileURLToPath(new URL('../lib/client.js', import.meta.url));

/**
 * Collect every string in a rendered JSX-runtime tree.
 * @param node - a `{ type, props }` tree, an array, or a leaf.
 * @param out - accumulator.
 * @returns the accumulated strings.
 */
function textsOf(node, out = []) {
	if (node === null || node === undefined || typeof node === 'boolean') return out;
	if (typeof node === 'string' || typeof node === 'number') {
		out.push(String(node));
		return out;
	}
	if (Array.isArray(node)) {
		for (const child of node) textsOf(child, out);
		return out;
	}
	if (typeof node === 'object' && node.props !== undefined) textsOf(node.props.children, out);
	return out;
}

/** Join every string in a tree for substring assertions. */
function text(node) {
	return textsOf(node).join('\n');
}

/**
 * A stand-in for the session's `MutableSessionEventSource`.
 *
 * The real class publishes synchronously on every accepted window mutation, and
 * the badge subscribes to exactly that, so the double keeps the same contract: a
 * mutable entry list, a `getSnapshot()` answering the current window, and a
 * `subscribe()` whose listeners fire on every mutation. A test then drives the
 * window the way the host does — by appending an entry.
 *
 * @param entries - the window's initial entries.
 * @returns the event-source double, exposing `append` for the test.
 */
function makeEventSource(entries = []) {
	const listeners = new Set();
	const source = {
		entries,
		getSnapshot: () => ({ entries: source.entries, hasMore: false, revision: source.entries.length }),
		subscribe: (listener) => {
			listeners.add(listener);
			return () => listeners.delete(listener);
		},
		/** Append one entry and publish, as the host does for a live tail row. */
		append: (entry) => {
			source.entries = [...source.entries, entry];
			for (const listener of listeners) listener();
		},
	};
	return source;
}

/**
 * One `compaction/summary` entry as the host writes it.
 *
 * @param data - payload overrides; `provider`/`model` name the route that
 * actually produced the summary.
 * @returns a durable window entry.
 */
function summaryEntry(data = {}) {
	return {
		type: 'event',
		event: {
			type: 'compaction/summary',
			seq: 6808,
			time: 1_760_000_000_000,
			data: {
				compactionId: 'a3bc7f2b-f338-4b03-9f74-7f0097be0b42',
				summary: [{ type: 'text', text: 'compressed' }],
				shadowedRange: { start: 6664, end: 6798 },
				shadowedSeqs: Array.from({ length: 85 }, (unused, index) => index),
				shadowedTokenCount: 55_367,
				provider: 'gateway-a',
				model: 'model-b',
				maxTokens: 8192,
				usage: { inputTokens: 75_495, outputTokens: 5060, totalTokens: 80_555 },
				...data,
			},
		},
	};
}

/**
 * Evaluate the client bundle and capture its registrations.
 *
 * @param options - `policy` is the settings snapshot the badge reads;
 * `pressure`/`modelSelection` are the projections a session reports;
 * `eventSource` is the session's event window; `clickBadge` seeds the badge's
 * open state so the panel is inspected too.
 * @returns the recorded slot registrations, the module exports, and the render
 * helper.
 */
async function bootClient(options = {}) {
	const source = await readFile(CLIENT_ENTRY, 'utf8');

	const Fragment = Symbol('Fragment');
	// No React runtime here: hooks are a per-render cell array, and a queued
	// state update re-renders once and returns the *settled* tree.
	let cells = [];
	let cursor = 0;
	/**
	 * Updates queued since the last render, in order.
	 *
	 * A list rather than a single slot: one event handler routinely queues
	 * several (`selectLayer` clears the draft, the error, *and* moves the layer),
	 * and React applies all of them. Keeping only the last would make the
	 * harness disagree with the browser exactly where a multi-state handler is
	 * the interesting case.
	 */
	let queued = [];
	/**
	 * Effects recorded by the last committed render pass.
	 *
	 * React runs them after mount; this harness does not, because every existing
	 * test asserts a tree that a mount-time subscription would not change. They
	 * are collected instead so a test that *is* about a subscription — the
	 * badge's live read of the session's event window — can run them on demand
	 * with `runEffects`.
	 */
	let effects = [];
	const hooks = {
		useState: (initial) => {
			const index = cursor++;
			if (cells[index] === undefined) {
				const seed =
					options.clickBadge === true && index === 0
						? true
						: typeof initial === 'function'
							? initial()
							: initial;
				cells[index] = [seed, undefined];
			}
			if (cells[index][1] === undefined) {
				cells[index][1] = (next) => {
					queued.push({ index, next });
				};
			}
			return cells[index];
		},
		useEffect: (factory) => {
			effects.push(factory);
		},
		useRef: () => {
			const index = cursor++;
			if (cells[index] === undefined) cells[index] = [{ current: null }];
			return cells[index][0];
		},
	};
	/** JSX-runtime stub: enough for this bundle, which renders only host nodes. */
	const react = {
		Fragment,
		createElement: (type, props, ...children) => ({
			type,
			props: { ...(props ?? {}), children: children.length === 1 ? children[0] : children },
		}),
		useState: hooks.useState,
		useEffect: hooks.useEffect,
		useRef: hooks.useRef,
	};
	const jsx = (type, props) => ({ type, props: props ?? {} });
	const reactJsxRuntime = { jsx, jsxs: jsx, Fragment };

	/**
	 * Emulate `dsh-client-ui-renderer`'s standard-source binding.
	 *
	 * The renderer renames `hooks.X` / `keyedHooks.X` to `use<X>` and wraps each
	 * source as a React hook; the plugin's own pre-bound `usePolicy` arrives the
	 * same way. Reproducing that here means the test calls the component with the
	 * exact prop names the browser supplies.
	 *
	 * @param face - the `inject()` return value.
	 * @returns props ready for the component.
	 */
	const bindFace = (face) => {
		const { hooks: plain, keyedHooks: keyed, ...rest } = face;
		const bound = { ...rest };
		const wrap = (source) => (select) => {
			const read = () => {
				const snapshot = typeof source === 'function' ? source(select) : source.getSnapshot?.();
				return typeof select === 'function' ? snapshot : select === undefined ? snapshot : undefined;
			};
			// The value is recomputed on every render instead of being seeded once.
			// `read()` can itself call hooks — the badge's inject face implements
			// `usePolicy` as a hook of its own — and a call made only inside the
			// initializer runs on mount and then never again, which shifts every
			// later cell by one on the next render: a component's state would land
			// on its neighbour's cell and the re-render would read a stale value.
			// React invokes the component in full each render, so this must too.
			// The state is kept only to schedule that render when the source
			// publishes.
			const [, setValue] = hooks.useState(undefined);
			const current = read();
			hooks.useEffect(() => {
				if (!source || typeof source.subscribe !== 'function') return undefined;
				return source.subscribe(() => setValue(read()));
			}, []);
			return current;
		};
		for (const [name, source] of Object.entries(plain ?? {})) {
			bound[`use${name[0].toUpperCase()}${name.slice(1)}`] = wrap(source);
		}
		for (const [name, resolve] of Object.entries(keyed ?? {})) {
			bound[`use${name[0].toUpperCase()}${name.slice(1)}`] = () => {
				const source = resolve();
				const [value, setValue] = hooks.useState(() => source.getSnapshot());
				hooks.useEffect(() => source.subscribe(() => setValue(source.getSnapshot())), []);
				return value;
			};
		}
		for (const [name, source] of Object.entries(rest)) {
			if (name.startsWith('use') && typeof source === 'function') bound[name] = wrap(source);
		}
		return bound;
	};

	/**
	 * Render one slot component, settling any synchronous state update.
	 *
	 * The tree is then flattened the way React would: function components are
	 * invoked (they are how the panel's rows are built) and fragments/arrays are
	 * spliced, so the returned tree contains only leaves whose text can be read.
	 *
	 * @param component - the slot component function.
	 * @param props - the props the renderer would bind.
	 * @returns the settled, flattened JSX-runtime tree.
	 */
	const renderOnce = (component, props) => {
		let tree;
		for (let pass = 0; pass < 16; pass += 1) {
			cursor = 0;
			// Only the committed pass's effects survive, as in React: a pass that
			// queued an update is not the one whose effects are kept.
			effects = [];
			tree = component(props);
			if (queued.length === 0) break;
			// `queued` may hold updates from *between* renders (a test firing an
			// `onChange`), which is the whole point of `renderAgain`: they are
			// consumed here rather than discarded at the top of the pass.
			const pending = queued;
			queued = [];
			for (const { index, next } of pending) {
				const slot = cells[index];
				slot[0] = typeof next === 'function' ? next(slot[0]) : next;
			}
			if (pass === 15) throw new Error('renderComponent did not settle');
		}
		// Flattening may itself use hooks of its own (none here), so it runs after
		// the state has settled.
		return flatten(tree);
	};

	/** Mount with fresh hook state. */
	const renderComponent = (component, props) => {
		cells = [];
		queued = [];
		return renderOnce(component, props);
	};

	/**
	 * Re-render against the *existing* hook state.
	 *
	 * This is what makes a form testable: an `onChange` only queues a state
	 * update, so the next tree — the one carrying the staged value — comes from a
	 * re-render that keeps the same cells.
	 *
	 * @param component - the slot component function.
	 * @param props - the props the renderer would bind.
	 * @returns the settled, flattened tree.
	 */
	const renderAgain = (component, props) => renderOnce(component, props);

	/**
	 * Run the effects the committed render recorded, the way React would after
	 * mount, and return their combined cleanup.
	 *
	 * Needed only by a test that is *about* a subscription: the badge reads the
	 * session's event window through one, so a tree asserted before this runs is
	 * the tree of a badge that never subscribed. Every other test leaves it
	 * uncalled, which is why no existing expectation gains a mount-time side
	 * effect. Effects are consumed, not replayed — React mounts them once.
	 *
	 * @returns a disposer that runs every cleanup the effects returned.
	 */
	const runEffects = () => {
		const pending = effects;
		effects = [];
		const cleanups = [];
		for (const factory of pending) {
			const cleanup = factory();
			if (typeof cleanup === 'function') cleanups.push(cleanup);
		}
		return () => {
			for (const cleanup of cleanups) cleanup();
		};
	};

	/**
	 * Replace function components and fragments with their output.
	 * @param node - a tree node.
	 * @returns the flattened node.
	 */
	const flatten = (node) => {
		if (node === null || node === undefined || typeof node === 'boolean') return null;
		if (typeof node === 'string' || typeof node === 'number') return node;
		if (Array.isArray(node)) return node.map(flatten).filter((child) => child !== null);
		if (typeof node === 'object' && typeof node.type === 'function') {
			return flatten(node.type(node.props));
		}
		if (typeof node === 'object' && node.type === Fragment) {
			return flatten(node.props.children);
		}
		if (typeof node === 'object' && node.props !== undefined) {
			return { ...node, props: { ...node.props, children: flatten(node.props.children) } };
		}
		return null;
	};

	/** Registrations the plugin makes, in order. */
	const registered = [];
	const slotService = {
		inject: (name, body) => {
			const iterator = body();
			let step = iterator.next();
			while (!step.done) {
				registered.push({ slot: name, ...step.value });
				step = iterator.next();
			}
		},
		register: (spec, component) => ({ spec, component }),
	};

	const locale = { bind: () => (key) => key, register: () => {} };
	/** The session's event window, when the fixture is given one. */
	const eventSource = options.noEventSource === true ? undefined : (options.eventSource ?? makeEventSource());
	/** The session binding the badge's inject face reads. */
	const projections = {
		faceOf: (key) => ({
			getSnapshot: () => (key === 'contextPressure' ? options.pressure : options.modelSelection),
			subscribe: () => () => {},
		}),
	};
	const asked = [];
	const configForms = {
		get: (entryId) => {
			asked.push(entryId);
			return {
				getSnapshot: () => options.policy ?? { value: { auto: true, default: {} }, user: {} },
				subscribe: () => () => {},
				mutate: async () => {},
			};
		},
	};
	const ctx = {
		locale,
		slots: slotService,
		configForms,
		get: options.get,
		remote: options.remote ?? {
			session: { modelCatalog: options.modelCatalog ?? (async () => ({ ok: true, value: { groups: [] } })) },
		},
		sessions: {
			binding: (sessionId) =>
				sessionId === options.sessionId ? { session: { projections, eventSource } } : undefined,
		},
		effect: (factory) => {
			factory();
			return () => {};
		},
		on: () => () => {},
	};

	let factory;
	globalThis.window = {
		__ModuleLoader__: {
			load: (module) => {
				factory = module.factory;
			},
		},
	};
	// The bundle is a script (no imports); evaluating it only defines the factory.
	new Function(source)();
	const require = (specifier) => {
		if (specifier === 'react') return react;
		if (specifier === 'react/jsx-runtime') return reactJsxRuntime;
		throw new Error(`client.js required an unregistered module: ${specifier}`);
	};
	const exports = factory(require);
	exports.apply(ctx);
	delete globalThis.window;
	return { registered, exports, renderComponent, renderAgain, bindFace, asked, eventSource, runEffects };
}

/**
 * Collect every flattened node matching a predicate.
 * @param node - a flattened tree node.
 * @param predicate - test for one node.
 * @param out - accumulator.
 * @returns the matching nodes, in tree order.
 */
function nodesWhere(node, predicate, out = []) {
	if (node === null || node === undefined || typeof node !== 'object') return out;
	if (Array.isArray(node)) {
		for (const child of node) nodesWhere(child, predicate, out);
		return out;
	}
	if (predicate(node)) out.push(node);
	nodesWhere(node.props?.children, predicate, out);
	return out;
}

/** The `settings.section` card, booted with the props the renderer binds. */
async function bootCard(options = {}) {
	const booted = await bootClient({ ...options, sessionId: options.sessionId ?? 's1' });
	const entry = booted.registered.find((candidate) => candidate.slot === 'settings.section');
	const face = entry.spec.inject();
	const mutations = [];
	const props = {
		...face,
		t: (key) => key,
		mutate: async (ops) => {
			mutations.push(ops);
			if (options.mutateFails === true) throw new Error('write rejected');
			// The real `ConfigForm.mutate` answers with a boolean: true for Host
			// acceptance, false for a refusal or a skipped write. A double that
			// answers with nothing makes every refusal look like a crash.
			return options.mutateRefused !== true;
		},
	};
	return { ...booted, entry, props, mutations };
}

/** The input whose placeholder distinguishes a budget field. */
function inputFor(tree, placeholder) {
	return nodesWhere(tree, (node) => node.type === 'input' && node.props.placeholder === placeholder)[0];
}

/** The layer selector: `''` is the global default. */
function layerSelect(tree) {
	return nodesWhere(tree, (node) => node.type === 'select' && node.props['aria-label'] === 'layer')[0];
}

/** The summarization model selector. */
function modelSelect(tree) {
	return nodesWhere(tree, (node) => node.type === 'select' && node.props['aria-label'] === 'model')[0];
}

/** The control that stages a route id, whichever shape it currently renders. */
function addControl(tree, type) {
	return nodesWhere(tree, (node) => node.type === type && node.props['aria-label'] === 'layerAdd')[0];
}

/** The button that starts a new per-provider layer. */
function addButton(tree) {
	return nodesWhere(tree, (node) => node.type === 'button' && node.props.children === 'layerAddButton')[0];
}

/** The button that removes the selected route layer. */
function removeButton(tree) {
	return nodesWhere(tree, (node) => node.type === 'button' && node.props.children === 'layerRemove')[0];
}

/** Let a queued async mutation settle. */
function tick() {
	return new Promise((resolve) => setTimeout(resolve, 0));
}

/** The commit button, which only exists while the card is dirty. */
function saveButton(tree) {
	return nodesWhere(tree, (node) => node.type === 'button' && node.props.children === 'save')[0];
}

/** Every chain row's text, in rendered order — the chain as the operator reads it. */
function chainRows(tree) {
	return nodesWhere(tree, (node) => typeof node.props?.className === 'string' && node.props.className.includes('ccChainRow')).map(
		(row) => text(row).replace(/\s+/g, ' ').trim(),
	);
}

/** A control inside the chain editor, by its aria-label key. */
function chainControl(tree, label, type = 'button') {
	return nodesWhere(tree, (node) => node.type === type && node.props['aria-label'] === label)[0];
}

test('the fallback chain is shown in order and reordered without a round trip', async () => {
	// The chain's order *is* its meaning (strongest free first, paid last), so the
	// card has to show the order and change it. The host resolves the chain through
	// the three layers, so the card renders the resolved chain — not merely the user
	// layer — which is what this pins.
	const { entry, props, mutations, renderComponent, renderAgain } = await bootCard({
		policy: {
			value: {
				auto: true,
				default: {
					threshold: 0.32,
					retain: 0.08,
					summarizationModel: 'gateway-a/model-a',
					summarizationFallback: ['gateway-a/model-b', 'gateway-a/model-f'],
				},
			},
			user: {},
		},
	});
	let tree = renderComponent(entry.component, props);
	assert.deepEqual(
		chainRows(tree),
		['1 gateway-a/model-b ↑ ↓ fallbackRemove', '2 gateway-a/model-f ↑ ↓ fallbackRemove'],
		'the chain renders in the order it will be tried',
	);

	// Moving the second entry up is a staged edit, and the first entry's "up"
	// control is disabled because there is nowhere above it.
	const rowTwoUp = nodesWhere(tree, (node) => node.type === 'button' && node.props['aria-label'] === 'fallbackUp')[1];
	assert.equal(rowTwoUp.props.disabled, false, 'a lower entry can move up');

	rowTwoUp.props.onClick();
	tree = renderAgain(entry.component, props);
	assert.deepEqual(
		chainRows(tree),
		['1 gateway-a/model-f ↑ ↓ fallbackRemove', '2 gateway-a/model-b ↑ ↓ fallbackRemove'],
		'the reordered chain is staged in the card',
	);

	saveButton(tree).props.onClick();
	await tick();
	assert.deepEqual(
		mutations[0].find((op) => op.path[1] === 'summarizationFallback'),
		{
			op: 'set',
			path: ['default', 'summarizationFallback'],
			value: ['gateway-a/model-f', 'gateway-a/model-b'],
		},
		'one commit writes the whole reordered chain',
	);
});

test('removing the last chain entry unsets the field instead of storing an empty list', async () => {
	// An emptied chain must leave the layer, not become `[]`: leaving the key in the
	// file would make the layer look like it overrides the chain when the operator
	// means to inherit one from the layer below.
	const { entry, props, mutations, renderComponent, renderAgain } = await bootCard({
		policy: {
			value: { auto: true, default: { summarizationFallback: ['local/only'] } },
			user: { default: { summarizationFallback: ['local/only'] } },
		},
	});
	let tree = renderComponent(entry.component, props);
	assert.equal(chainRows(tree).length, 1, 'the chain starts with one entry');

	chainControl(tree, 'fallbackRemove').props.onClick();
	tree = renderAgain(entry.component, props);
	assert.deepEqual(chainRows(tree), [], 'the chain is empty');
	assert.ok(text(tree).includes('fallbackNone'), 'and the card says what an empty chain means');

	saveButton(tree).props.onClick();
	await tick();
	assert.deepEqual(
		mutations[0].find((op) => op.path[1] === 'summarizationFallback'),
		{ op: 'unset', path: ['default', 'summarizationFallback'] },
		'an emptied chain removes the key',
	);
});

test('the chain cannot be given the primary route or a repeat', async () => {
	// The host resolver rejects both (a repeat of the primary re-sends the whole
	// summary prompt to the route that just failed), so offering them would be
	// offering an edit that cannot be saved.
	const { entry, props, renderComponent } = await bootCard({
		policy: {
			value: {
				auto: true,
				default: { summarizationModel: 'local/primary', summarizationFallback: ['local/weak'] },
			},
			user: {},
		},
	});
	const tree = renderComponent(entry.component, props);
	const choices = (chainControl(tree, 'fallbackAdd', 'select').props.children ?? [])
		.flat()
		.filter((node) => node?.props?.value !== undefined && node.props.value !== '')
		.map((node) => node.props.value);
	assert.equal(choices.includes('local/primary'), false, 'the primary route is not offered as a fallback');
	assert.equal(choices.includes('local/weak'), false, 'a route already in the chain is not offered again');
});

test('provider catalog choices deduplicate case-insensitively and match the selected layer', async () => {
	const card = await bootCard({
		policy: { value: { providers: { Gateway: { threshold: 0.5 } } }, user: {} },
		modelCatalog: async () => ({ ok: true, value: { groups: [
			{ id: 'GATEWAY', name: 'Configured', models: [] },
			{ id: 'Alpha', name: 'First', models: [] },
			{ id: 'ALPHA', name: 'Duplicate', models: [] },
		] } }),
	});
	const props = { ...card.props, provider: { id: 'gateway' } };
	card.renderComponent(card.entry.component, props);
	card.runEffects();
	await tick();
	await tick();
	const tree = card.renderAgain(card.entry.component, props);
	assert.equal(layerSelect(tree).props.value, 'Gateway');
	const add = nodesWhere(tree, (node) => node.type === 'select' && node.props['aria-label'] === 'layerAdd')[0];
	assert.deepEqual(nodesWhere(add, (node) => node.type === 'option').map((node) => node.props.value), ['', 'Alpha']);
});

test('an initially selected provider without a configured layer remains visible', async () => {
	const card = await bootCard();
	const tree = card.renderComponent(card.entry.component, { ...card.props, provider: { id: 'Ghost' } });
	assert.equal(layerSelect(tree).props.value, 'Ghost');
	assert.ok(nodesWhere(layerSelect(tree), (node) => node.type === 'option' && node.props.value === 'Ghost').length);
});

test('the summarization model select shows the staged route after a change', async () => {
	const { entry, props, renderComponent, renderAgain } = await bootCard({
		policy: {
			value: { auto: true, default: { summarizationModel: 'local/primary' } },
			user: { default: { summarizationModel: 'local/primary' } },
		},
	});
	let tree = renderComponent(entry.component, props);
	assert.equal(modelSelect(tree).props.value, 'local/primary', 'the stored route is shown initially');

	modelSelect(tree).props.onChange({ target: { value: 'local/model-i' } });
	tree = renderAgain(entry.component, props);
	assert.equal(
		modelSelect(tree).props.value,
		'local/model-i',
		'the newly selected route is shown immediately',
	);

	// resetField 成功后删除 draft 中的该 key，select 随即回落到 resolved 的值。
	const reset = nodesWhere(tree, (node) => node.type === 'button' && node.props.children === 'reset')[0];
	reset.props.onClick();
	await tick();
	tree = renderAgain(entry.component, props);
	assert.equal(modelSelect(tree).props.value, 'local/primary', 'resetting returns the select to the resolved route');

	// 保存成功的路径不必另测：`commit()` 成功后 `setDraft({})`，`draft.summarizationModel`
	// 变成 undefined —— 与上面 reset 那条断言的是同一个条件、同一个表达式。这里再模拟一次
	// 「宿主接受写入并发布新设置文档」只会去测 harness 缺失的那套发布机制（scope 的
	// `subscribe` 在桩里不会通知），测不到产品行为。
});

test('the engine reserve is a separate field from the derived gap', async () => {
	// `headroomTokens` is the engine's own configurable reserve below the threshold;
	// the panel's "gap" is threshold minus retain. They were both once called
	// headroom, which made a computed number look like a setting.
	const { entry, props, mutations, renderComponent, renderAgain } = await bootCard({
		policy: { value: { auto: true, default: { threshold: 0.32, retain: 0.08, headroomTokens: 40_000 } }, user: {} },
	});
	let tree = renderComponent(entry.component, props);
	const field = nodesWhere(tree, (node) => node.type === 'input' && node.props['aria-label'] === 'headroom')[0];
	assert.equal(field.props.value, '40000', 'the resolved reserve is shown');

	field.props.onChange({ target: { value: '50000' } });
	tree = renderAgain(entry.component, props);
	saveButton(tree).props.onClick();
	await tick();
	assert.deepEqual(
		mutations[0].find((op) => op.path[1] === 'headroomTokens'),
		{ op: 'set', path: ['default', 'headroomTokens'], value: 50_000 },
		'the reserve is written as a number',
	);
});

test('the bundle registers the settings card and the in-session badge', async () => {
	const { registered, exports } = await bootClient({ sessionId: 's1' });
	const slots = registered.map((entry) => entry.slot).sort();
	assert.deepEqual(slots, [
		'conversation.session.header.utilities',
		'plugins.bundle.config',
		'plugins.detail.actions',
		'settings.section',
	]);

	// Both services the badge reaches through the ctx proxy must be declared, or
	// the loader entry fails at materialization with a browser-console-only error
	// and no card at all.
	for (const service of ['locale', 'remote', 'remote.session', 'sessions', 'configForms', 'slots']) {
		assert.ok(exports.inject.includes(service), `client inject list is missing "${service}"`);
	}
});

test('the badge inject face binds the session and the session-scoped policy hook', async () => {
	const pressure = { pressureTokens: 40_000, contextWindow: 200_000 };
	const { registered } = await bootClient({ sessionId: 's1', pressure });
	const badge = registered.find((entry) => entry.slot === 'conversation.session.header.utilities');
	assert.equal(badge.spec.name, 'conversation.session.header.utilities');
	assert.equal(badge.spec.locale, 'compaction-control');

	const face = badge.spec.inject('s1');
	// The projections are read off the session object, NOT through an
	// entry-supplied `hooks.<name>` face: that form binds through the renderer's
	// selector hook and throws inside `useSyncExternalStoreWithSelector` for this
	// seat (verified in a real browser — the slot entry crashed and the badge
	// never rendered). Guarding the working shape is the point of this test.
	assert.equal(face.hooks, undefined, 'the badge must not contribute plain hooks');
	assert.equal(face.keyedHooks, undefined, 'the badge must not contribute keyed hooks');
	assert.equal(typeof face.useSession, 'function');
	assert.equal(face.useSession().projections.faceOf('contextPressure').getSnapshot(), pressure);
	assert.equal(typeof face.usePolicy, 'function');
});

test('an unknown session fails loudly rather than rendering an empty badge', async () => {
	const { registered } = await bootClient({ sessionId: 's1' });
	const badge = registered.find((entry) => entry.slot === 'conversation.session.header.utilities');
	assert.throws(() => badge.spec.inject('other'), /session "other" is unavailable/);
});

test('every translation key the components ask for exists in both locales', async () => {
	// Learned the hard way: a missing key does not throw, it renders the key
	// itself into the panel (`pEffortViaAuto` showed up where a label belonged).
	// The bundle holds both dictionaries in its factory closure, so the only way
	// to check them is to read the source and compare the two blocks.
	const source = await readFile(CLIENT_ENTRY, 'utf8');
	const zhStart = source.indexOf('const zh = {');
	const enStart = source.indexOf('const en = {');
	assert.ok(zhStart !== -1 && enStart !== -1, 'both locale dictionaries are present');
	const keysOf = (block) => [...block.matchAll(/^\s*([A-Za-z][A-Za-z0-9]*):\s*['"]/gm)].map((match) => match[1]);
	const zh = new Set(keysOf(source.slice(zhStart, enStart)));
	const en = new Set(keysOf(source.slice(enStart, source.indexOf('const css = ['))));
	assert.deepEqual([...zh].sort(), [...en].sort(), 'zh and en must define the same keys');

	// Every `t('key')` the components call must exist in those dictionaries.
	const used = new Set([...source.matchAll(/\bt\('([A-Za-z][A-Za-z0-9]*)'\)/g)].map((match) => match[1]));
	const missing = [...used].filter((key) => !zh.has(key));
	assert.deepEqual(missing, [], `missing translation keys: ${missing.join(', ')}`);
});

test('the panel edits the same patch entry id the engine reads first', async () => {
	const source = await readFile(CLIENT_ENTRY, 'utf8');
	const match = source.match(/const SETTINGS_ENTRIES = \[([^\]]+)\];/);
	assert.ok(match, 'SETTINGS_ENTRIES is present in the client source');
	const firstEntryId = match[1].split(',').map((entry) => entry.trim().replace(/^['"]|['"]$/g, '')).find(Boolean);
	assert.equal(firstEntryId, PATCH_ENTRY_IDS[0]);
});

test('the badge reports the resolved policy and the token budget it maps to', async () => {
	const policy = {
		value: { auto: true, default: { threshold: 0.2, retain: 0.08, summarizationModel: 'auto' } },
		user: { default: { threshold: 0.2, retain: 0.08 } },
	};
	const pressure = { pressureTokens: 40_000, contextWindow: 1_000_000 };
	const modelSelection = { lastUsed: { provider: 'deepseek-official', model: 'deepseek-flash' } };
	const { registered, renderComponent, renderAgain, bindFace } = await bootClient({
		sessionId: 's1',
		policy,
		pressure,
		modelSelection,
		clickBadge: true,
	});
	const badge = registered.find((entry) => entry.slot === 'conversation.session.header.utilities');
	const face = badge.spec.inject('s1');
	const session = face.useSession();
	const props = { ...bindFace(face), useSession: () => session, t: (key) => key };
	let tree = renderComponent(badge.component, props);
	const compact = text(tree);

	// Headline: ratio plus the scaled budget, not a bare percentage — 0.2 of a
	// 1M window is 200K, and that is the number the operator acts on.
	assert.match(compact, /20%/, 'headline must carry the effective ratio');
	assert.match(compact, /200K/, 'headline must carry the scaled trigger budget');
	assert.match(compact, /deepseek-official\/deepseek-flash/);
	assert.match(compact, /40K/);
	assert.doesNotMatch(compact, /pLayerEngine/, 'secondary details stay collapsed by default');

	// Expanding More details reveals layer attribution and diagnostic rows.
	const disclosure = nodesWhere(tree, (node) => node.type === 'button' && node.props?.className === 'ccbDisclosureBtn')[0];
	assert.ok(disclosure, 'disclosure button is present');
	disclosure.props.onClick();
	tree = renderAgain(badge.component, props);
	const expanded = text(tree);
	assert.match(expanded, /pLayerDefault/);
	assert.match(expanded, /pUser/);
	assert.match(expanded, /pLayerEngine/);
});

test('the badge says the window is unknown instead of inventing a budget', async () => {
	const policy = {
		value: { auto: true, default: { threshold: 0.2, retain: 0.08 } },
		user: { default: { threshold: 0.2, retain: 0.08 } },
	};
	const { registered, renderComponent, bindFace } = await bootClient({
		sessionId: 's1',
		policy,
		pressure: {},
		clickBadge: true,
	});
	const badge = registered.find((entry) => entry.slot === 'conversation.session.header.utilities');
	const face = badge.spec.inject('s1');
	const session = face.useSession();
	const rendered = text(
		renderComponent(badge.component, {
			...bindFace(face),
			// The real renderer merges this in from the standard session scope.
			useSession: () => session,
			t: (key) => key,
		}),
	);

	assert.match(rendered, /20%/);
	assert.match(rendered, /pWindowUnknown/);
	assert.doesNotMatch(rendered, /200K/, 'no window means no fabricated token budget');
	assert.match(rendered, /pTargetNone/, 'an unknown route must be stated, not implied');
});

// ── the badge's second face: which route wrote the last summary ──────────────

/** Render the in-session badge with the props the renderer binds. */
async function renderBadge(options) {
	const booted = await bootClient({ sessionId: 's1', ...options });
	const badge = booted.registered.find((entry) => entry.slot === 'conversation.session.header.utilities');
	const face = badge.spec.inject('s1');
	const session = face.useSession();
	return {
		...booted,
		badge,
		face,
		props: { ...booted.bindFace(face), useSession: () => session, t: (key) => key },
	};
}

test('the badge names the route that actually wrote the last summary', async () => {
	// The pill face stays compact and consistent in width before, during, and after
	// compaction (never suddenly elongating with a truncated route name), while the
	// pill title and the popover show the exact route that wrote the last summary.
	const { badge, props, renderComponent, eventSource } = await renderBadge({
		clickBadge: true,
		eventSource: makeEventSource([summaryEntry({ sourceCommandId: 'cmd-c2ca4fdc-1' })]),
	});
	const tree = renderComponent(badge.component, props);
	const pill = nodesWhere(tree, (node) => node.type === 'button' && String(node.props?.className ?? '').includes('ccbBadge'))[0];
	assert.doesNotMatch(text(pill), /gateway-a\/model-b/, 'pill face stays compact without appending model route');
	assert.match(pill.props.title, /gateway-a\/model-b/, 'pill hover title carries last compaction route');

	const rendered = text(tree);
	assert.match(rendered, /gateway-a\/model-b/, 'popover names the route that produced the summary');
	assert.match(rendered, /lastManual/, 'a /compact is a manual compaction');
	assert.doesNotMatch(rendered, /lastAuto/, 'and must not also claim to be automatic');
	// The badge reads the window the host handed it, not a re-fetch of its own.
	assert.equal(eventSource.getSnapshot().entries.length, 1);
});

test('a compaction the engine triggered itself is labelled automatic', async () => {
	// No `sourceCommandId` is the whole difference: the engine's own trigger wrote
	// the record, and an operator reading "automatic" knows the compaction landed
	// mid-turn rather than because they asked for it.
	const { badge, props, renderComponent } = await renderBadge({
		clickBadge: true,
		eventSource: makeEventSource([summaryEntry({ sourceCommandId: undefined })]),
	});
	const rendered = text(renderComponent(badge.component, props));

	assert.match(rendered, /lastAuto/);
	assert.doesNotMatch(rendered, /lastManual/);
});

test('a session with no compaction yet names no route', async () => {
	// An empty window is the ordinary state of a fresh conversation. The popover
	// keeps the last-compaction row in place consistently (showing lastSummaryNone)
	// so the layout does not jump after the first compaction.
	const { badge, props, renderComponent } = await renderBadge({ clickBadge: true, eventSource: makeEventSource() });
	const compact = text(renderComponent(badge.component, props));

	assert.doesNotMatch(compact, /model-b/, 'no record means no route to name');
	assert.doesNotMatch(compact, /undefined/, 'and certainly not a fabricated one');
	assert.match(compact, /lastSummaryNone/, 'last-compaction row stays visible consistently before first compaction');
});

test('a session with no event window leaves the badge on its policy face', async () => {
	// A stub session, or one whose event source has not been wired, must degrade
	// to the policy readout. Throwing here would take the whole header down.
	const { badge, props, renderComponent } = await renderBadge({ noEventSource: true });
	const rendered = text(renderComponent(badge.component, props));

	assert.match(rendered, /pThreshold/, 'the policy face survives');
	assert.doesNotMatch(rendered, /model-b/);
	assert.doesNotMatch(rendered, /undefined/, 'no route may be invented from a missing window');
});

test('a compaction that lands while the session is open moves the badge', async () => {
	// The badge reads the window through a subscription, so a tree asserted
	// before the mount effect runs is the tree of a badge that never subscribed.
	// The host publishes synchronously on every accepted window mutation; this
	// drives that exact path rather than trusting the initial read.
	const { badge, props, renderComponent, renderAgain, eventSource, runEffects } = await renderBadge({
		clickBadge: true,
		eventSource: makeEventSource(),
	});

	const before = text(renderComponent(badge.component, props));
	assert.doesNotMatch(before, /model-b/, 'nothing has been compacted yet');

	const dispose = runEffects();
	eventSource.append(summaryEntry());
	const after = text(renderAgain(badge.component, props));
	assert.match(
		after,
		/gateway-a\/model-b/,
		'the subscription must carry a record that lands later into the tree',
	);
	dispose();
});

// ── the settings card: one input per budget, two units ───────────────────────

test('a token count typed into the card replaces the ratio in the same commit', async () => {
	// The card is a view of a document the engine reads *raw* (the file section),
	// so a unit change has to remove the form it replaced: leaving both keys in
	// the section is the one state where "which unit wins" depends on the reader.
	const { entry, props, mutations, renderComponent, renderAgain } = await bootCard({
		policy: {
			value: { auto: true, default: { threshold: 0.2, retain: 0.08 } },
			user: { default: { threshold: 0.2, retain: 0.08 } },
		},
	});
	let tree = renderComponent(entry.component, props);
	assert.equal(inputFor(tree, '0.8').props.value, '0.2', 'the ratio form is what the layer states');

	// 1 or more can only be a token count; below 1 can only be a ratio. One input,
	// no unit selector — the shape of the number is the unit.
	inputFor(tree, '0.8').props.onChange({ target: { value: '200000' } });
	tree = renderAgain(entry.component, props);
	assert.equal(inputFor(tree, '0.8').props.value, '200000', 'the staged value is shown, not reformatted');
	assert.equal(inputFor(tree, '0.8').props.className, 'ccInput', 'a token count is not an invalid ratio');

	saveButton(tree).props.onClick();
	await new Promise((resolve) => setImmediate(resolve));
	assert.deepEqual(mutations, [
		[
			{ op: 'unset', path: ['default', 'threshold'] },
			{ op: 'set', path: ['default', 'thresholdTokens'], value: 200000 },
		],
	]);
});

test('the card shows the merged layer\'s token form even when the base left a ratio beside it', async () => {
	// The exact state the settings provider produces: the user section says
	// `thresholdTokens`, the composition base still says `threshold`. The engine
	// acts on the token form, so the input has to show it — a ratio shown here
	// while the engine uses another number is the bug this whole path is about.
	const { entry, props, renderComponent } = await bootCard({
		policy: {
			value: { auto: true, default: { threshold: 0.8, thresholdTokens: 200_000 } },
			user: { default: { thresholdTokens: 200_000 } },
		},
	});
	const tree = renderComponent(entry.component, props);
	assert.equal(inputFor(tree, '0.8').props.value, '200000');
	assert.equal(inputFor(tree, '0.8').props.placeholder, '0.8', 'the placeholder still hints the ratio form');
	// The base's ratio is not an override of the user's layer, but the user's
	// token value is — so the reset affordance appears.
	assert.deepEqual(
		nodesWhere(tree, (node) => node.type === 'button' && node.props.children === 'reset').length,
		1,
	);
});

test('a ratio typed over a token policy removes the token form', async () => {
	const { entry, props, mutations, renderComponent, renderAgain } = await bootCard({
		policy: {
			value: { auto: true, default: { thresholdTokens: 200_000, retain: 0.01 } },
			user: { default: { thresholdTokens: 200_000, retain: 0.01 } },
		},
	});
	let tree = renderComponent(entry.component, props);
	assert.equal(inputFor(tree, '0.8').props.value, '200000');

	inputFor(tree, '0.8').props.onChange({ target: { value: '0.25' } });
	tree = renderAgain(entry.component, props);
	saveButton(tree).props.onClick();
	await new Promise((resolve) => setImmediate(resolve));
	assert.deepEqual(mutations.at(-1), [
		{ op: 'set', path: ['default', 'threshold'], value: 0.25 },
		{ op: 'unset', path: ['default', 'thresholdTokens'] },
	]);
});

test('the card refuses a value that is neither a ratio nor a whole token count', async () => {
	const { entry, props, renderComponent, renderAgain } = await bootCard({
		policy: { value: { auto: true, default: {} }, user: {} },
	});
	let tree = renderComponent(entry.component, props);
	for (const bad of ['1.5', 'abc', '0', '-5']) {
		inputFor(tree, '0.8').props.onChange({ target: { value: bad } });
		tree = renderAgain(entry.component, props);
		const input = inputFor(tree, '0.8');
		assert.equal(input.props.className, 'ccInput ccInputInvalid', `"${bad}" must be flagged`);
		assert.equal(saveButton(tree).props.disabled, true, `"${bad}" must block the commit`);
	}
	// Blank is "inherit", never an error.
	inputFor(tree, '0.8').props.onChange({ target: { value: '' } });
	tree = renderAgain(entry.component, props);
	assert.equal(inputFor(tree, '0.8').props.className, 'ccInput');
	assert.equal(saveButton(tree).props.disabled, false, 'clearing the override is a legal edit');
});

test('the card only compares budgets stated in one unit', async () => {
	// 0.3 is not "less than" 200000 in any meaningful sense; the host compares
	// them in tokens once it has the window, so the card must not invent an error.
	const mixed = await bootCard({
		policy: {
			value: { auto: true, default: { thresholdTokens: 200_000, retain: 0.3 } },
			user: { default: { thresholdTokens: 200_000, retain: 0.3 } },
		},
	});
	const mixedTree = mixed.renderComponent(mixed.entry.component, mixed.props);
	assert.deepEqual(nodesWhere(mixedTree, (node) => node.props?.className === 'ccError'), []);

	// Same unit, inverted: the engine would reject the document, so the card must
	// say so before the write reaches the service.
	const same = await bootCard({
		policy: { value: { auto: true, default: {} }, user: {} },
	});
	let tree = same.renderComponent(same.entry.component, same.props);
	inputFor(tree, '0.8').props.onChange({ target: { value: '0.2' } });
	tree = same.renderAgain(same.entry.component, same.props);
	inputFor(tree, '0.16').props.onChange({ target: { value: '0.3' } });
	tree = same.renderAgain(same.entry.component, same.props);
	assert.deepEqual(
		nodesWhere(tree, (node) => node.props?.className === 'ccError').map((node) => node.props.children),
		['retainAbove'],
	);
	assert.equal(saveButton(tree).props.disabled, true);
});

test('resetting a budget clears both units', async () => {
	const { entry, props, mutations, renderComponent } = await bootCard({
		policy: {
			value: { auto: true, default: { thresholdTokens: 200_000 } },
			user: { default: { thresholdTokens: 200_000 } },
		},
	});
	const tree = renderComponent(entry.component, props);
	const reset = nodesWhere(tree, (node) => node.type === 'button' && node.props.children === 'reset')[0];
	reset.props.onClick();
	await new Promise((resolve) => setImmediate(resolve));
	assert.deepEqual(mutations, [
		[
			{ op: 'unset', path: ['default', 'threshold'] },
			{ op: 'unset', path: ['default', 'thresholdTokens'] },
		],
	]);
});

test('resetting a single-unit field unsets only that field', async () => {
	// `formsOf` expands a budget into its ratio/token pair, and applying it to every
	// reset invented a sibling for each single-unit field: resetting `maxTokens`
	// unset `maxTokensTokens`, and resetting the fallback chain unset
	// `summarizationFallbackTokens`. Writing a path that cannot exist into the
	// operator's document is a real edit, not a harmless no-op.
	const { entry, props, mutations, renderComponent } = await bootCard({
		policy: {
			value: { auto: true, default: { maxTokens: 4096, summarizationFallback: ['local/weak'] } },
			user: { default: { maxTokens: 4096, summarizationFallback: ['local/weak'] } },
		},
	});
	const tree = renderComponent(entry.component, props);
	const resets = nodesWhere(tree, (node) => node.type === 'button' && node.props.children === 'reset');
	// The first reset in card order belongs to `maxTokens`, which is a single-unit
	// field and so is the case that used to invent a sibling.
	resets[0].props.onClick();
	await new Promise((resolve) => setImmediate(resolve));
	assert.deepEqual(mutations[0], [{ op: 'unset', path: ['default', 'maxTokens'] }], 'only the field itself is cleared');
	assert.equal(
		mutations[0].some((op) => op.path[1] === 'maxTokensTokens'),
		false,
		'no invented sibling key is written',
	);
});

test('the panel states the compactable room and warns when a summary cannot fit', async () => {
	const policy = {
		value: { auto: true, default: { threshold: 0.2, retain: 0.195 } },
		user: { default: { threshold: 0.2, retain: 0.195 } },
	};
	const { registered, renderComponent, bindFace } = await bootClient({
		sessionId: 's1',
		policy,
		pressure: { pressureTokens: 180_000, contextWindow: 1_000_000 },
		clickBadge: true,
	});
	const badge = registered.find((entry) => entry.slot === 'conversation.session.header.utilities');
	const face = badge.spec.inject('s1');
	const session = face.useSession();
	const rendered = text(
		renderComponent(badge.component, { ...bindFace(face), useSession: () => session, t: (key) => key }),
	);
	assert.match(rendered, /pGap/, 'the panel names the room a compaction has');
	assert.match(rendered, /5K/, '200K trigger − 195K retention');
	assert.match(rendered, /pGapWarn/, 'and warns below the 8192-token floor');
});

test('a token-declared budget shows the share of the window it occupies', async () => {
	const policy = {
		value: { auto: true, default: { thresholdTokens: 200_000, retainTokens: 80_000 } },
		user: { default: { thresholdTokens: 200_000, retainTokens: 80_000 } },
	};
	const { registered, renderComponent, bindFace } = await bootClient({
		sessionId: 's1',
		policy,
		pressure: { pressureTokens: 40_000, contextWindow: 1_000_000 },
		clickBadge: true,
	});
	const badge = registered.find((entry) => entry.slot === 'conversation.session.header.utilities');
	const face = badge.spec.inject('s1');
	const session = face.useSession();
	const rendered = text(
		renderComponent(badge.component, { ...bindFace(face), useSession: () => session, t: (key) => key }),
	);
	// 200000 / 1M is 20%, and the panel must derive that rather than fall back to
	// the engine default 80% — otherwise the headline contradicts the policy.
	assert.match(rendered, /20%/);
	assert.doesNotMatch(rendered, /80%/);
	assert.match(rendered, /8%/);
	assert.doesNotMatch(rendered, /pGapWarn/, '720K of room is plenty');
});

test('a per-provider layer can be added, filled in and saved', async () => {
	// The per-provider layer is the coarser of the two override planes, and the
	// only one the card can write: `models[]` is a list, and the settings writer
	// replaces arrays whole, so a list editor would rewrite the operator's whole
	// table on every keystroke.
	const { entry, props, mutations, renderComponent, renderAgain } = await bootCard({
		policy: { value: { auto: true, default: { threshold: 0.8 } }, user: {} },
	});
	let tree = renderComponent(entry.component, props);
	assert.equal(layerSelect(tree).props.value, '', 'the card opens on the global default');

	// The catalog has not resolved in this harness, so the control falls back to
	// a typed route id — "the catalog failed" must not mean "cannot configure".
	addControl(tree, 'input').props.onChange({ target: { value: 'gateway-b' } });
	tree = renderAgain(entry.component, props);
	addButton(tree).props.onClick();
	tree = renderAgain(entry.component, props);

	assert.equal(layerSelect(tree).props.value, 'gateway-b', 'adding selects the new layer');
	assert.equal(
		inputFor(tree, '0.8').props.value,
		'',
		'a new layer starts empty: showing the inherited value would stage it as the user\'s own',
	);

	inputFor(tree, '0.8').props.onChange({ target: { value: '0.5' } });
	tree = renderAgain(entry.component, props);
	saveButton(tree).props.onClick();
	await tick();
	assert.deepEqual(mutations[0], [
		{ op: 'set', path: ['providers', 'gateway-b', 'threshold'], value: 0.5 },
		{ op: 'unset', path: ['providers', 'gateway-b', 'thresholdTokens'] },
	]);
});

test('provider layers match casing independently and edits reuse the user key', async () => {
	const policy = {
		value: { default: { threshold: 0.8 }, providers: { Gateway: { threshold: 0.5 } } },
		user: { providers: { gateway: { threshold: 0.5 } } },
		base: { providers: { GATEWAY: { threshold: 0.6 } } },
	};
	const { entry, props, mutations, renderComponent, renderAgain } = await bootCard({ policy });
	let tree = renderComponent(entry.component, props);
	addControl(tree, 'input').props.onChange({ target: { value: 'gAtEwAy' } });
	tree = renderAgain(entry.component, props);
	addButton(tree).props.onClick();
	tree = renderAgain(entry.component, props);
	assert.equal(layerSelect(tree).props.value, 'Gateway');
	assert.equal(nodesWhere(tree, (node) => node.type === 'option' && typeof node.props.value === 'string' && node.props.value.toLowerCase() === 'gateway').length, 1);
	assert.equal(inputFor(tree, '0.6').props.value, '0.5');
	assert.equal(nodesWhere(tree, (node) => node.type === 'option' && node.props.value === 'Gateway')[0].props.children, 'Gateway · pUser');
	inputFor(tree, '0.6').props.onChange({ target: { value: '0.4' } });
	tree = renderAgain(entry.component, props);
	saveButton(tree).props.onClick();
	await tick();
	assert.deepEqual(mutations[0], [
		{ op: 'set', path: ['providers', 'gateway', 'threshold'], value: 0.4 },
		{ op: 'unset', path: ['providers', 'gateway', 'thresholdTokens'] },
	]);
	tree = renderAgain(entry.component, props);
	removeButton(tree).props.onClick();
	await tick();
	assert.ok(mutations[1].every((op) => op.op === 'unset' && op.path[1] === 'gateway'));
});

test('switching layers discards the staged edit instead of carrying it over', async () => {
	const { entry, props, mutations, renderComponent, renderAgain } = await bootCard({
		policy: {
			value: { auto: true, default: { threshold: 0.8 }, providers: { 'gateway-b': { threshold: 0.5 } } },
			user: {},
		},
	});
	let tree = renderComponent(entry.component, props);
	inputFor(tree, '0.8').props.onChange({ target: { value: '0.33' } });
	tree = renderAgain(entry.component, props);
	assert.equal(inputFor(tree, '0.8').props.value, '0.33', 'staged on the global default');

	layerSelect(tree).props.onChange({ target: { value: 'gateway-b' } });
	tree = renderAgain(entry.component, props);
	assert.equal(inputFor(tree, '0.8').props.value, '0.5', 'the route layer shows its own value');
	assert.equal(saveButton(tree), undefined, 'and nothing is dirty, so 0.33 cannot be written into it');
	assert.deepEqual(mutations, []);
});

test('automatic switch edits the selected layer and can reset its override', async () => {
	const policy = { value: { auto: true, default: { auto: false }, providers: { 'gateway-b': { auto: true } } },
		user: { providers: { 'gateway-b': { auto: true } } } };
	const { entry, props, mutations, renderComponent, renderAgain } = await bootCard({ policy });
	let tree = renderComponent(entry.component, props);
	const toggle = (view) => nodesWhere(view, (node) => node.type === 'input' && node.props['aria-label'] === 'enable')[0];
	assert.equal(toggle(tree).props.checked, false);
	layerSelect(tree).props.onChange({ target: { value: 'gateway-b' } });
	tree = renderAgain(entry.component, props);
	assert.equal(toggle(tree).props.checked, true);
	toggle(tree).props.onChange({ target: { checked: false } });
	tree = renderAgain(entry.component, props);
	saveButton(tree).props.onClick();
	await tick();
	assert.deepEqual(mutations[0], [{ op: 'set', path: ['providers', 'gateway-b', 'auto'], value: false }]);
	tree = renderAgain(entry.component, props);
	const reset = nodesWhere(tree, (node) => node.type === 'button' && node.props.children === 'reset')[0];
	reset.props.onClick();
	await tick();
	assert.deepEqual(mutations[1], [{ op: 'unset', path: ['providers', 'gateway-b', 'auto'] }]);
});

test('the route layer the composition declares is selectable and removable in one commit', async () => {
	const document = {
		value: {
			auto: true,
			default: { threshold: 0.8 },
			providers: { 'gateway-b': { threshold: 0.5, summarizationModel: 'deepseek-official/flash' } },
		},
		user: { providers: { 'gateway-b': { threshold: 0.5 } } },
	};
	const { entry, props, mutations, renderComponent, renderAgain } = await bootCard({ policy: document });
	let tree = renderComponent(entry.component, props);

	const options = nodesWhere(tree, (node) => node.type === 'option').map((node) => node.props.value);
	assert.ok(options.includes('gateway-b'), 'a route from the composition base is offered, not only user-written ones');
	const labelled = nodesWhere(tree, (node) => node.props.value === 'gateway-b')[0];
	assert.equal(labelled.props.children, 'gateway-b · pUser', 'a route the user layer also states is marked as theirs');

	layerSelect(tree).props.onChange({ target: { value: 'gateway-b' } });
	tree = renderAgain(entry.component, props);
	assert.equal(inputFor(tree, '0.8').props.value, '0.5', 'the selected route layer is what the fields show');

	removeButton(tree).props.onClick();
	await tick();
	assert.equal(mutations[0].length, 11, 'removing a layer clears every field it can carry');
	assert.ok(mutations[0].some((op) => op.path[2] === 'auto'));
	assert.ok(
		mutations[0].every((op) => op.op === 'unset' && op.path[0] === 'providers' && op.path[1] === 'gateway-b'),
		'and only unsets this route\'s keys',
	);
	assert.ok(
		mutations[0].some((op) => op.path[2] === 'thresholdTokens') &&
			mutations[0].some((op) => op.path[2] === 'compactionRetries'),
		'including the keys this card does not render, so the button means what it says',
	);

	tree = renderAgain(entry.component, props);
	assert.equal(layerSelect(tree).props.value, '', 'and the card returns to the global default');
});

test('the hints quote the composition policy, not the plugin schema defaults', async () => {
	// A host whose composition row declares `default.threshold: 0.6`: the
	// deployment default IS 0.6, so a cleared field must advertise 0.6. The
	// plugin's own 0.8 is only what a host that declares nothing falls back to —
	// advertising it here read as "this session compacts at 80% of the window",
	// four times the point the engine actually fires at.
	const policy = {
		status: 'ready',
		mode: 'host',
		value: { auto: true, default: {} },
		base: { default: { threshold: 0.6, summarizationModel: 'auto', retain: 0.1 } },
		user: {},
	};
	const { entry, props, renderComponent } = await bootCard({ policy });
	const tree = renderComponent(entry.component, props);

	assert.equal(inputFor(tree, '0.6').props.value, '', 'the user layer states nothing, so the field stays blank');
	assert.equal(inputFor(tree, '0.1').props.value, '', 'and so does the retained tail');
	assert.equal(inputFor(tree, '0.8'), undefined, 'the plugin schema default is not advertised as the deployment default');
	assert.equal(inputFor(tree, '0.16'), undefined, 'nor is the retain one');
});

test('a memory-mode client is told what it cannot read or write', async () => {
	// A remote browser: the host never hands it the settings document and never
	// accepts its writes. Rendering the schema defaults as if they were policy is
	// the failure mode this guards — the card has to say the plane is out of reach.
	const policy = { status: 'unavailable', mode: 'memory', value: undefined, base: undefined, user: {}, writable: false };
	const { entry, props, renderComponent } = await bootCard({ policy });
	const tree = renderComponent(entry.component, props);

	const note = nodesWhere(tree, (node) => node.type === 'p' && node.props.children === 'memoryNote')[0];
	assert.ok(note, 'the card explains the memory partition instead of showing defaults as if they were the policy');
	assert.equal(inputFor(tree, '0.8').props.disabled, true, 'a field it cannot save is not left editable');
	assert.equal(saveButton(tree), undefined, 'and there is nothing to commit while nothing stages');
});

test('a write the host refuses is reported instead of silently doing nothing', async () => {
	const policy = { status: 'ready', mode: 'host', value: { auto: true, default: {} }, base: undefined, user: {}, writable: false };
	const { entry, props, mutations, renderComponent, renderAgain } = await bootCard({ policy, mutateRefused: true });
	let tree = renderComponent(entry.component, props);

	inputFor(tree, '0.8').props.onChange({ target: { value: '0.5' } });
	tree = renderAgain(entry.component, props);
	saveButton(tree).props.onClick();
	await tick();
	tree = renderAgain(entry.component, props);

	assert.equal(mutations.length, 1, 'the attempt reached the form');
	const error = nodesWhere(tree, (node) => node.type === 'p' && node.props.children === 'writeRefused')[0];
	assert.ok(error, 'a refusal has to surface: a save that does nothing looks exactly like a save that worked');
});

test('the card asks for the profile entry that owns the policy', async () => {
	// 0.2.0 keys settings forms by profile entry id (`configForms.get`'s own doc:
	// "Unique Host plugin entry id"), because the settings document IS the profile
	// patch. Asking for a namespace the plugin used to *publish* answers
	// `unavailable` forever — which is how the panel came to advertise the
	// plugin's 0.8 while the deployment ran 0.6.
	const { asked } = await bootCard({});
	assert.equal(asked[0], 'compaction-control-settings', 'the exposed settings entry is the engine authority');
	assert.ok(asked.includes('compaction-control-host'), 'the older entry stays as a fallback for other profiles');
});

test('the badge says the policy is unreadable instead of inventing the engine default', async () => {
	// A remote browser's form is memory-mode (`status: 'unavailable'`). The badge
	// used to fall through to `ENGINE_DEFAULT_THRESHOLD` and render the plugin's
	// own 0.8 as "80% · 800K" against a 1M window — a number indistinguishable
	// from a configured trigger, and a third off the real 0.6 the engine fires at.
	const { registered } = await bootClient({
		sessionId: 's1',
		pressure: { pressureTokens: 40_000, contextWindow: 1_000_000 },
		policy: { status: 'unavailable', mode: 'memory', value: undefined, user: undefined },
	});
	const badge = registered.find((entry) => entry.slot === 'conversation.session.header.utilities');
	const face = badge.spec.inject('s1');
	assert.equal(face.usePolicy((value) => value)?.status, 'unavailable', 'the fixture is a memory-mode client');

	const element = badge.component({ ...face, t: (key) => key });
	const texts = [
		...nodesWhere(element, (node) => typeof node.props?.children === 'string').map((node) => node.props.children),
		...nodesWhere(element, (node) => typeof node.props?.['aria-label'] === 'string').map((node) => node.props['aria-label']),
	];
	assert.ok(texts.includes('badgeUnknown'), `the badge states its state (saw: ${texts.join(' | ')})`);
	assert.equal(
		texts.some((text) => /\d+\s*%|\d+K/.test(text)),
		false,
		`no fabricated trigger may reach the badge (saw: ${texts.join(' | ')})`,
	);
});

test('the model list notice is honest: loading while pending, gone once read, a failure named', async () => {
	// 2026-11-30: the condition was inverted — the loading line rendered once the
	// catalog had *resolved* and never while it was pending, so the card carried
	// "Reading the model list…" for as long as it stayed open (Models page, web).
	const ready = await bootCard();
	let tree = ready.renderComponent(ready.entry.component, ready.props);
	assert.match(text(tree), /modelLoading/, 'pending: say so');
	ready.runEffects();
	await tick();
	await tick();
	tree = ready.renderAgain(ready.entry.component, ready.props);
	assert.doesNotMatch(text(tree), /modelLoading/, '★ resolved: the notice must go away');
	assert.doesNotMatch(text(tree), /modelFailed/);

	const failed = await bootCard({ modelCatalog: async () => ({ ok: false, error: { code: 'x', message: 'y' } }) });
	tree = failed.renderComponent(failed.entry.component, failed.props);
	failed.runEffects();
	await tick();
	await tick();
	tree = failed.renderAgain(failed.entry.component, failed.props);
	assert.match(text(tree), /modelFailed/, '★ a failed read is named, not reported as still loading');
	assert.doesNotMatch(text(tree), /modelLoading/);
});

test('the badge popover is an opaque surface with a two-column layout', async () => {
	// 2026-11-30, web GUI: the panel used `--dsw-specific-menu` (a 64 %-alpha
	// colour) with no backdrop filter, so the conversation showed through it, and
	// `.ccbKey{flex:none}` let a long label squeeze the value column to one
	// character per line.
	const source = await readFile(CLIENT_ENTRY, 'utf8');
	const rule = (selector) => {
		const match = source.match(new RegExp(`${selector.replace('.', '\\.')}\\{([^}]*)\\}`));
		assert.ok(match, `${selector} must be styled`);
		return match[1];
	};
	assert.doesNotMatch(source, /background:var\(--dsw-specific-menu\)/, 'a translucent menu tint is not a surface');
	assert.match(rule('.ccbPanel'), /background:var\(--dsw-alias-(hovercard-bg|bg-layer-1)\)/);
	assert.match(rule('.ccbRow'), /display:grid/);
	assert.doesNotMatch(rule('.ccbKey'), /flex:none/);
});

test('the card and the popover name the presets the takeover row rewrote, and stay silent without that row', async () => {
	// 2026-12-01: dsh-web-app's presets run the stock engine inside an isolated
	// `compaction` group, so `/compact` there ignored the policy. The takeover
	// row swaps that row and the engine reports which presets it reached; the
	// operator must be able to see that from the card instead of trusting it.
	const runtime = { threshold: 0.42, retain: 0.08, auto: true, source: 'companion', fiber: 'root', presets: ['standard', 'minimal'] };
	const ready = await bootCard();
	ready.props.useEngineRuntime = () => ({ status: 'ready', value: runtime });
	let tree = ready.renderComponent(ready.entry.component, ready.props);
	assert.match(text(tree), /presetsLabel: standard, minimal/, 'the card lists the taken-over presets');
	assert.match(text(tree), /presetsHint/);

	const bare = await bootCard();
	bare.props.useEngineRuntime = () => ({ status: 'ready', value: { ...runtime, presets: undefined } });
	tree = bare.renderComponent(bare.entry.component, bare.props);
	assert.doesNotMatch(text(tree), /presetsLabel/, 'without the takeover row there is nothing to claim');

	const headless = await bootCard();
	headless.props.useEngineRuntime = () => ({ status: 'ready', value: { ...runtime, presets: [] } });
	tree = headless.renderComponent(headless.entry.component, headless.props);
	assert.match(text(tree), /presetsLabel: presetsNone/, 'a composition with no presets says so');

	const badge = await renderBadge({ clickBadge: true, eventSource: makeEventSource() });
	badge.props.useEngineRuntime = () => ({ status: 'ready', value: runtime });
	let badgeTree = badge.renderComponent(badge.badge.component, badge.props);
	const disclosure = nodesWhere(badgeTree, (node) => node.type === 'button' && node.props?.className === 'ccbDisclosureBtn')[0];
	disclosure.props.onClick();
	badgeTree = badge.renderAgain(badge.badge.component, badge.props);
	const panel = text(badgeTree);
	assert.match(panel, /presetsLabel[\s\S]*standard, minimal/, 'the expanded popover carries the same line');
});

test('the engine line reports a token-budget policy in tokens, not as a bare source name', async () => {
	// 2026-12-01, real host: a `thresholdTokens: 12000` policy produced the line
	// "Applied by the engine: cordis.patch.yml" — the formatter only knew ratios,
	// so a report with numbers in it read as a report with none.
	const ready = await bootCard();
	ready.props.useEngineRuntime = () => ({
		status: 'ready',
		value: { thresholdTokens: 12000, retainTokens: 1000, auto: true, source: 'cordis.patch.yml', fiber: 'root' },
	});
	let tree = ready.renderComponent(ready.entry.component, ready.props);
	assert.match(text(tree), /engineLabel: 12K · 1K · cordis\.patch\.yml/);
	// Both units present (ratio inherited from the bundle, token override saved):
	// the resolver applies the tokens, so the line names the tokens.
	const both = await bootCard();
	both.props.useEngineRuntime = () => ({
		status: 'ready',
		value: { threshold: 0.8, thresholdTokens: 9000, retainTokens: 1000, auto: true, source: 'cordis.patch.yml', fiber: 'root' },
	});
	tree = both.renderComponent(both.entry.component, both.props);
	assert.match(text(tree), /engineLabel: 9K · 1K · cordis\.patch\.yml/);
	assert.doesNotMatch(text(tree), /80%/, '★ the ratio is the number the engine is not applying');
});

test('maxTokens and headroomTokens reject invalid input and block saving', async () => {
	const { entry, props, renderComponent, renderAgain } = await bootCard({
		policy: { value: { auto: true, default: {} }, user: {} },
	});
	let tree = renderComponent(entry.component, props);

	const maxTokensInput = () =>
		nodesWhere(tree, (node) => node.type === 'input' && node.props['aria-label'] === 'maxTokens')[0];
	const headroomInput = () =>
		nodesWhere(tree, (node) => node.type === 'input' && node.props['aria-label'] === 'headroom')[0];

	maxTokensInput().props.onChange({ target: { value: '0' } });
	tree = renderAgain(entry.component, props);
	assert.equal(maxTokensInput().props.className, 'ccInput ccInputInvalid');
	assert.ok(text(tree).includes('maxTokensInvalid'));
	assert.equal(saveButton(tree).props.disabled, true);

	maxTokensInput().props.onChange({ target: { value: '4096' } });
	tree = renderAgain(entry.component, props);
	assert.equal(maxTokensInput().props.className, 'ccInput');
	assert.equal(saveButton(tree).props.disabled, false);

	headroomInput().props.onChange({ target: { value: '-10' } });
	tree = renderAgain(entry.component, props);
	assert.equal(headroomInput().props.className, 'ccInput ccInputInvalid');
	assert.ok(text(tree).includes('headroomInvalid'));
	assert.equal(saveButton(tree).props.disabled, true);

	headroomInput().props.onChange({ target: { value: '0' } });
	tree = renderAgain(entry.component, props);
	assert.equal(headroomInput().props.className, 'ccInput');
	assert.equal(saveButton(tree).props.disabled, false);
});

test('discard button clears staged edits without mutating the document', async () => {
	const { entry, props, mutations, renderComponent, renderAgain } = await bootCard({
		policy: { value: { auto: true, default: { threshold: 0.6 } }, user: { default: { threshold: 0.6 } } },
	});
	let tree = renderComponent(entry.component, props);
	inputFor(tree, '0.8').props.onChange({ target: { value: '0.45' } });
	tree = renderAgain(entry.component, props);
	assert.equal(inputFor(tree, '0.8').props.value, '0.45');
	assert.ok(saveButton(tree));

	const discard = nodesWhere(tree, (node) => node.type === 'button' && node.props.children === 'discard')[0];
	assert.ok(discard, 'discard button appears alongside save while dirty');
	discard.props.onClick();
	tree = renderAgain(entry.component, props);

	assert.equal(inputFor(tree, '0.8').props.value, '0.6', 'staged edit is reverted');
	assert.equal(saveButton(tree), undefined, 'dirty action bar disappears after discard');
	assert.deepEqual(mutations, [], 'discard must not write to the settings form');
});

test('the badge compares engine runtime against default policy without false mismatch on provider overrides', async () => {
	const policy = {
		value: {
			auto: true,
			default: { threshold: 0.6, retain: 0.08 },
			providers: { 'gateway-b': { threshold: 0.35, retain: 0.08 } },
		},
		user: {},
	};
	const badge = await renderBadge({
		clickBadge: true,
		policy,
		modelSelection: { lastUsed: { provider: 'gateway-b', model: 'model-x' } },
		pressure: { pressureTokens: 40_000, contextWindow: 200_000 },
		eventSource: makeEventSource(),
	});
	badge.props.useEngineRuntime = () => ({
		status: 'ready',
		value: { threshold: 0.6, retain: 0.08, auto: true, source: 'cordis.patch.yml', fiber: 'root' },
	});
	const panel = text(badge.renderComponent(badge.badge.component, badge.props));
	assert.doesNotMatch(panel, /engineMismatch/, 'a provider override must not trigger a false engine mismatch');
});

test('the badge turns into a red alert pill when the engine is not mounted or out of sync', async () => {
	const policy = { value: { auto: true, default: { threshold: 0.42, retain: 0.08 } }, user: {} };
	const missing = await renderBadge({ clickBadge: true, policy, pressure: { pressureTokens: 10_000, contextWindow: 200_000 } });
	missing.props.useEngineRuntime = () => ({ status: 'ready', value: undefined });
	const missingTree = missing.renderComponent(missing.badge.component, missing.props);
	const missingBtn = nodesWhere(missingTree, (node) => node.type === 'button' && String(node.props?.className ?? '').includes('ccbBadge'))[0];
	assert.ok(missingBtn.props.className.includes('ccbBadgeAlert'), 'missing engine triggers red alert pill');
	assert.match(text(missingBtn), /badgeInactive/, 'pill headline states inactive');
	const alertBox = nodesWhere(missingTree, (node) => node.props?.className === 'ccbAlertBox')[0];
	assert.ok(alertBox, 'popover shows prominent alert box at top');
	assert.match(text(alertBox), /engineMissing/);

	const mismatch = await renderBadge({ clickBadge: true, policy, pressure: { pressureTokens: 10_000, contextWindow: 200_000 } });
	mismatch.props.useEngineRuntime = () => ({
		status: 'ready',
		value: { threshold: 0.8, retain: 0.16, auto: true, source: 'composition' },
	});
	const mismatchTree = mismatch.renderComponent(mismatch.badge.component, mismatch.props);
	const mismatchBtn = nodesWhere(mismatchTree, (node) => node.type === 'button' && String(node.props?.className ?? '').includes('ccbBadge'))[0];
	assert.ok(mismatchBtn.props.className.includes('ccbBadgeAlert'), 'mismatched engine triggers red alert pill');
	assert.match(text(mismatchBtn), /badgeMismatch/, 'pill headline states out of sync');
});

test('the badge animates while compaction is in progress and clears when it ends', async () => {
	const eventSource = makeEventSource([{ type: 'event', event: { type: 'compaction/start', seq: 100 } }]);
	const badge = await renderBadge({
		eventSource,
		policy: { value: { auto: true, default: { threshold: 0.42, retain: 0.08 } }, user: {} },
		pressure: { pressureTokens: 80_000, contextWindow: 200_000 },
	});
	badge.props.useEngineRuntime = () => ({
		status: 'ready',
		value: { threshold: 0.42, retain: 0.08, auto: true, source: 'cordis.patch.yml' },
	});
	let tree = badge.renderComponent(badge.badge.component, badge.props);
	const btn = () => nodesWhere(tree, (node) => node.type === 'button' && String(node.props?.className ?? '').includes('ccbBadge'))[0];
	assert.ok(btn().props.className.includes('ccbBadgeCompacting'), 'compacting class applied');
	assert.ok(nodesWhere(tree, (node) => node.props?.className === 'ccbWave').length === 1, 'ice sheen overlay rendered');
	assert.ok(nodesWhere(tree, (node) => node.props?.className === 'ccbDotIce').length === 1, 'ice crystal indicator rendered');
	assert.match(text(btn()), /badgeCompacting/);

	const dispose = badge.runEffects();
	eventSource.append({ type: 'event', event: { type: 'compaction/end', seq: 101 } });
	tree = badge.renderAgain(badge.badge.component, badge.props);
	assert.equal(btn().props.className.includes('ccbBadgeCompacting'), false, 'compacting class clears after end');
	assert.equal(nodesWhere(tree, (node) => node.props?.className === 'ccbWave').length, 0);
	dispose();
});

test('the badge enters approaching state at >= 80% of compaction threshold', async () => {
	const badge = await renderBadge({
		clickBadge: true,
		policy: { value: { auto: true, default: { threshold: 0.5, retain: 0.08 } }, user: {} },
		pressure: { pressureTokens: 85_000, contextWindow: 200_000 }, // 85K / 100K = 85%
	});
	badge.props.useEngineRuntime = () => ({
		status: 'ready',
		value: { threshold: 0.5, retain: 0.08, auto: true, source: 'cordis.patch.yml' },
	});
	const tree = badge.renderComponent(badge.badge.component, badge.props);
	const btn = nodesWhere(tree, (node) => node.type === 'button' && String(node.props?.className ?? '').includes('ccbBadge'))[0];
	assert.ok(btn.props.className.includes('ccbBadgeApproaching'), 'approaching state applied');
	assert.ok(nodesWhere(tree, (node) => node.props?.className === 'ccbFill ccbFillWarn').length === 1, 'amber progress fill');
	assert.equal(nodesWhere(tree, (node) => node.props?.className === 'ccbMeniscus').length, 0, 'no SVG meniscus seam');
	assert.ok(nodesWhere(tree, (node) => node.props?.className === 'ccbDot ccbDotBad ccbDotPulse').length === 1, 'pulsing amber dot');
	assert.ok(nodesWhere(tree, (node) => node.props?.className === 'ccbProgBar ccbProgBarWarn').length === 1, 'amber popover progress bar');
	assert.match(text(tree), /pApproachingHint/, 'popover notes imminent auto-compaction');
});

test('the popover supports inline quick-edit and one-click jump to full config', async () => {
	const mutations = [];
	let jumped = false;
	const badge = await renderBadge({
		clickBadge: true,
		policy: { value: { auto: true, default: { threshold: 0.42, retain: 0.08 } }, user: {} },
		pressure: { pressureTokens: 20_000, contextWindow: 200_000 },
	});
	badge.props.mutate = async (ops) => {
		mutations.push(ops);
		return true;
	};
	badge.props.openConfig = () => {
		jumped = true;
	};
	let tree = badge.renderComponent(badge.badge.component, badge.props);

	// Dangerous auto-compaction toggle is NOT exposed in the quick popover;
	// custom hover tooltips render with role="tooltip" instead of dotted native titles.
	const autoSwitch = nodesWhere(tree, (node) => node.type === 'input' && node.props?.type === 'checkbox')[0];
	assert.equal(autoSwitch, undefined, 'auto switch must not be exposed in quick popover');
	const tooltips = nodesWhere(tree, (node) => node.props?.role === 'tooltip');
	assert.ok(tooltips.length >= 2, 'custom hover tooltips render directly on key labels');
	const tipDots = nodesWhere(tree, (node) => node.props?.className === 'ccbTipDot');
	assert.equal(tipDots.length, 0, 'no redundant (?) circle icon next to labels');

	// Edit threshold inline and save
	const thresholdInput = nodesWhere(tree, (node) => node.type === 'input' && node.props?.['aria-label'] === 'pThreshold')[0];
	thresholdInput.props.onChange({ target: { value: '0.55' } });
	tree = badge.renderAgain(badge.badge.component, badge.props);
	const quickSave = nodesWhere(tree, (node) => node.type === 'button' && node.props?.children === 'quickSave')[0];
	assert.ok(quickSave, 'quick save button appears when dirty');
	quickSave.props.onClick();
	await tick();
	assert.deepEqual(mutations[0], [
		{ op: 'set', path: ['default', 'threshold'], value: 0.55 },
		{ op: 'unset', path: ['default', 'thresholdTokens'] },
	]);

	// Click Full settings button
	tree = badge.renderAgain(badge.badge.component, badge.props);
	const configBtn = nodesWhere(tree, (node) => node.type === 'button' && node.props?.className === 'ccbConfigBtn')[0];
	assert.ok(configBtn, 'full settings button renders in header');
	configBtn.props.onClick();
	assert.equal(jumped, true, 'openConfig callback invoked');
});

test('the settings card loads model catalog from remote.models.catalog (0.3.x) when remote.session.modelCatalog is absent', async () => {
	const v03 = await bootCard({
		get: (name) =>
			name === 'remote.models' ? { catalog: async () => ({ ok: true, value: { groups: [] } }) } : undefined,
		remote: { session: {} },
	});
	let tree = v03.renderComponent(v03.entry.component, v03.props);
	assert.match(text(tree), /modelLoading/);
	v03.runEffects();
	await tick();
	await tick();
	tree = v03.renderAgain(v03.entry.component, v03.props);
	assert.doesNotMatch(text(tree), /modelLoading/);
	assert.doesNotMatch(text(tree), /modelFailed/);
});
