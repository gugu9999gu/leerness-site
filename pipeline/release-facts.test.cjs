'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { checkReleaseFacts } = require('./release-facts.cjs');
const { parseChangelog } = require('./parse-changelog.cjs');
const { supportingQuotes } = require('./patchnote-corrections.cjs');

const releases = parseChangelog([
  '## 2.1.1 - 2026-12-08', '- First published change',
  '## 1.36.306 (development candidate)', '- Unreleased item',
  '## 1.36.305 - 2026-10-16', '- Previous change',
].join('\n'));
const history = { releases, count: 2 };
const facts = { version: '2.1.1', mcpTools: 3, mcpCoreTools: 1, runtimeDeps: 0 };

test('a development entry neither appears as published nor adds bullets to its neighbour', () => {
  assert.deepEqual(releases.map(r => r.version), ['2.1.1', '1.36.305']);
  assert.deepEqual(releases[0].highlights, ['First published change']);
  assert.deepEqual(releases.map(r => r.sourceLine), [1, 5]);
  assert.equal(parseChangelog('\uFEFF# History\r\n\r\n## 1.2.3 - 2026-12-01\r\n- A note')[0].sourceLine, 3);
});
test('the same public version works even when the optional selftest has no measurement', () => {
  assert.doesNotThrow(() => checkReleaseFacts(history, facts));
});
test('parenthesized date preserves the unpublished status in the visible title', () => {
  const [row] = parseChangelog('## 1.36.192 — Unreleased (2026-09-12)\n- Older note');
  assert.equal(row.title, 'Unreleased (2026-09-12)');
  assert.equal(row.date, '2026-09-12');
});
test('stale measurements, missing metrics and inconsistent counts stop the build', () => {
  for (const change of [{ version: '1.36.188' }, { version: '' }, { runtimeDeps: undefined },
    { mcpTools: 0 }, { mcpCoreTools: 4 }, { mcpCoreTools: '1' }]) {
    assert.throws(() => checkReleaseFacts(history, { ...facts, ...change }));
  }
  assert.throws(() => checkReleaseFacts({ releases, count: 3 }, facts));
  assert.throws(() => checkReleaseFacts({ releases: [], count: 0 }, facts));
});
test('the archival scanner example keeps its source reference and later edits remain visible', () => {
  const data = require('../data/releases.json');
  const old = data.releases.find(r => r.version === '1.34.2');
  assert.deepEqual(supportingQuotes(old.version, 'highlight-2', old.highlights[1]), ['FN-guard 재현']);
  assert.ok(!old.highlights[1].includes('AKIA'));
  assert.equal(parseChangelog('## 1.34.2\n- a\n- edited')[0].highlights[1], 'edited');
});
