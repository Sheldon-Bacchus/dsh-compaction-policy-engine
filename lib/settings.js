/**
 * Settings wiring for dsh-compaction-policy-engine.
 *
 * How the user's document reaches the engine (2026-11-30):
 *
 *   settings card ──mutate──▶ loader entry `compaction-control-settings`
 *                                   │ volatile cells, updated in place
 *                                   ▼
 *                         `compactionControlPolicy` service ──▶ engine (host plane
 *                                                                   or preset realm)
 *
 * The companion row's config is resolved by the loader into volatile cells, and
 * a save from the card updates those cells in place (`_commitVolatile` in
 * cordis-plugin-loader). A service that reads the cells is therefore a live view
 * of what the user saved: no file, no poll, no path to derive.
 *
 * What this module must not do is call a `settings` service API: the
 * `installSection` it used to call exists nowhere in dsh 0.2.2, so that channel
 * never delivered a single value — the engine ran on its baseline while the card,
 * fed by the loader, showed the saved numbers. Measured on a Win11 desktop over
 * days (2026-11-24 → 11-30).
 *
 * @module dsh-compaction-policy-engine/settings
 */

import z from '@deepseek-ai/schemastery';
import { isVolatile } from '@deepseek-ai/cosmokit';

/** The settings namespace this plugin owns. Must be lowercase-hyphenated. */
export const SETTINGS_NS = 'compaction-control';

/**
 * The cordis service through which the companion row hands its live document to
 * every engine that can see it (the host plane and each preset realm).
 */
export const POLICY_SERVICE = 'compactionControlPolicy';
/** Host service the preset-takeover row publishes its outcome under. */
export const PRESETS_SERVICE = 'compactionControlPresets';

/**
 * Fields shared by the global default and every override layer. The vocabulary
 * mirrors `policy.js` (`threshold`/`retain`), not the parent's
 * (`thresholdRatio`/`retainRatio`); the translation happens once, in
 * `toBasicConfig`. Every field is optional — a settings section is a partial
 * override by nature.
 */
const layerFields = {
	auto: z.boolean().description('enable automatic compaction for this policy layer'),
	threshold: z.number().description('compact at this fraction of the context window'),
	thresholdTokens: z
		.number()
		.step(1)
		.min(1)
		.description('compact at this many tokens of context; needs a route that declares a window'),
	retain: z.number().description('verbatim tail to keep, as a fraction of the context window'),
	retainTokens: z.number().step(1).min(1).description('verbatim tail to keep, in tokens; must be below the threshold'),
	summarizationModel: z.string().description('"auto", or an explicit "provider/model"'),
	summarizationFallback: z
		.array(z.string())
		.description('ordered "provider/model" routes tried when the primary summarization route fails; strongest free first, paid last'),
	headroomTokens: z.number().step(1).min(0).description('tokens kept free below the threshold for the summary to be smaller than what it replaces'),
	maxTokens: z.number().step(1).min(1).description('cap on the generated summary length'),
	compactionRetries: z.number().step(1).min(0).description('retries when summarization fails'),
	maxOverflowRetries: z.number().step(1).min(0).description('retries after a context overflow'),
};

/** One exact-target override: the shared fields plus the route it applies to. */
const modelLayer = z.object({
	provider: z.string().required(),
	model: z.string().required(),
	...layerFields,
});

/**
 * What the engine reports back: the policy it actually applies, written into a
 * volatile `runtime` cell the settings plane reads.
 *
 * This is the answer to "did my change reach the session I am looking at".
 * Without it the card can only echo the saved document, and a document that
 * never arrived looks exactly like one that did. Flat and JSON-only: cosmokit
 * freezes what a cell holds, and the value crosses the wire to the browser.
 */
export const runtimeSchema = z.object({
	threshold: z.number().description('the ratio the gate applies'),
	thresholdTokens: z.number().step(1).min(1).description('the absolute budget the gate applies'),
	retain: z.number().description('the tail ratio a compaction keeps'),
	retainTokens: z.number().step(1).min(1).description('the absolute tail a compaction keeps'),
	auto: z.boolean().description('whether the pressure gate is armed'),
	source: z.string().description('which layer the engine resolved last'),
	fiber: z.string().description('the mount that reported'),
	preset: z.string().description('the agent preset whose realm the reporting engine serves'),
	presets: z.array(z.string()).description('agent presets whose compaction group now runs this engine'),
	updatedAt: z.number().description('Unix milliseconds of the report'),
});

/**
 * Unwrap the live cells a `.volatile()` field resolves to.
 *
 * A volatile field's value is a cell exposing `get()`, so every read of this
 * plugin's own config has to read the cells out: `resolveConfig` is written for
 * plain documents, and a cell reaching it would merge as an object.
 */
export function plainConfig(value) {
	if (isVolatile(value)) return plainConfig(value.get());
	if (Array.isArray(value)) return value.map(plainConfig);
	if (value !== null && typeof value === 'object') {
		return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, plainConfig(child)]));
	}
	return value;
}

/**
 * The policy document inside a companion config, with the engine's `runtime`
 * report left out: it is not part of the document, and `resolveConfig` rejects
 * unknown top-level fields — by design.
 *
 * @param config - the companion row's config, cells or plain.
 * @returns the plain document, without `runtime`.
 */
export function policyDocumentOf(config) {
	const plain = plainConfig(config ?? {});
	if (plain === null || typeof plain !== 'object' || Array.isArray(plain)) return plain;
	const { runtime, ...document } = plain;
	return document;
}
