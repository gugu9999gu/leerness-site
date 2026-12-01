'use strict';

const { supportingQuotes } = require('./patchnote-corrections.cjs');

// Evidence for the site's rendered strings, not an implementation-status oracle.
// This reader covers the public changelog's ATX headings, paragraphs and lists;
// fenced examples are deliberately excluded. Excerpts and result counts are bounded.
const MAX_EXCERPT = 480;
const MAX_MATCHES = 4;

function plain(text) {
  return String(text || '').normalize('NFC')
    .replace(/\[([^\]]+)\]\([^\n)]+\)/g, '$1')
    .replace(/`|\*\*/g, '')
    .replace(/^\s*(?:#{1,6}\s+|(?:[-+*•]|\d+[.)])\s+)/, '')
    .replace(/^[^\p{L}\p{N}_]+/u, '')
    .replace(/\s+/g, ' ').trim();
}

function versionParts(version) {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(String(version));
  return match ? match.slice(1).map(BigInt) : null;
}

function compareVersions(a, b) {
  const left = versionParts(a), right = versionParts(b);
  for (let i = 0; i < 3; i++) {
    if (left[i] !== right[i]) return left[i] > right[i] ? 1 : -1;
  }
  return 0;
}

function plannedHeading(text) {
  // TODO/FIXME may be the subject of a shipped feature; those words alone say nothing.
  return /다음\s*(?:라운드|버전|단계)|후속\s*(?:후보|계획)|향후\s*(?:계획|과제)|미구현|(?:구현|개발)\s*(?:예정|계획)|^(?:보류|계획|예정|후보)(?:\s|$|[:(—-])|\b(?:planned|deferred|roadmap|backlog|implementation plan|future work|next (?:round|release|steps?))\b/i.test(plain(text));
}

function plannedText(text) {
  // Explicit status or future action, not a feature whose subject is planned work.
  return /^(?:미구현|보류|계획 중|구현 예정)\s*[:：]|\[(?:미구현|보류|계획 중|구현 예정|planned|deferred|unimplemented)\]|(?:구현|도입|추가)\s*예정[.!]?\s*$|\b(?:is|are|remains?)\s+(?:not (?:yet )?implemented|unimplemented|planned|pending implementation)\b|\b(?:not (?:yet )?implemented|unimplemented|pending implementation)[.!]?\s*$|^will (?:add|implement)\s/i.test(plain(text));
}

function implementationHeading(text) {
  return /^(?:구현|추가|수정|개선|변경|기능|implemented|implementation|added|fixed|changed|features?|improvements?)(?:$|\b|\s|[(:—-])/i.test(plain(text));
}

function implementationText(text) {
  return /^(?:(?:feat|fix)(?:\([^)]*\))?:\s*|(?:add(?:ed|s)?|implement(?:ed|s)?|fix(?:ed|es)?|introduc(?:e[ds]?|ing)|support(?:ed|s)?)\s)|(?:구현|추가|도입|수정|지원)(?:했|하였|됨|합니다|했다|완료)/i.test(plain(text));
}

function readReleases(markdown) {
  const lines = String(markdown || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n').split('\n');
  const releases = [];
  let release = null, headings = [], pending = null, fence = null;
  const flush = () => {
    if (!pending) return;
    pending.text = pending.lines.join('\n');
    delete pending.lines;
    pending.planned = pending.headings.some(plannedHeading) || plannedText(pending.text);
    pending.implementation = !pending.planned && (pending.headings.some(implementationHeading) || implementationText(pending.text));
    release.records.push(pending);
    pending = null;
  };
  lines.forEach((line, index) => {
    const delimiter = /^[ \t]*(`{3,}|~{3,})(.*)$/.exec(line);
    if (fence) {
      if (delimiter && delimiter[1][0] === fence.char && delimiter[1].length >= fence.length && !delimiter[2].trim()) fence = null;
      return;
    }
    if (delimiter) {
      flush();
      fence = { char: delimiter[1][0], length: delimiter[1].length };
      return;
    }
    const heading = /^ {0,3}(#{1,6})[ \t]+(.+?)\s*$/.exec(line);
    if (heading) {
      flush();
      const level = heading[1].length;
      const text = heading[2].replace(/[ \t]+#+[ \t]*$/, '').trim();
      if (level <= 2) {
        release = null;
        headings = [];
        const version = level === 2 && /^v?(\d+\.\d+\.\d+)(?=$|[\s—–:(-])/.exec(text);
        if (version) {
          release = { version: version[1], heading: text, line: index + 1, text: line, records: [] };
          releases.push(release);
        }
      } else if (release) {
        headings = headings.filter(item => item.level < level);
        headings.push({ level, text });
      }
      return;
    }
    if (!release) return;
    if (!line.trim() || /^\s*(?:---+|\*\*\*+)\s*$/.test(line)) { flush(); return; }
    if (/^\s*(?:[-+*•]|\d+[.)])\s+/.test(line)) flush();
    if (!pending) {
      pending = { heading: headings.map(item => item.text).join(' > ') || release.heading,
        headings: headings.map(item => item.text), line: index + 1, lines: [] };
    }
    pending.lines.push(line);
  });
  flush();
  return releases;
}

function contains(text, needle) {
  const hay = plain(text);
  let at = hay.indexOf(needle);
  while (at >= 0) {
    // Do not treat an identifier prefix or an English substring as the same claim.
    if (!(/[A-Za-z0-9_]/.test(needle[0]) && /[A-Za-z0-9_-]/.test(hay[at - 1] || '')) &&
        !(/[A-Za-z0-9_]/.test(needle.at(-1)) && /[A-Za-z0-9_-]/.test(hay[at + needle.length] || ''))) return true;
    at = hay.indexOf(needle, at + 1);
  }
  return false;
}

function excerpt(text, needle) {
  const raw = text.trim();
  if (raw.length <= MAX_EXCERPT) return raw;
  let at = needle ? raw.indexOf(needle) : -1;
  if (at < 0 && needle) {
    const token = needle.split(/\s+/).sort((a, b) => b.length - a.length).find(word => raw.includes(word));
    if (token) at = raw.indexOf(token);
  }
  const start = Math.max(0, at - 80);
  const end = Math.min(raw.length, start + MAX_EXCERPT - 2);
  return (start ? '…' : '') + raw.slice(start, end) + (end < raw.length ? '…' : '');
}

function evidence(record, needle) {
  return { heading: excerpt(record.heading), line: record.line, text: excerpt(record.text, needle) };
}

function anchors(text) {
  // Prefer specific symbols over common words such as MCP, selftest or handoff.
  // A match proves only that this excerpt discusses that symbol, never the whole bullet.
  const symbols = String(text).match(/[_A-Za-z][_A-Za-z0-9]*_[A-Za-z0-9_]+/g) || [];
  if (symbols.length) return [...new Set(symbols)];
  const compounds = String(text).match(/\b[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)+\b/g) || [];
  const code = [...String(text).matchAll(/`([^`\n]{4,80})`/g)].map(match => plain(match[1]));
  if (compounds.length || code.length) return [...new Set([...compounds, ...code])];
  const full = plain(text);
  return full.length >= 8 ? [full] : [];
}

function sourceEvidence(markdown, version, fields) {
  const releases = readReleases(markdown);
  const requested = versionParts(version);
  const matches = requested ? releases.filter(release => compareVersions(release.version, version) === 0) : [];
  const result = { releaseHeading: matches.length === 1 ? matches[0].heading : '',
    fields: fields.map(field => ({ id: field.id, sources: [], later: [] })), findings: [] };
  if (matches.length !== 1) {
    result.findings.push({ id: 'release', reason: matches.length ? 'requested_release_ambiguous' : 'requested_release_missing' });
    return result;
  }
  const release = matches[0];
  const counts = new Map();
  for (const entry of releases) counts.set(entry.version, (counts.get(entry.version) || 0) + 1);
  const later = releases.filter(entry => compareVersions(entry.version, release.version) > 0)
    .sort((a, b) => compareVersions(a.version, b.version) || a.line - b.line);
  fields.forEach((field, index) => {
    // The section label belongs to the page template, not to the changelog.
    const needle = plain(field.text);
    if (field.id === 'section' || !needle) return;
    const candidates = field.id === 'title' ? [release] : release.records;
    const direct = candidates.filter(record => contains(record.text, needle));
    const quotes = direct.length ? [] : supportingQuotes(release.version, field.id, field.text);
    const byQuote = quotes.length
      ? quotes.map(quote => candidates.filter(record => contains(record.text, plain(quote))))
      : [direct];
    const sources = [...new Set(byQuote.flat())];
    const output = result.fields[index];
    output.sources = sources.slice(0, MAX_MATCHES).map(record => {
      const matched = quotes.length ? quotes[byQuote.findIndex(matches => matches.includes(record))] : needle;
      return evidence(record, matched);
    });
    if (byQuote.some(matches => !matches.length)) result.findings.push({ id: field.id, reason: 'source_missing' });
    if (byQuote.some(matches => matches.length > 1)) result.findings.push({ id: field.id, reason: 'source_ambiguous' });
    // A multi-part edit can cite distinct facts. Check each quote's own matches.
    if (!byQuote.some(matches => matches.length && matches.every(record => record.planned))) return;
    result.findings.push({ id: field.id, reason: 'deferred_source' });
    const terms = anchors(field.text);
    let duplicateLater = false;
    for (const entry of later) {
      for (const record of entry.records) {
        if (!record.implementation) continue;
        const term = terms.find(value => contains(record.text, value));
        if (!term) continue;
        if (counts.get(entry.version) !== 1) { duplicateLater = true; continue; }
        if (output.later.length < MAX_MATCHES) output.later.push({ version: entry.version, ...evidence(record, term) });
      }
    }
    if (duplicateLater) result.findings.push({ id: field.id, reason: 'later_release_ambiguous' });
  });
  return result;
}

module.exports = { sourceEvidence };
