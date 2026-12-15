'use strict';

// Only the measured package and the newest published entry should appear as current.
function checkReleaseFacts(data, facts) {
  const entries = data?.releases;
  if (!Array.isArray(entries) || !entries.length || entries.length !== data.count) {
    throw new Error('Release history is empty or has an inconsistent count');
  }
  const version = facts?.version;
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+$/.test(version) || entries[0].version !== version) {
    throw new Error('Package version and newest release disagree. Regenerate both from the same published package.');
  }
  for (const key of ['runtimeDeps', 'mcpTools', 'mcpCoreTools']) {
    const value = facts[key];
    if (!Number.isSafeInteger(value) || value < (key === 'runtimeDeps' ? 0 : 1)) {
      throw new Error('Missing or invalid measurement for ' + key);
    }
  }
  if (facts.mcpCoreTools > facts.mcpTools) throw new Error('Core tool count exceeds total');
}

module.exports = { checkReleaseFacts };
