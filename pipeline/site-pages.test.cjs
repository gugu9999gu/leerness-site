'use strict';

// Run on the built site. This is an offline check of the routes and the underlying release data.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { parse } = require('parse5');
const { readFields } = require('./patchnote-fields.cjs');
const { measured } = require('../data/facts.json');
const { releases } = require('../data/releases.json');
const dist = path.resolve(__dirname, '../dist');
const origin = 'https://leerness.com';
const route = version => '/changelog/' + version;
const page = key => fs.readFileSync(path.join(dist, key, 'index.html'), 'utf8');
const normalize = text => text.replace(/\s+/gu, ' ').trim();

function inspect(html) {
  const ids = new Set(), links = [], assets = [], versions = [];
  let canonical, headings = 0;
  function visit(node) {
    const a = Object.fromEntries((node.attrs || []).map(({ name, value }) => [name, value]));
    if (a.id) {
      assert.ok(!ids.has(a.id), 'duplicate id ' + a.id);
      ids.add(a.id);
    }
    if (node.tagName === 'a') links.push(a.href);
    if (node.tagName === 'h1') headings++;
    if (node.tagName === 'link' && a.rel === 'canonical') canonical = a.href;
    if (node.tagName === 'link' && ['stylesheet','icon','preload'].includes(a.rel)) assets.push(a.href);
    if (a.src) assets.push(a.src);
    if (a['data-version']) versions.push(a['data-version']);
    for (const child of node.childNodes || []) visit(child);
  }
  visit(parse(html));
  return { ids, links, assets, versions, canonical, headings };
}

test('Every internal destination, old home fragment, and locally loaded asset resolves', () => {
  const routes = new Map();
  const assets = new Set();
  for (const key of ['/', '/how-it-works', '/changelog', ...releases.map(r => route(r.version))]) {
    const doc = inspect(page(key));
    assert.equal(doc.canonical, origin + key);
    routes.set(key, doc);
  }
  routes.set('/graph-demo.html', inspect(fs.readFileSync(path.join(dist,'graph-demo.html'), 'utf8')));
  for (const [key, doc] of routes) {
    assert.equal(doc.headings, 1, key);
    for (const href of doc.links) {
      assert.ok(href, 'missing link target on ' + key);
      const link = new URL(href, origin + key);
      assert.equal(link.protocol, 'https:', href);
      if (link.origin !== origin) continue;
      if (link.pathname === '/llms.txt') { assets.add(link.pathname); continue; }
      const target = routes.get(link.pathname.replace(/\/+$/, '') || '/');
      assert.ok(target, key + ' → ' + href);
      if (link.hash) assert.ok(target.ids.has(link.hash.slice(1)), key + ' → ' + href);
    }
    for (const href of doc.assets) {
      const url = new URL(href, origin + key);
      assert.equal(url.origin, origin, 'external asset ' + href);
      assets.add(url.pathname);
    }
  }
  for (const file of assets) assert.ok(fs.statSync(path.join(dist, file)).isFile(), file);
  for (const id of ['plain','about','visualize','latest','stable','faq']) assert.ok(routes.get('/').ids.has(id), id);
  assert.ok(routes.get('/').links.includes(route(measured.version)));
  assert.deepEqual(routes.get('/changelog').versions, releases.map(r => r.version));
});

test('The version, original lines and visible detail fields belong to the same record', () => {
  const dir = process.env.LEERNESS_RELEASE_DIR || path.resolve(__dirname, '../.release-source');
  const source = fs.readFileSync(path.join(dir, 'CHANGELOG.md'), 'utf8').replace(/^\uFEFF/, '').split(/\r?\n/);
  const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
  assert.equal(pkg.version, measured.version);
  const versions = new Set();
  for (const r of releases) {
    const { version, sourceLine } = r;
    assert.ok(!versions.has(version), version);
    versions.add(version);
    const heading = source[sourceLine-1] || '';
    assert.equal(heading.match(/^## (\d+\.\d+\.\d+)\b/)?.[1], version);
    const html = page(route(version));
    assert.ok(html.includes('https://github.com/gugu9999gu/leerness/blob/v' + pkg.version + '/CHANGELOG.md?plain=1#L' + sourceLine + '"'), version);
    if (/unreleased/i.test(heading)) assert.ok(html.includes('미발행'), version);
    if (!r.summary && !r.highlights.length && [r.date,version,'v'+version].includes(r.title)) {
      // A date alone is not a summary. Leave the original review gate closed for such entries.
      assert.match(html, /요약된 변경 사항이 없습니다/);
      assert.throws(() => readFields(html, version), /detail content is unavailable/);
      continue;
    }
    const fields = new Map(readFields(html, version).map(f => [f.id, normalize(f.text)]));
    assert.equal(fields.get('title'), normalize(r.title), version);
    assert.equal(fields.get('summary') || '', normalize(r.summary), version);
    assert.equal([...fields.keys()].filter(k => k.startsWith('highlight-')).length, r.highlights.length, version);
    r.highlights.forEach((text,i) => assert.equal(fields.get('highlight-' + (i+1)), normalize(text), version));
  }
});
