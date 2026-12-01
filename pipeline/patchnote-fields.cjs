'use strict';
const { parse } = require('parse5');

const FIELD = 'data-patchnote-field';
const VERSION = 'data-patchnote-version';
const NON_CONTENT = new Set(['head', 'script', 'style', 'template', 'noscript']);
const BLOCK = new Set(['address', 'article', 'aside', 'blockquote', 'div', 'dl', 'dt', 'dd',
  'figcaption', 'figure', 'footer', 'header', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'hr', 'li', 'main', 'nav', 'ol', 'p', 'pre', 'section', 'table', 'tr', 'td', 'th', 'ul']);

function attr(node, name) {
  return node.attrs?.find(a => a.name === name)?.value;
}

function walk(node, visit) {
  visit(node);
  // Template contents and script strings are not rendered patchnote elements.
  for (const child of node.childNodes || []) walk(child, visit);
}

function within(node, ancestor) {
  for (let current = node; current; current = current.parentNode) {
    if (current === ancestor) return true;
  }
  return false;
}

function isHidden(node) {
  if (NON_CONTENT.has(node.tagName) || attr(node, 'hidden') !== undefined ||
      attr(node, 'aria-hidden')?.trim().toLowerCase() === 'true') return true;
  const style = (attr(node, 'style') || '').replace(/\/\*[\s\S]*?\*\//g, '');
  return /(?:^|;)\s*(?:display\s*:\s*none|visibility\s*:\s*(?:hidden|collapse)|content-visibility\s*:\s*hidden)\s*(?:!important\s*)?(?:;|$)/i.test(style);
}

function isVisible(node) {
  for (let current = node; current; current = current.parentNode) {
    if (isHidden(current)) return false;
  }
  return true;
}

// Match HTML's ordinary rendered whitespace without decoding entities twice or
// changing Unicode normalization. Block/line-break boundaries separate words.
function textOf(node) {
  if (isHidden(node)) return '';
  if (node.nodeName === '#text') return node.value;
  if (node.tagName === 'br') return ' ';
  const text = (node.childNodes || []).map(textOf).join('');
  return BLOCK.has(node.tagName) ? ` ${text} ` : text;
}

function normalizedText(node) {
  return textOf(node).replace(/\s+/gu, ' ').trim();
}

/**
 * Read the visible fields of one built Astro patchnote detail page, in DOM order.
 * Markers are a template contract, not an alternate JSON/metadata content source.
 * Missing, hidden, ambiguous or malformed content throws instead of comparing []
 * successfully. CSS class rules require browser validation; inline hiding and
 * semantic hidden attributes are handled here without executing page scripts.
 */
function readFields(html, version) {
  function fail(message) {
    throw new Error(`Patchnote ${version}: ${message}`);
  }
  if (typeof version !== 'string' || !/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(version)) {
    fail('expected a bare release version');
  }
  if (typeof html !== 'string' || !html.trim()) fail('HTML is empty');
  const errors = [];
  const document = parse(html, { sourceCodeLocationInfo: true, onParseError: error => errors.push(error) });
  if (errors.length) fail(`malformed HTML (${errors[0].code} at ${errors[0].startLine}:${errors[0].startCol})`);

  const roots = [], markers = [], canonicals = [];
  walk(document, node => {
    if (attr(node, VERSION) !== undefined) roots.push(node);
    if (attr(node, FIELD) !== undefined) markers.push(node);
    if (node.tagName === 'link' && (attr(node, 'rel') || '').toLowerCase().split(/\s+/).includes('canonical')) {
      canonicals.push(node);
    }
  });
  if (roots.length !== 1) fail(`expected one detail root, found ${roots.length}`);
  const root = roots[0];
  if (root.tagName !== 'section' || !(attr(root, 'class') || '').split(/\s+/).includes('detail') ||
      attr(root, VERSION) !== version || !isVisible(root)) fail('detail root is wrong, hidden or for another version');
  if (!root.sourceCodeLocation?.startTag || !root.sourceCodeLocation?.endTag) fail('detail root is malformed');
  if (canonicals.length !== 1 || canonicals[0].parentNode?.tagName !== 'head') fail('expected one canonical route in head');
  let canonical;
  try { canonical = new URL(attr(canonicals[0], 'href'), 'https://leerness.com'); }
  catch { fail('canonical route is invalid'); }
  if (!/^https?:$/.test(canonical.protocol) ||
      canonical.pathname.replace(/\/$/, '') !== `/changelog/${version}` || canonical.search || canonical.hash) {
    fail('canonical route does not match the requested version');
  }
  if (markers.some(node => !within(node, root))) fail('field marker is outside the detail root');

  const seen = new Set(), fields = [];
  let lastOrder = -1, highlightCount = 0;
  for (const node of markers) {
    const id = attr(node, FIELD);
    const highlight = /^highlight-([1-9]\d*)$/.exec(id);
    const tags = { version: 'h1', title: 'p', summary: 'p', section: 'h2' };
    const expectedTag = highlight ? 'div' : tags[id];
    if (!expectedTag) fail(`unknown field ${JSON.stringify(id)}`);
    if (seen.has(id)) fail(`duplicate field ${id}`);
    seen.add(id);
    if (node.tagName !== expectedTag || !node.sourceCodeLocation?.startTag || !node.sourceCodeLocation?.endTag) {
      fail(`malformed ${id} element`);
    }
    if (['version', 'title', 'summary'].includes(id) && node.parentNode !== root) fail(`field ${id} must be a direct detail child`);
    if (!isVisible(node)) fail(`field ${id} is hidden`);
    for (let parent = node.parentNode; parent !== root; parent = parent.parentNode) {
      if (attr(parent, FIELD) !== undefined) fail(`field ${id} is nested in another field`);
    }
    const text = normalizedText(node);
    if (!/[\p{L}\p{N}]/u.test(text)) fail(`field ${id} has no meaningful visible text`);
    const order = highlight ? 4 + Number(highlight[1]) : ['version', 'title', 'summary', 'section'].indexOf(id);
    if (order <= lastOrder) fail(`field ${id} is out of order`);
    lastOrder = order;
    if (id === 'version') {
      if (text !== `v${version}`) fail('visible version header does not match');
      continue;
    }
    if (highlight) {
      if (Number(highlight[1]) !== ++highlightCount || !seen.has('section')) fail('highlights need a section and consecutive numbering');
      if (!(attr(node, 'class') || '').split(/\s+/).includes('hl')) fail(`field ${id} is not a highlight tile`);
    }
    fields.push({ id, text });
  }
  const headings = [];
  walk(root, node => {
    if (node.tagName === 'h1' && isVisible(node)) headings.push(node);
    if (node.tagName === 'h2' && attr(node, FIELD) !== 'section') fail('unmarked section heading');
    if ((attr(node, 'class') || '').split(/\s+/).includes('hl') && !/^highlight-[1-9]\d*$/.test(attr(node, FIELD) || '')) {
      fail('unmarked highlight tile');
    }
    if (node.tagName === 'p' && node.parentNode === root && attr(node, FIELD) === undefined) {
      const content = (node.childNodes || []).filter(child => child.nodeName !== '#comment' &&
        !(child.nodeName === '#text' && !child.value.trim()));
      if (content.length !== 1 || content[0].tagName !== 'a' ||
          !(attr(content[0], 'class') || '').split(/\s+/).includes('back')) fail('unmarked detail paragraph');
    }
  });
  if (!seen.has('version') || headings.length !== 1) fail('expected one marked visible version header');
  if (!seen.has('title')) fail('actual title is missing');
  if (seen.has('section') && !highlightCount) fail('section has no highlights');
  // Some historical pages have only a date in the title slot and no release copy.
  if (!seen.has('summary') && !highlightCount &&
      (fields[0].text === version || fields[0].text === 'v' + version || /^\d{4}-\d{2}-\d{2}$/.test(fields[0].text))) {
    fail('no summary or highlights; detail content is unavailable');
  }
  return fields;
}

module.exports = { readFields };
