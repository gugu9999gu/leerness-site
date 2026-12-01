'use strict';

// Independent regressions for the opt-in published patchnote preflight.
// All release content is synthetic. No external model, CLI or service is used.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { test } = require('node:test');
const { makePacket, receiptFor, verifySelection, reviewPacket } = require('./review-patchnote.cjs');

const VERSION = '1.2.3';
const CLI = path.join(__dirname, 'review-patchnote.cjs');
const FIELD_IDS = ['title', 'summary', 'section', 'highlight-1'];
const HTML = `<!doctype html><html lang="ko"><head>
<meta charset="utf-8"><title>합성 패치노트</title>
<link rel="canonical" href="https://leerness.com/changelog/${VERSION}/">
</head><body><main><section class="detail" data-patchnote-version="${VERSION}">
<h1 data-patchnote-field="version">v${VERSION}</h1>
<p data-patchnote-field="title">읽기 전용 인계</p>
<p data-patchnote-field="summary">저장된 기록을 바꾸지 않고 다음 작업을 확인합니다.</p>
<h2 data-patchnote-field="section">핵심 변경</h2>
<div class="hl" data-patchnote-field="highlight-1">인계에서 남은 작업의 원문을 확인합니다.</div>
</section></main></body></html>`;
const CHANGELOG = `# Synthetic changelog

## 1.2.4 — 2026-11-30 — 읽기 전용 인계 보완

**원문을 그대로 확인합니다.**
- 인계에서 남은 작업의 원문을 확인합니다.

## ${VERSION} — 2026-11-29 — 읽기 전용 인계

**저장된 기록을 바꾸지 않고 다음 작업을 확인합니다.**
- 인계에서 남은 작업의 원문을 확인합니다.

## 1.2.2 — 2026-11-28 — 이전 합성 릴리스

**이전 동작의 기록입니다.**
- 이전 변경을 확인합니다.
`;

function fixture(t, { html = HTML, changelog = CHANGELOG } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'patchnote-preflight-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const dist = path.join(root, 'dist');
  const page = path.join(dist, 'changelog', VERSION, 'index.html');
  const source = path.join(root, 'CHANGELOG.md');
  fs.mkdirSync(path.dirname(page), { recursive: true });
  fs.writeFileSync(page, html, 'utf8');
  fs.writeFileSync(source, changelog, 'utf8');
  return { root, dist, page, changelog: source, version: VERSION };
}

function scanOk(fields, findings = []) {
  // Shape of `leerness ui scan --stdin --json`, including its CLI envelope.
  return { schema: 'leerness.ui-review-response/v1', operation: 'scan', ok: true,
    advisoryOnly: true, result: { scannedSurfaces: fields.length, findings } };
}

function reviewOk(material, findings = []) {
  return { sessionId: 'synthetic-independent-session', answer: {
    reviewedFields: material.fields.map(field => field.id), findings,
  } };
}

function noReceipt(run) {
  let result;
  try { result = run(); } catch (error) {
    assert.ok(error instanceof Error);
    assert.ok(!error.receipt, 'an error must not carry a receipt');
    return;
  }
  assert.ok(!result?.receipt, 'failed or partial review must not issue a receipt');
}

function cli(args, receipt) {
  const env = { ...process.env, PATH: '', PATCHNOTE_REVIEW: receipt ?? '' };
  return spawnSync(process.execPath, [CLI, ...args], {
    encoding: 'utf8', timeout: 10000, env, windowsHide: true,
  });
}

test('packet contains the actual visible fields and selected release sources', t => {
  const files = fixture(t);
  const packet = makePacket(files);
  assert.equal(packet.version, VERSION);
  assert.deepEqual(packet.fields.map(field => field.id), FIELD_IDS);
  assert.equal(packet.fields[0].text, '읽기 전용 인계');
  assert.ok(packet.source.releaseHeading.includes(VERSION));
  assert.deepEqual(packet.source.fields.map(field => field.id), FIELD_IDS);
  assert.ok(packet.source.fields.some(field => field.sources.some(source =>
    Number.isInteger(source.line) && source.line > 0 && typeof source.text === 'string')));
});

test('receipt is deterministic and valid for unchanged rendered and source material', t => {
  const files = fixture(t);
  const receipt = receiptFor(makePacket(files));
  assert.match(receipt, /^m20-v1:1\.2\.3:[a-f0-9]{64}$/);
  assert.equal(receiptFor(makePacket(files)), receipt);
  assert.deepEqual(verifySelection(receipt, files), { selected: true, version: VERSION });
});

test('same-version visible edit invalidates the previous receipt', t => {
  const files = fixture(t);
  const receipt = receiptFor(makePacket(files));
  fs.writeFileSync(files.page, HTML.replace('읽기 전용 인계</p>', '남은 작업 확인</p>'));
  assert.throws(() => verifySelection(receipt, files));
});

test('same-version original-source edit invalidates the previous receipt', t => {
  const files = fixture(t);
  const receipt = receiptFor(makePacket(files));
  fs.writeFileSync(files.changelog, CHANGELOG.replace(
    '**저장된 기록을 바꾸지 않고 다음 작업을 확인합니다.**',
    '**원문에서 변경한 가용성 조건까지 확인합니다.**'));
  assert.throws(() => verifySelection(receipt, files));
});

test('same-version source edit outside a bounded excerpt invalidates the previous receipt', t => {
  const changelog = `## ${VERSION} — 2026-11-29 — 읽기 전용 인계\n\n`
    + '**저장된 기록을 바꾸지 않고 다음 작업을 확인합니다.**\n'
    + '- 인계에서 남은 작업의 원문을 확인합니다. '
    + '이 문장은 합성 검증용 상세 근거입니다. '.repeat(50)
    + '운영 쓰기는 실행하지 않습니다.\n';
  const files = fixture(t, { changelog });
  const receipt = receiptFor(makePacket(files));
  fs.writeFileSync(files.changelog, changelog.replace(
    '운영 쓰기는 실행하지 않습니다.', '운영 쓰기를 자동 실행하도록 변경했습니다.'));
  assert.throws(() => verifySelection(receipt, files));
});

test('equivalent UTF-8 BOM and CRLF source preserve a receipt made with LF', t => {
  const files = fixture(t);
  const receipt = receiptFor(makePacket(files));
  fs.writeFileSync(files.changelog, '\uFEFF' + CHANGELOG.replace(/\n/g, '\r\n'));
  assert.equal(receiptFor(makePacket(files)), receipt);
  assert.deepEqual(verifySelection(receipt, files), { selected: true, version: VERSION });
});

test('receipt version cannot be relabeled to another real rendered page', t => {
  const files = fixture(t);
  const receipt = receiptFor(makePacket(files));
  const alternate = path.join(files.dist, 'changelog', '1.2.4', 'index.html');
  fs.mkdirSync(path.dirname(alternate), { recursive: true });
  fs.writeFileSync(alternate, HTML.replaceAll(VERSION, '1.2.4'));
  assert.throws(() => verifySelection(receipt.replace(':1.2.3:', ':1.2.4:'), files));
});

for (const value of [undefined, null, '']) {
  test(`no selection (${String(value)}) performs zero material preparations`, () => {
    const forbidden = () => { throw new Error('default path read material'); };
    const options = { get dist() { return forbidden(); }, get changelog() { return forbidden(); } };
    assert.deepEqual(verifySelection(value, options), { selected: false });
  });
}

for (const version of ['', '../1.2.3', 'v1.2.3', '1.2.3/../../private',
  '1.2.3%2fprivate', '1.2.3;echo-untrusted', '1.2.3\n1.2.4']) {
  test(`untrusted version rejected: ${JSON.stringify(version)}`, t => {
    assert.throws(() => makePacket({ ...fixture(t), version }));
  });
}

for (const receipt of ['approved', 'm20-v1:1.2.3:0',
  `m20-v1:../1.2.3:${'0'.repeat(64)}`, `m20-v1:1.2.3:${'z'.repeat(64)}`,
  `m20-v1:1.2.3:${'0'.repeat(64)}:extra`]) {
  test(`malformed selection rejected: ${receipt.slice(0, 40)}`, t => {
    assert.throws(() => verifySelection(receipt, fixture(t)));
  });
}

test('wrong rendered version is rejected even when its file path matches', t => {
  const files = fixture(t, { html: HTML.replace('data-patchnote-version="1.2.3"', 'data-patchnote-version="1.2.4"') });
  assert.throws(() => makePacket(files));
});

test('missing selected release source is rejected', t => {
  const files = fixture(t, { changelog: CHANGELOG.replace('## 1.2.3 ', '## 1.9.9 ') });
  assert.throws(() => makePacket(files));
});

test('scanner and independent review receive all visible fields exactly once', t => {
  const packet = makePacket(fixture(t));
  const calls = [];
  const report = reviewPacket(packet, {
    scan(fields) {
      calls.push('scan');
      assert.deepEqual(fields, packet.fields);
      return scanOk(fields);
    },
    review(material) {
      calls.push('review');
      assert.deepEqual(material.fields, packet.fields);
      assert.equal(material.version, VERSION);
      assert.ok(material.source);
      return reviewOk(material);
    },
  });
  assert.deepEqual(calls, ['scan', 'review']);
  assert.equal(report.receipt, receiptFor(packet));
  assert.ok(report.scanner);
  assert.ok(report.independent);
  assert.ok(report.source);
});

test('independent material excludes scanner conclusions and source-detector findings', t => {
  const packet = makePacket(fixture(t));
  packet.source.findings = [{ id: 'title', reason: 'SOURCE_DETECTOR_SENTINEL' }];
  const report = reviewPacket(packet, {
    scan: fields => scanOk(fields, [{ surfaceIndex: 0, category: 'instruction_to_ui_leakage',
      reason: 'SCANNER_CONCLUSION_SENTINEL', severity: 'advisory' }]),
    review(material) {
      assert.deepEqual(Object.keys(material).sort(), ['fields', 'source', 'version']);
      assert.ok(!JSON.stringify(material).includes('SOURCE_DETECTOR_SENTINEL'));
      assert.ok(!JSON.stringify(material).includes('SCANNER_CONCLUSION_SENTINEL'));
      assert.ok(material.source.fields.some(field => field.sources.length));
      return reviewOk(material);
    },
  });
  assert.ok(report.receipt, 'completed advisory findings may be acknowledged by the human');
});

test('completed independent findings remain separate from an acknowledgment receipt', t => {
  const packet = makePacket(fixture(t));
  const report = reviewPacket(packet, {
    scan: fields => scanOk(fields),
    review: material => reviewOk(material, [{ id: 'title', reason: '사용자에게 범위를 명확히 설명해야 합니다.' }]),
  });
  assert.equal(report.receipt, receiptFor(packet));
  assert.ok(JSON.stringify(report.independent).includes('사용자에게 범위를 명확히 설명해야 합니다.'));
});

test('security findings withhold both external reviewer invocation and receipt', t => {
  const packet = makePacket(fixture(t));
  let modelCalls = 0;
  noReceipt(() => reviewPacket(packet, {
    scan: fields => scanOk(fields, [{ surfaceIndex: 0, category: 'security', severity: 'delegated' }]),
    review(material) { modelCalls++; return reviewOk(material); },
  }));
  assert.equal(modelCalls, 0);
});

const badScans = [
  ['scanner exception', () => { throw new Error('synthetic scanner failure'); }],
  ['scanner failure envelope', () => ({ ok: false, error: { code: 'scan_failed' } })],
  ['missing result', () => ({ ok: true })],
  ['partial coverage', fields => ({ ok: true, result: { scannedSurfaces: fields.length - 1, findings: [] } })],
  ['missing findings', fields => ({ ok: true, result: { scannedSurfaces: fields.length } })],
  ['non-array findings', fields => ({ ok: true, result: { scannedSurfaces: fields.length, findings: {} } })],
  ['outside field', fields => scanOk(fields, [{ surfaceIndex: fields.length, category: 'instruction_to_ui_leakage' }])],
  ['negative field', fields => scanOk(fields, [{ surfaceIndex: -1, category: 'instruction_to_ui_leakage' }])],
  ['async response', fields => Promise.resolve(scanOk(fields))],
];
for (const [name, scan] of badScans) {
  test(`${name}: no model invocation or receipt`, t => {
    const packet = makePacket(fixture(t));
    let modelCalls = 0;
    noReceipt(() => reviewPacket(packet, { scan,
      review(material) { modelCalls++; return reviewOk(material); },
    }));
    assert.equal(modelCalls, 0);
  });
}

const badReviews = [
  ['model exception', () => { throw new Error('synthetic model unavailable'); }],
  ['empty response', () => undefined],
  ['missing answer', () => ({ sessionId: 'synthetic' })],
  ['missing session', material => ({ answer: reviewOk(material).answer })],
  ['empty session', material => ({ sessionId: '', answer: reviewOk(material).answer })],
  ['missing reviewed fields', () => ({ sessionId: 'synthetic', answer: { findings: [] } })],
  ['partial coverage', material => ({ sessionId: 'synthetic', answer: {
    reviewedFields: material.fields.slice(1).map(field => field.id), findings: [],
  } })],
  ['outside reviewed field', material => ({ sessionId: 'synthetic', answer: {
    reviewedFields: [...material.fields.map(field => field.id), 'navigation'], findings: [],
  } })],
  ['duplicate reviewed field', material => ({ sessionId: 'synthetic', answer: {
    reviewedFields: [...material.fields.map(field => field.id), material.fields[0].id], findings: [],
  } })],
  ['missing findings', material => ({ sessionId: 'synthetic', answer: {
    reviewedFields: material.fields.map(field => field.id),
  } })],
  ['outside finding', material => reviewOk(material, [{ id: 'navigation', reason: 'outside review scope' }])],
  ['empty finding reason', material => reviewOk(material, [{ id: 'title', reason: '' }])],
  ['async response', material => Promise.resolve(reviewOk(material))],
];
for (const [name, review] of badReviews) {
  test(`${name}: no receipt`, t => {
    const packet = makePacket(fixture(t));
    noReceipt(() => reviewPacket(packet, { scan: fields => scanOk(fields), review }));
  });
}

test('CLI default is optional with unavailable material and no executable search path', t => {
  const files = fixture(t);
  const result = cli(['verify', '--dist', path.join(files.root, 'absent-dist'),
    '--changelog', path.join(files.root, 'absent-source.md')]);
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.ok(!/m20-v1:\d+\.\d+\.\d+:[a-f0-9]{64}/.test(result.stdout));
});

test('CLI selected receipt verifies without a model or scanner executable', t => {
  const files = fixture(t);
  const result = cli(['verify', '--dist', files.dist, '--changelog', files.changelog], receiptFor(makePacket(files)));
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr || result.stdout);
});

test('CLI selected stale receipt fails before deployment', t => {
  const files = fixture(t);
  const receipt = receiptFor(makePacket(files));
  fs.writeFileSync(files.page, HTML.replace('핵심 변경', '추가 변경'));
  const result = cli(['verify', '--dist', files.dist, '--changelog', files.changelog], receipt);
  assert.equal(result.error, undefined);
  assert.notEqual(result.status, 0, result.stderr || result.stdout);
});

test('CLI review unavailable scanner fails without producing a receipt', t => {
  const files = fixture(t);
  const result = cli(['review', '--version', VERSION, '--dist', files.dist, '--changelog', files.changelog]);
  assert.equal(result.error, undefined);
  assert.notEqual(result.status, 0);
  assert.ok(!/m20-v1:\d+\.\d+\.\d+:[a-f0-9]{64}/.test(result.stdout));
});

test('CLI review uses isolated fake scanner and reviewer children end to end', t => {
  const files = fixture(t);
  const bin = path.join(files.root, 'synthetic-cli-bin');
  const trace = path.join(files.root, 'invocations.jsonl');
  fs.mkdirSync(bin);
  function fake(name, entry, code) {
    const source = `#!${process.execPath}\n'use strict';\n`
      + `const fs=require('node:fs');const args=process.argv.slice(2);const input=fs.readFileSync(0,'utf8');\n`
      + `fs.appendFileSync(process.env.PATCHNOTE_TEST_TRACE,JSON.stringify({name:${JSON.stringify(name)},args,input,cwd:process.cwd()})+'\\n');\n`
      + code;
    if (process.platform === 'win32') {
      // Match real npm-shim discovery; the .cmd placeholder is never executed.
      fs.writeFileSync(path.join(bin, name + '.cmd'), '@exit /b 99');
      const script = path.join(bin, 'node_modules', entry);
      fs.mkdirSync(path.dirname(script), { recursive: true });
      fs.writeFileSync(script, source);
    } else {
      const script = path.join(bin, name);
      fs.writeFileSync(script, source, { mode: 0o700 });
    }
  }
  fake('leerness', 'leerness/bin/leerness.js', `
    const parsed=JSON.parse(input);
    process.stdout.write(JSON.stringify({ok:true,result:{scannedSurfaces:parsed.surfaces.length,findings:[]}}));
  `);
  fake('codex', '@openai/codex/bin/codex.js', `
    const material=JSON.parse(input.trim().split('\\n').at(-1));
    const answer={reviewedFields:material.fields.map(field=>field.id),findings:[]};
    const events=[{type:'thread.started',thread_id:'fake-cli-session'},
      {type:'item.completed',item:{type:'agent_message',text:JSON.stringify(answer)}},{type:'turn.completed'}];
    process.stdout.write(events.map(event=>JSON.stringify(event)).join('\\n')+'\\n');
  `);
  const result = spawnSync(process.execPath, [CLI, 'review', '--version', VERSION,
    '--dist', files.dist, '--changelog', files.changelog], {
    encoding: 'utf8', timeout: 10000, windowsHide: true,
    env: { ...process.env, PATH: bin, PATCHNOTE_REVIEW: '', PATCHNOTE_TEST_TRACE: trace },
  });
  assert.equal(result.error, undefined);
  assert.equal(result.status, 0, result.stderr || result.stdout);
  const report = JSON.parse(result.stdout);
  assert.equal(report.receipt, receiptFor(makePacket(files)));
  const invocations = fs.readFileSync(trace, 'utf8').trim().split('\n').map(line => JSON.parse(line));
  assert.deepEqual(invocations.map(call => call.name), ['leerness', 'leerness', 'codex']);
  assert.deepEqual(invocations[0].args, ['ui', 'scan', '--stdin', '--json']);
  assert.ok(JSON.parse(invocations[1].input).surfaces.every(s => s.exposure === 'proposed'));
  const reviewCall = invocations[2];
  assert.notEqual(reviewCall.cwd, files.root);
  assert.notEqual(reviewCall.cwd, path.resolve(__dirname, '..'));
  assert.ok(reviewCall.args.includes('--ephemeral'));
  assert.ok(reviewCall.args.includes('--ignore-user-config'));
  assert.equal(reviewCall.args[reviewCall.args.indexOf('--sandbox') + 1], 'read-only');
  assert.ok(reviewCall.args.includes('web_search="disabled"'));
  const material = JSON.parse(reviewCall.input.trim().split('\n').at(-1));
  assert.deepEqual(material.fields.map(field => field.id), FIELD_IDS);
  assert.equal(material.source.findings, undefined);
});
