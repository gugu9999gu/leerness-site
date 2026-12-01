'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { parseArgs } = require('node:util');
const reviewer = require('./patchnote-reviewer.cjs');

const versionPattern = /^(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})\.(?:0|[1-9]\d{0,8})$/;
const format = 'm20-v1';

function makePacket({ version, dist, changelog }) {
  if (typeof version !== 'string' || !versionPattern.test(version)) throw new Error('릴리스 버전은 1.2.3 형식이어야 합니다.');
  const { readFields } = require('./patchnote-fields.cjs');
  const { sourceEvidence } = require('./patchnote-source.cjs');
  const file = path.join(dist, 'changelog', version, 'index.html');
  const fields = readFields(fs.readFileSync(file, 'utf8'), version);
  const markdown = fs.readFileSync(changelog, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
  const source = sourceEvidence(markdown, version, fields);
  if (!source.releaseHeading) throw new Error('CHANGELOG에서 해당 릴리스를 하나로 특정할 수 없습니다.');
  const changelogSha256 = createHash('sha256').update(markdown).digest('hex');
  return { format, version, fields, source, changelogSha256 };
}

function receiptFor(packet) {
  const hash = createHash('sha256').update(JSON.stringify(packet)).digest('hex');
  return [format, packet.version, hash].join(':');
}

function verifySelection(receipt, options) {
  if (receipt == null || receipt === '') return { selected: false };
  const parts = receipt.split(':');
  if (parts.length !== 3 || parts[0] !== format || !versionPattern.test(parts[1]) || !/^[a-f0-9]{64}$/.test(parts[2])) {
    throw new Error('패치노트 검수 확인 값의 형식이 올바르지 않습니다.');
  }
  const packet = makePacket({ ...options, version: parts[1] });
  if (receiptFor(packet) !== receipt) throw new Error('검수한 화면 문구 또는 CHANGELOG 근거가 달라졌습니다. 해당 버전을 다시 검수하세요.');
  return { selected: true, version: packet.version };
}

function reviewPacket(packet, { scan, review } = reviewer) {
  const { version, fields, source } = packet;
  const scanResult = scan(fields);
  const hits = scanResult?.result?.findings;
  if (scanResult?.ok !== true || scanResult.result?.scannedSurfaces !== fields.length || !Array.isArray(hits)) {
    throw new Error('기존 ui scan이 화면 전체를 확인하지 못했습니다.');
  }
  if (hits.some(f => !Number.isInteger(f?.surfaceIndex) || !fields[f.surfaceIndex] || !f.category)) {
    throw new Error('ui scan이 반환한 항목을 화면 문구와 대조할 수 없습니다.');
  }
  if (hits.some(f => f.category === 'security')) throw new Error('ui scan에서 민감정보 후보를 찾았습니다. 로컬에서 원문을 확인하세요.');
  // The reviewer sees primary material, without either scanner's judgments.
  const { sessionId, answer } = review({ version, fields, source: { releaseHeading: source.releaseHeading, fields: source.fields } });
  const ids = new Set(fields.map(field => field.id));
  const covered = answer?.reviewedFields;
  if (!sessionId || !Array.isArray(covered) || covered.length !== ids.size || new Set(covered).size !== ids.size ||
      covered.some(id => !ids.has(id))) throw new Error('독립 검수 결과에서 전체 문구의 검토를 확인할 수 없습니다.');
  const findings = answer.findings;
  if (!Array.isArray(findings) || findings.some(f => !ids.has(f?.id) || typeof f.reason !== 'string' || !f.reason.trim())) {
    throw new Error('독립 검수 지적의 문구 또는 사유를 확인할 수 없습니다.');
  }
  return {
    version, fields, source, scanner: hits.map(f => ({ id: fields[f.surfaceIndex].id, category: f.category })),
    independent: { model: reviewer.MODEL, effort: reviewer.EFFORT, sessionId, reviewedFields: covered, findings },
    receipt: receiptFor(packet),
  };
}

function main(argv) {
  const [mode, ...args] = argv;
  const { values } = parseArgs({ args, options: { version: { type: 'string' }, dist: { type: 'string' }, changelog: { type: 'string' } } });
  const options = { dist: values.dist || 'dist', changelog: values.changelog || process.env.PATCHNOTE_CHANGELOG || 'CHANGELOG.source.md' };
  if (mode === 'verify' && values.version === undefined) {
    const checked = verifySelection(process.env.PATCHNOTE_REVIEW, options);
    console.log(checked.selected ? '선택 검수 확인 값이 배포 입력과 일치합니다. v' + checked.version : '패치노트 독립 검수를 선택하지 않았습니다.');
  } else if (mode === 'review' && values.version) {
    const packet = makePacket({ ...options, version: values.version });
    console.log(JSON.stringify(reviewPacket(packet), null, 2));
  } else {
    throw new Error('사용법: review --version X.Y.Z [--changelog FILE] [--dist DIR] 또는 verify [--changelog FILE] [--dist DIR]');
  }
}

if (require.main === module) {
  try { main(process.argv.slice(2)); }
  catch (error) { console.error(error.message); process.exitCode = 1; }
}
module.exports = { makePacket, receiptFor, verifySelection, reviewPacket };
