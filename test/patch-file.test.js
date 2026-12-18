/**
 * Tests for the profile-patch reader.
 *
 * The reader exists because a dsh that ships the profile importer renames
 * `settings.yaml` away at boot: the only file a person actually edits is
 * `cordis.patch.yml`, and nothing in dsh watches it. Without this reader an
 * edit to the threshold or the fallback chain reaches a running engine only
 * after a restart, which is exactly the bug it was written to end.
 *
 * The failure modes pinned here are the ones observed on the real file:
 * a commented-out mention of the entry id being mistaken for the entry, a
 * second entry with the same id being ignored, and a scalar sequence
 * (`- provider/model`) parsing as a list of empty objects.
 */

import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, sep } from 'node:path';

import { patchFilePaths, readPatchEntryConfig } from '../lib/settings-file.js';
import { resolveConfig } from '../lib/policy.js';

/** A patch document shaped like the real one: prose, two entries, a chain. */
const PATCH = [
	'# Your patch layer for this dsh profile.',
	'#   `compaction-control-host` —— the preset realm cannot see agent/pre-step.',
	'- id: other-plugin',
	'  config:',
	'    providers:',
	'      gateway-a:',
	'        api: provider-e-completions',
	'- id: compaction-control-host',
	'  name: @magic6/dsh-compaction-policy-engine/engine',
	'  config:',
	'    default:',
	'      # Example policy tuned for a small-window route.',
	'      threshold: 0.32',
	'      retain: 0.08',
	'      summarizationModel: gateway-a/model-c',
	'      summarizationFallback:',
	'        - gateway-a/model-b',
	'        - gateway-b/model-e',
	'        - gateway-a/model-f',
	'- id: compaction-control-host',
	'  name: @magic6/dsh-compaction-policy-engine',
	'  config:',
	'    auto: false',
	'',
].join('\n');

test('a commented-out mention of the id is not an entry', () => {
	// The real file names `compaction-control-host` several times in prose. What
	// keeps those out is that `stripComment` strips from `#` onward, so a
	// commented line can never equal the header — not a separate guard, which
	// would be an unreachable branch.
	const withProseOnly = PATCH.replace(/- id: compaction-control-host\n/g, '# - id: compaction-control-host\n');
	assert.equal(readPatchEntryConfig(withProseOnly), undefined);

	// The sharper shape: a comment whose text, minus the `#`, is the header.
	const commentedHeader = [
		'# - id: compaction-control-host',
		'  config:',
		'    default:',
		'      threshold: 0.99',
		'',
	].join('\n');
	assert.equal(readPatchEntryConfig(commentedHeader), undefined, 'a commented header must not yield a config');
});

test('provider keys merge case-insensitively across patch entries', () => {
 const patch = [
  '- id: compaction-control-host', '  config:', '    providers:', '      Gateway:', '        retain: 0.1',
  '- id: compaction-control-settings', '  config:', '    providers:', '      gateway:', '        threshold: 0.5',
 ].join('\n');
 assert.deepEqual(readPatchEntryConfig(patch).providers, { Gateway: { retain: 0.1, threshold: 0.5 } });
});

test('mount preset is removed before policy resolution and does not leak across entries', () => {
	const patch = [
		'- id: compaction-control-host', '  config:', '    preset: host', '    default:', '      retain: 0.1',
		'- id: compaction-control-settings', '  config:', '    preset: settings', '    default:', '      threshold: 0.5',
	].join('\n');
	const document = readPatchEntryConfig(patch);
	assert.deepEqual(document, { default: { retain: 0.1, threshold: 0.5 } });
	assert.doesNotThrow(() => resolveConfig(document));
});

test('duplicate case-insensitive providers within any one entry are rejected', () => {
	const host = '- id: compaction-control-host\n  config:\n    providers:\n      Gateway:\n        retain: 0.1\n';
	const duplicate = '- id: compaction-control-settings\n  config:\n    providers:\n      Gateway:\n        threshold: 0.5\n      gateway:\n        retain: 0.2\n';
	for (const text of [duplicate, host + duplicate, duplicate + host]) {
		assert.throws(() => readPatchEntryConfig(text), /duplicate provider policy for gateway/);
	}
});

test('the chain is read as strings, not as a list of empty mappings', () => {
	// A `- provider/model` item is a scalar; treating every sequence item as a
	// mapping produced `[{}, {}, {}]`, which resolved to a chain of `undefined`.
	const config = readPatchEntryConfig(PATCH);
	assert.deepEqual(config.default.summarizationFallback, [
		'gateway-a/model-b',
		'gateway-b/model-e',
		'gateway-a/model-f',
	]);
});

test('every entry carrying the id is merged, later entries winning', () => {
	// One id legitimately appears twice: the host-plane mount and a preset-plane
	// mount, each restating only what differs. Returning the first match dropped
	// the chain whenever the first mount happened to omit it.
	const config = readPatchEntryConfig(PATCH);
	assert.equal(config.default.threshold, 0.32, 'the first entry states this');
	assert.equal(config.auto, false, 'the second entry states this');
	assert.equal(config.default.summarizationModel, 'gateway-a/model-c');
});

test('a later entry merges into the earlier default rather than replacing it', () => {
	// `{ default: { auto: false } }` must not erase `{ default: { threshold } }`.
	const config = readPatchEntryConfig(PATCH);
	assert.equal(typeof config.default, 'object');
	assert.equal(config.default.retain, 0.08);
});

test('an unrelated entry does not contribute config', () => {
	const config = readPatchEntryConfig(PATCH);
	assert.equal(config.providers, undefined, 'other-plugin providers must not leak in');
});

test('a missing entry yields undefined rather than a partial document', () => {
	assert.equal(readPatchEntryConfig('- id: something-else\n  config:\n    a: 1\n'), undefined);
});

test('patch paths never escape the redirected DSH_HOME', () => {
	// A test that redirects DSH_HOME must not have the real profile read into it;
	// a hardcoded absolute path outranked the redirect and replaced every fixture.
	//
	// The expected prefix is built with `join`, not written as a POSIX string:
	// `patchFilePaths` uses `path.join`, which on Windows answers
	// `\tmp\cc-home-probe\...`. Asserting a literal `/tmp/.../` there failed on
	// every Windows run while the product code was correct — the assertion, not
	// the behaviour, was platform-specific.
	const home = join(tmpdir(), 'cc-home-probe');
	const paths = patchFilePaths({ DSH_HOME: home, HOME: home });
	assert.ok(paths.length > 0);
	const prefix = join(home, 'profiles') + sep;
	for (const path of paths) {
		assert.ok(path.startsWith(prefix), `${path} escaped the redirect`);
	}
});

test('a named profile is tried before the default one', () => {
	const home = join(tmpdir(), 'cc-home-probe');
	const paths = patchFilePaths({ DSH_HOME: home, DSH_PROFILE: 'dev' });
	assert.equal(paths[0], join(home, 'profiles', 'dev', 'cordis.patch.yml'));
	assert.ok(paths.includes(join(home, 'profiles', 'web', 'cordis.patch.yml')));
});

test('the running profile outranks an inherited DSH_PROFILE', () => {
	// Measured 2026-11-25: `DSH_PROFILE` is injected by the *host* into every
	// shell tool execution, so a `dsh --profile headless …` launched from inside
	// an agent inherits the parent's profile name. Trusting it made this plugin
	// watch `profiles/web/cordis.patch.yml` while running under `--profile
	// headless` — a patch layer that was present and correct read as absent,
	// silently, once a second. `ctx.profileContext.name` is the host's own
	// answer and must win.
	const paths = patchFilePaths({ DSH_HOME: '/home/x', DSH_PROFILE: 'web' }, 'headless');

	// Expected values go through `resolve()` as the product does: on Windows
	// `resolve('/home/x')` is `C:\home\x`, and a `join`-built expectation would
	// pin the POSIX spelling and fail every Windows run against correct code.
	assert.deepEqual(paths, [
		resolve('/home/x', 'profiles', 'headless', 'cordis.patch.yml'),
		resolve('/home/x', 'profiles', 'web', 'cordis.patch.yml'),
	], 'the running profile is searched first, the inherited one only as a fallback');
});

test('without a running profile name the env hint is still honored', () => {
	const paths = patchFilePaths({ DSH_HOME: '/home/x', DSH_PROFILE: 'dev' });

	assert.deepEqual(paths, [
		resolve('/home/x', 'profiles', 'dev', 'cordis.patch.yml'),
		resolve('/home/x', 'profiles', 'web', 'cordis.patch.yml'),
	]);
});

test('the settings-plane entry wins even when the host entry appears first', () => {
	const text = [
		'- id: compaction-control-host',
		'  config:',
		'    default:',
		'      threshold: 0.32',
		'- id: compaction-control-settings',
		'  config:',
		'    default:',
		'      threshold: 0.8',
		'',
	].join('\n');
	const config = readPatchEntryConfig(text);
	assert.equal(config.default.threshold, 0.8);
});

test('the host entry is used when the settings entry is absent', () => {
	const text = [
		'- id: compaction-control-host',
		'  config:',
		'    default:',
		'      threshold: 0.32',
		'',
	].join('\n');
	const config = readPatchEntryConfig(text);
	assert.equal(config.default.threshold, 0.32);
});

test('settings and host entries merge nested provider policies with settings precedence', () => {
	const text = [
		'- id: compaction-control-settings',
		'  config:',
		'    providers:',
		'      gateway:',
		'        threshold: 0.7',
		'        summarizationFallback: []',
		'- id: compaction-control-host',
		'  config:',
		'    auto: false',
		'    providers:',
		'      gateway:',
		'        threshold: 0.3',
		'        retain: 0.1',
		'        summarizationFallback:',
		'          - x/y',
		'      other:',
		'        threshold: 0.5',
	].join('\n');
	assert.deepEqual(readPatchEntryConfig(text), {
		auto: false,
		providers: { gateway: { threshold: 0.7, retain: 0.1, summarizationFallback: [] }, other: { threshold: 0.5 } },
	});
	assert.equal(readPatchEntryConfig(text, 'compaction-control-host').providers.gateway.threshold, 0.3);
});

test('neither candidate entry yields undefined', () => {
	const text = '- id: compaction-control\n  config:\n    default:\n      threshold: 0.8\n';
	assert.equal(readPatchEntryConfig(text), undefined);
});
