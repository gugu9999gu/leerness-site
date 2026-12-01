'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { parseChangelog } = require('./parse-changelog.cjs');
const { sourceEvidence } = require('./patchnote-source.cjs');
const snapshot = require('../data/releases.json').releases;

const version = '1.9.260';
const previous = 'handoff/agent-mode 에 shell-failures 요약 자동 노출 · MCP leerness_shell_guard 도구 · selftest 케이스 추가';
const corrected = snapshot.find(r => r.version === version).highlights[0];
const md = (v, body) => '## ' + v + ' — 2026-05-31 — Shell guard\n\n' + body + '\n';
const inspect = (body, field = { id: 'highlight-1', text: corrected }) =>
  sourceEvidence(md(version, body), version, [field]);

test('parsing the original field reproduces the corrected site snapshot', () => {
  const [r] = parseChangelog(md(version, '### 다음 라운드 참조\n- ' + previous + '\n- 비교 문구'));
  assert.match(corrected, /leerness shell-guard/);
  assert.deepEqual(r.highlights, [corrected, '비교 문구']);
});

test('a new upstream edit, a reordered highlight or another release keeps its generated text', () => {
  assert.deepEqual(parseChangelog(md(version, '- 새 공개 문구'))[0].highlights, ['새 공개 문구']);
  assert.deepEqual(parseChangelog(md(version, '- 첫 변경\n- ' + previous))[0].highlights, ['첫 변경', previous]);
  assert.deepEqual(parseChangelog(md('1.9.261', '- ' + previous))[0].highlights, [previous]);
});

test('editorial citations do not validate arbitrary copy, another field or a missing source', () => {
  const body = '### 구현\n- 정적 셸 호환성 린터';
  for (const evidence of [inspect(body, { id: 'highlight-1', text: corrected + ' 다르게 편집됨' }),
    inspect(body, { id: 'highlight-2', text: corrected }), inspect('### 구현\n- 다른 도구')]) {
    assert.deepEqual(evidence.findings.map(f => f.reason), ['source_missing']);
    assert.deepEqual(evidence.fields[0].sources, []);
  }
});

test('classification follows actual source headings, including later edits to the original copy', () => {
  const planned = '### 다음 라운드\n- 정적 셸 호환성 린터';
  assert.deepEqual(inspect(planned).findings.map(f => f.reason), ['deferred_source']);
  const mixed = inspect(planned + '\n### 구현\n- 정적 셸 호환성 린터');
  assert.deepEqual(mixed.findings.map(f => f.reason), ['source_ambiguous']);
  const direct = inspect('### 구현\n- 정적 셸 호환성 린터\n### 다음 라운드\n- ' + corrected);
  assert.deepEqual(direct.findings.map(f => f.reason), ['deferred_source']);
  assert.equal(direct.fields[0].sources[0].heading, '다음 라운드');
});

test('prefixed versions use evidence from the same resolved release', () => {
  const markdown = md(version, '### 구현\n- 정적 셸 호환성 린터');
  const fields = [{ id: 'highlight-1', text: corrected }];
  const unprefixed = sourceEvidence(markdown, version, fields);
  assert.deepEqual(unprefixed.findings, []);
  assert.deepEqual(sourceEvidence(markdown, 'v' + version, fields), unprefixed);
});

test('a two-platform statement still needs original evidence for each platform', () => {
  const v = '1.9.254';
  const text = snapshot.find(r => r.version === v).highlights[1];
  assert.match(text, /Windows.*Unix/);
  const partial = md(v, '### 구현\n- Windows: User scope (관리자 권한 불요)');
  const inspectPlatforms = markdown => sourceEvidence(markdown, v, [{ id: 'highlight-2', text }]);
  assert.deepEqual(inspectPlatforms(partial).findings.map(f => f.reason), ['source_missing']);
  const full = inspectPlatforms(partial + '- Unix: 셸 설정 파일에 export PATH 블록 append\n');
  assert.deepEqual(full.findings, []);
  assert.deepEqual(full.fields[0].sources.map(s => s.line), [4, 5]);
});
