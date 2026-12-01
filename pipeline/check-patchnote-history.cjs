'use strict';

// Exercises the same built detail pages and the public release history used by the preflight.
const assert = require('node:assert/strict');
const { makePacket } = require('./review-patchnote.cjs');
const options = { changelog: process.argv[2], dist: process.argv[3] || 'dist' };
const packet = version => makePacket({ ...options, version });

const candidate = packet('1.9.260');
const highlight = candidate.fields.find(f => f.text.includes('leerness_shell_guard'));
assert.ok(highlight?.id.startsWith('highlight-'), 'expected the actual published highlight');
const evidence = candidate.source.fields.find(f => f.id === highlight.id);
assert.ok(evidence.sources.some(s => /후속 후보/.test(s.heading)));
assert.ok(evidence.later.some(s => s.version === '1.9.261' && /구현/.test(s.heading) && /leerness_shell_guard/.test(s.text)));
assert.ok(candidate.source.findings.some(f => f.id === highlight.id && f.reason === 'deferred_source'));

const implementation = packet('1.9.261');
assert.ok(implementation.source.releaseHeading.includes('leerness_shell_guard'));
assert.ok(!implementation.source.findings.some(f => f.reason === 'deferred_source'));
const normal = packet('1.9.239');
const counted = normal.fields.find(f => f.text.includes('TODO/FIXME'));
assert.ok(counted, 'expected the published count of TODO/FIXME');
assert.ok(!normal.source.findings.some(f => f.id === counted.id));
console.log('Public release history verified: v1.9.260 follow-up, v1.9.261 implementation, v1.9.239 normal usage.');
