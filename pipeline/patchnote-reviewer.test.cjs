'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readReviewEvents, checkExcerpts } = require('./patchnote-reviewer.cjs');

const start = { type: 'thread.started', thread_id: 'example-session' };
const end = { type: 'turn.completed' };
const answer = { reviewedFields: ['title'], findings: [] };
const message = { type: 'item.completed', item: { type: 'agent_message', text: JSON.stringify(answer) } };
const stream = (...events) => events.map(value => JSON.stringify(value)).join('\n');

test('reads the final answer from a completed, tool-free independent session', () => {
  assert.deepEqual(readReviewEvents(stream(start, message, end)), { sessionId: start.thread_id, answer });
});
for (const [label, events] of [
  ['missing session', [message, end]],
  ['interrupted session', [start, message]],
  ['failed turn', [start, message, { type: 'turn.failed' }, end]],
  ['tool invocation', [start, { type: 'item.started', item: { type: 'mcp_tool_call' } }, message, end]],
  ['missing answer', [start, end]],
  ['malformed answer', [start, { type: 'item.completed', item: { type: 'agent_message', text: '{' } }, end]],
]) {
  test('rejects ' + label, () => assert.throws(() => readReviewEvents(stream(...events))));
}

test('checks source-only text and later history before exposing it to the reviewer', () => {
  const source = { releaseHeading: 'Release', fields: [{ sources: [{ heading: 'Next', text: 'candidate' }],
    later: [{ heading: 'Added', text: 'source-only test marker' }] }] };
  assert.throws(() => checkExcerpts(source, (batch, exposure) => {
    assert.equal(exposure, 'proposed');
    assert.ok(batch.some(b => b.text === 'source-only test marker'));
    return { ok: true, result: { scannedSurfaces: batch.length, findings: [{ category: 'security' }] } };
  }), /민감정보 후보/);
  assert.throws(() => checkExcerpts(source, () => ({ ok: false })), /완료하지 못했습니다/);
});
