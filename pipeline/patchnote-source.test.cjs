'use strict';

const assert = require('node:assert/strict');
const test = require('node:test');
const { sourceEvidence } = require('./patchnote-source.cjs');

// Verbatim excerpts of PUBLIC public/main:CHANGELOG.md, b5a3c4631353ba0ab7171cfce5b0c60353223ea3.
// Read from the public remote ref, never from the private working-tree changelog.
const publicExample = [
  '## 1.9.261 — 2026-05-31 — UR-0020 2단계: MCP leerness_shell_guard (72 도구) + selftest 케이스',
  '',
  '**🐚🔌 1.9.260 shell-guard 를 외부 AI(MCP) + 무결성 검증(selftest)에 통합.**',
  '',
  '### 구현',
  '1. **MCP 72번째 도구 `leerness_shell_guard`** (71 → 72):',
  '   - 외부 AI(Claude Code 등)가 명령 실행 **전에** `tools/call` 로 셸 호환성 점검',
  '',
  '## 1.9.260 — 2026-05-31 — 🎉 1.9.260 / UR-0020 shell-guard (터미널 셸 호환성 린터 + 실패 메모리)',
  '',
  '**🐚 사용자 명시 (UR-0020): 터미널 명령 실패를 파악·기록하고 다음 실행 시 셸 호환성(PowerShell 5.1 && 미지원 등)을 참조.**',
  '',
  '### 구현 (`leerness shell-guard "<command>"`)',
  '1. **정적 셸 호환성 린터** `_shellGuardAnalyze(cmd, ctx)` (순수 함수, 6 규칙):',
  '',
  '### 다음 라운드 참조 (UR-0020 후속 후보)',
  '- handoff/agent-mode 에 shell-failures 요약 자동 노출 · MCP leerness_shell_guard 도구 · selftest 케이스 추가',
  '',
  '### stress-v205 — **27/27 PASS · 100%**',
  '- 1.9.260 (16): 6 규칙 분석 + record/advise 회수 + 200 cap + CLI/json/help',
].join('\n');

const highlight = 'handoff/agent-mode 에 shell-failures 요약 자동 노출 · MCP leerness_shell_guard 도구 · selftest 케이스 추가';
const field = text => [{ id: 'highlight-1', text }];
const reasons = result => result.findings.map(item => item.reason);

test('public example: origin and a partial later implementation, without promoting the whole bullet', () => {
  const result = sourceEvidence(publicExample, '1.9.260', [
    { id: 'title', text: '🎉 1.9.260 / UR-0020 shell-guard (터미널 셸 호환성 린터 + 실패 메모리)' },
    { id: 'summary', text: '사용자 명시 (UR-0020): 터미널 명령 실패를 파악·기록하고 다음 실행 시 셸 호환성(PowerShell 5.1 && 미지원 등)을 참조.' },
    { id: 'section', text: '핵심 변경' },
    ...field(highlight),
  ]);
  assert.match(result.releaseHeading, /^1\.9\.260 —/);
  assert.equal(result.fields[0].sources[0].line, 9);
  assert.equal(result.fields[1].sources[0].line, 11);
  assert.deepEqual(result.fields[2], { id: 'section', sources: [], later: [] });
  const item = result.fields[3];
  assert.deepEqual(item.sources, [{ heading: '다음 라운드 참조 (UR-0020 후속 후보)', line: 17, text: '- ' + highlight }]);
  assert.deepEqual(item.later, [{ version: '1.9.261', heading: '구현', line: 6, text: '1. **MCP 72번째 도구 `leerness_shell_guard`** (71 → 72):' }]);
  assert.deepEqual(result.findings, [{ id: 'highlight-1', reason: 'deferred_source' }]);
  assert(!JSON.stringify(result).includes('implemented:'));
  assert(!Object.hasOwn(result, 'path'));
});

test('LF, CRLF, CR and BOM preserve original one-based line references', () => {
  const expected = sourceEvidence(publicExample, '1.9.260', field(highlight));
  for (const separator of ['\r\n', '\r']) {
    assert.deepEqual(sourceEvidence('\uFEFF' + publicExample.replace(/\n/g, separator), 'v1.9.260', field(highlight)), expected);
  }
});

test('same words in another release or another origin do not taint an implemented current bullet', () => {
  const markdown = '## 1.0.2\n### Planned\n- unrelated foo_api work\n## 1.0.1\n### Added\n- Ship foo_api now\n### Next round\n- unrelated foo_api work\n';
  const result = sourceEvidence(markdown, '1.0.1', field('Ship foo_api now'));
  assert.deepEqual(result.findings, []);
  assert.deepEqual(result.fields[0].sources, [{ heading: 'Added', line: 6, text: '- Ship foo_api now' }]);
  assert.deepEqual(result.fields[0].later, []);
});

test('an identically repeated bullet is ambiguous even when one occurrence is implemented', () => {
  const result = sourceEvidence('## 1.0.0\n### Added\n- Ship foo_api\n### Next round\n- Ship foo_api', '1.0.0', field('Ship foo_api'));
  assert.equal(result.fields[0].sources.length, 2);
  assert.deepEqual(result.fields[0].sources.map(item => item.heading), ['Added', 'Next round']);
  assert.deepEqual(reasons(result), ['source_ambiguous']);
  assert.deepEqual(result.fields[0].later, []);
});

test('same-release implementation is not misreported as a later release', () => {
  const result = sourceEvidence('## 1.0.0\n### Next round\n- Consider foo_api\n### Added\n- Ship foo_api', '1.0.0', field('Consider foo_api'));
  assert.deepEqual(result.fields[0].later, []);
  assert.deepEqual(reasons(result), ['deferred_source']);
});

test('later versions use numeric order, independently of document order', () => {
  const markdown = '## 1.9.9\n### Added\n- Ship foo_api\n## 1.10.1\n### Added\n- Ship foo_api\n## 1.9.10\n### Added\n- Ship foo_api\n## 1.9.8\n### Next round\n- Consider foo_api';
  assert.deepEqual(sourceEvidence(markdown, '1.9.8', field('Consider foo_api')).fields[0].later.map(item => item.version), ['1.9.9', '1.9.10', '1.10.1']);
  const current = sourceEvidence(markdown + '\n## 1.9.11\n### Next round\n- Consider foo_api', '1.9.11', field('Consider foo_api'));
  assert.deepEqual(current.fields[0].later.map(item => item.version), ['1.10.1']);
});

test('a later planned heading, nested planned context, and planned implementation text are not proof', () => {
  const markdown = '## 1.0.4\n### Added\n- foo_api 구현 예정\n## 1.0.3\n### Next round\n#### Implementation\n- foo_api\n## 1.0.2\n### Planned\n- Added foo_api\n## 1.0.1\n### Next round\n- Consider foo_api';
  assert.deepEqual(sourceEvidence(markdown, '1.0.1', field('Consider foo_api')).fields[0].later, []);
});

test('an unimplemented or future-tense line under Added is excluded', () => {
  const markdown = '## 1.0.3\n### Added\n- foo_api is not yet implemented\n- Will add foo_api\n## 1.0.1\n### Next round\n- Consider foo_api';
  assert.deepEqual(sourceEvidence(markdown, '1.0.1', field('Consider foo_api')).fields[0].later, []);
});

test('implementation plans and Korean planned headings are still deferred', () => {
  for (const heading of ['Implementation plan', '구현 계획', '계획', '예정 (다음 배포)']) {
    const markdown = `## 1.0.2\n### ${heading}\n- Added foo_api\n## 1.0.1\n### Next round\n- Consider foo_api`;
    assert.deepEqual(sourceEvidence(markdown, '1.0.1', field('Consider foo_api')).fields[0].later, []);
    assert.deepEqual(reasons(sourceEvidence(markdown, '1.0.2', field('Added foo_api'))), ['deferred_source']);
  }
});

test('underscore-prefixed symbols retain their identity', () => {
  const markdown = '## 1.0.2\n### Added\n- Ship `_foo__api`\n## 1.0.1\n### Next round\n- Consider `_foo__api`';
  const result = sourceEvidence(markdown, '1.0.1', field('Consider _foo__api'));
  assert.equal(result.fields[0].later.length, 1);
  assert.match(result.fields[0].later[0].text, /_foo__api/);
});

test('unrelated symbol prefixes and generic same words are not later evidence', () => {
  const markdown = '## 1.0.2\n### Added\n- Ship foo_api_extra and MCP tools\n- Ship prefix_foo_api\n- Ship foo_api-v2\n## 1.0.1\n### Next round\n- MCP foo_api tool';
  assert.deepEqual(sourceEvidence(markdown, '1.0.1', field('MCP foo_api tool')).fields[0].later, []);
});

test('a mention in tests or prose without implementation context is not later implementation evidence', () => {
  const markdown = '## 1.0.2\n### Tests\n- foo_api regression 7/7\n### Discussion\nThe foo_api alternative was discussed.\n## 1.0.1\n### Next round\n- Consider foo_api';
  assert.deepEqual(sourceEvidence(markdown, '1.0.1', field('Consider foo_api')).fields[0].later, []);
});

test('a modern Added/feat bullet without a subsection can supply later evidence', () => {
  const markdown = '## 1.0.3\n- feat(mcp): implement foo_api\n## 1.0.2\n- Add foo_api support\n## 1.0.1\n### Next round\n- Consider foo_api';
  assert.deepEqual(sourceEvidence(markdown, '1.0.1', field('Consider foo_api')).fields[0].later.map(item => item.version), ['1.0.2', '1.0.3']);
});

test('fenced fake headings, releases and bullets never become source evidence', () => {
  const markdown = '```md\n## 1.0.1\n### Added\n- Ship foo_api\n```\n## 1.0.1\n### Next round\n- Consider foo_api\n~~~md\n## 1.0.2\n### Added\n- Ship foo_api\n~~~\n## 1.0.3\n### Added\n```js\nconst foo_api = true;\n```';
  const result = sourceEvidence(markdown, '1.0.1', field('Consider foo_api'));
  assert.deepEqual(reasons(result), ['deferred_source']);
  assert.equal(result.fields[0].sources[0].line, 8);
  assert.deepEqual(result.fields[0].later, []);
  assert.deepEqual(reasons(sourceEvidence(markdown, '1.0.2', [])), ['requested_release_missing']);
});

test('a longer fence only closes with at least that many matching markers', () => {
  const markdown = '````md\n```\n## 1.0.1\n````\n## 1.0.1\n- Actual visible bullet';
  const result = sourceEvidence(markdown, '1.0.1', field('Actual visible bullet'));
  assert.deepEqual(result.findings, []);
  assert.equal(result.fields[0].sources[0].line, 6);
});

test('missing and duplicate requested releases fail deterministically', () => {
  const fields = field('anything');
  assert.deepEqual(sourceEvidence('## 1.0.0\n- anything', '1.0.1', fields), {
    releaseHeading: '', fields: [{ id: 'highlight-1', sources: [], later: [] }], findings: [{ id: 'release', reason: 'requested_release_missing' }],
  });
  const duplicate = sourceEvidence('## 1.0.1\n- anything\n## 1.0.1\n- anything', '1.0.1', fields);
  assert.deepEqual(reasons(duplicate), ['requested_release_ambiguous']);
  assert.equal(duplicate.releaseHeading, '');
  assert.deepEqual(duplicate.fields[0].sources, []);
});

test('ambiguous later releases are excluded and flagged instead of selected arbitrarily', () => {
  const markdown = '## 1.0.2\n### Added\n- Ship foo_api\n## 1.0.2\n### Added\n- Ship foo_api\n## 1.0.1\n### Next round\n- Consider foo_api';
  const result = sourceEvidence(markdown, '1.0.1', field('Consider foo_api'));
  assert.deepEqual(result.fields[0].later, []);
  assert.deepEqual(reasons(result), ['deferred_source', 'later_release_ambiguous']);
});

test('TODO and FIXME feature content remains neutral', () => {
  const markdown = '## 1.0.1\n### Added\n- Add TODO/FIXME detection and explain TODO matching\n### TODO/FIXME diagnostics\n- Report TODO markers faithfully';
  for (const text of ['Add TODO/FIXME detection and explain TODO matching', 'Report TODO markers faithfully']) {
    assert.deepEqual(sourceEvidence(markdown, '1.0.1', field(text)).findings, []);
  }
});

test('shipped and verified capabilities can legitimately discuss planned, future and unimplemented work', () => {
  for (const heading of ['구현', '검증', 'Added', 'Tests']) {
    for (const text of ['Add planned task listing', 'List future TODO/FIXME work', '미구현 작업 목록 조회 기능 추가', '계획 중 작업을 읽기 전용으로 조회']) {
      const result = sourceEvidence(`## 1.0.1\n### ${heading}\n- ${text}`, '1.0.1', field(text));
      assert.deepEqual(result.findings, [], `${heading}: ${text}`);
    }
  }
});

test('title is scoped to the release heading; section and empty display strings are neutral', () => {
  const result = sourceEvidence('## 1.0.1 — A title\n### Next round\n- A title', '1.0.1', [
    { id: 'title', text: 'A title' }, { id: 'section', text: '핵심 변경' }, { id: 'summary', text: '' },
  ]);
  assert.deepEqual(result.findings, []);
  assert.equal(result.fields[0].sources.length, 1);
  assert.equal(result.fields[0].sources[0].line, 1);
});

test('missing displayed text is flagged and not borrowed from other releases', () => {
  const result = sourceEvidence('## 1.0.2\n- Ship foo_api\n## 1.0.1\n- Something else', '1.0.1', field('Ship foo_api'));
  assert.deepEqual(reasons(result), ['source_missing']);
  assert.deepEqual(result.fields[0].sources, []);
});

test('multiline summary and nested bullet preserve focused origins', () => {
  const markdown = '## 1.0.1\n**A long\nsummary.**\n### Added\n1. Parent\n   - **Child `foo_api`** now';
  const result = sourceEvidence(markdown, '1.0.1', [{ id: 'summary', text: 'A long\nsummary.' }, ...field('**Child foo_api** now')]);
  assert.deepEqual(result.findings, []);
  assert.equal(result.fields[0].sources[0].line, 2);
  assert.equal(result.fields[1].sources[0].line, 6);
  assert.equal(result.fields[1].sources[0].heading, 'Added');
});

test('excerpts and matching counts are bounded and repeated calls are byte deterministic', () => {
  const markdown = '## 1.0.2\n### Added\n' + Array(8).fill('- ' + 'context '.repeat(90) + 'foo_api implemented ' + 'tail '.repeat(90)).join('\n') +
    '\n## 1.0.1\n### Next round\n' + Array(8).fill('- Consider foo_api').join('\n');
  const result = sourceEvidence(markdown, '1.0.1', field('Consider foo_api'));
  assert.equal(result.fields[0].sources.length, 4);
  assert.equal(result.fields[0].later.length, 4);
  assert(result.fields[0].later.every(item => item.text.length <= 480 && item.text.includes('foo_api')));
  assert.equal(JSON.stringify(sourceEvidence(markdown, '1.0.1', field('Consider foo_api'))), JSON.stringify(result));
});
