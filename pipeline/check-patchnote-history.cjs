'use strict';

// Exercises the same built detail pages and the public release history used by the preflight.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { makePacket } = require('./review-patchnote.cjs');
const { sourceEvidence } = require('./patchnote-source.cjs');
const options = { changelog: process.argv[2], dist: process.argv[3] || 'dist' };
const packet = version => makePacket({ ...options, version });
const markdown = fs.readFileSync(options.changelog, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
const lines = markdown.split('\n');

function checkOrigins(source, version, id, proofs) {
  assert.ok(source.releaseHeading.startsWith(version + ' —'), `selected v${version}`);
  const start = lines.indexOf('## ' + source.releaseHeading);
  assert.ok(start >= 0, `original release heading for v${version}`);
  const next = lines.findIndex((line, index) => index > start && /^## /.test(line));
  const sources = source.fields.find(f => f.id === id)?.sources;
  assert.ok(sources?.length, `original evidence for v${version} ${id}`);
  for (const item of sources) {
    assert.ok(Number.isInteger(item.line) && item.line > start + 1 && (next < 0 || item.line <= next), 'evidence stays in the selected release');
    assert.ok(lines.slice(item.line - 1).join('\n').trimStart().startsWith(item.text), 'evidence matches the original source at its line');
  }
  for (const [heading, text] of proofs) {
    assert.ok(sources.some(s => heading.test(s.heading) && text.test(s.text)), `meaningful original evidence for v${version} ${id}: ${text}`);
  }
}

// Expectations are independent of the site's editorial records.
const corrected = [
  ['1.9.260', 'highlight-1', [/leerness shell-guard/, /호환/], [
    [/구현.*shell-guard/, /정적 셸 호환성 린터.*_shellGuardAnalyze/],
  ]],
  ['1.9.254', 'summary', [/npm/, /PATH/, /leerness/, /등록.*안내/], [
    [/구현.*path-setup/, /install.*자동 안내.*PATH 미등록/],
  ]],
  ['1.9.254', 'highlight-1', [/leerness path-setup/, /기본/, /진단|dry-run/, /--apply/, /등록/], [
    [/구현.*path-setup/, /dry-run.*기본.*--apply.*실제 등록/],
  ]],
  ['1.9.254', 'highlight-2', [/Windows/, /사용자|User/, /PATH/, /Unix/, /rc|셸/, /추가|append/], [
    [/구현.*path-setup/, /Windows.*SetEnvironmentVariable.*PATH.*User/],
    [/구현.*path-setup/, /Unix.*shell rc.*export PATH.*append/],
  ]],
  ['1.35.13', 'summary', [/npm run test:core/, /selftest|자체 검사/, /10/, /핵심|행위|core/], [
    [/3-tier 확립/, /test:core.*selftest.*scripts\/e2e-core\.js.*10 케이스/],
  ]],
];
for (const [version, id, expected, proofs] of corrected) {
  const candidate = packet(version);
  const field = candidate.fields.find(f => f.id === id);
  assert.ok(field, `rendered v${version} ${id}`);
  for (const pattern of expected) assert.match(field.text, pattern, `corrected v${version} ${id}`);
  assert.ok(!candidate.source.findings.some(f => f.id === id), `supported current v${version} ${id}`);
  checkOrigins(candidate.source, version, id, proofs);
}

// The original incorrect highlights must still be detected when reviewed as test material.
const original = sourceEvidence(markdown, '1.9.260', [{ id: 'highlight-1',
  text: 'handoff/agent-mode 에 shell-failures 요약 자동 노출 · MCP leerness_shell_guard 도구 · selftest 케이스 추가' }]);
checkOrigins(original, '1.9.260', 'highlight-1', [[/후속 후보/, /leerness_shell_guard/]]);
assert.deepEqual(original.findings, [{ id: 'highlight-1', reason: 'deferred_source' }]);
assert.ok(original.fields[0].later.some(s => s.version === '1.9.261' && /구현/.test(s.heading) && /leerness_shell_guard/.test(s.text)));
const deferred = sourceEvidence(markdown, '1.9.254', [
  { id: 'highlight-1', text: '실제 --apply 등록 동작 깊은 테스트/디버그 (Windows User PATH 반영 확인, Unix rc source 후 동작)' },
  { id: 'highlight-2', text: '신규 셸 세션에서 PATH 반영 검증' },
]);
checkOrigins(deferred, '1.9.254', 'highlight-1', [[/다음 라운드 참고/, /실제 `--apply` 등록 동작 깊은 테스트/]]);
checkOrigins(deferred, '1.9.254', 'highlight-2', [[/다음 라운드 참고/, /신규 셸 세션에서 PATH 반영 검증/]]);
assert.deepEqual(deferred.findings, ['highlight-1', 'highlight-2'].map(id => ({ id, reason: 'deferred_source' })));

const implementation = packet('1.9.261');
assert.ok(implementation.source.releaseHeading.includes('leerness_shell_guard'));
assert.ok(!implementation.source.findings.some(f => f.reason === 'deferred_source'));
const normal = packet('1.9.239');
const counted = normal.fields.find(f => f.text.includes('TODO/FIXME'));
assert.ok(counted, 'expected the published count of TODO/FIXME');
assert.ok(!normal.source.findings.some(f => f.id === counted.id));
console.log('Public release history verified: 5 corrected fields, 3 original deferred controls, v1.9.261 implementation, v1.9.239 TODO/FIXME.');
