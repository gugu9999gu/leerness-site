'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const test = require('node:test');
const { readFields } = require('./patchnote-fields.cjs');

const version = '1.2.3';
const title = '<p data-patchnote-field="title">실제 패치 제목</p>';
const summary = '<p data-patchnote-field="summary">운영 변경 요약</p>';
const section = '<h2 data-patchnote-field="section">핵심 변경</h2>';
const highlight = (n, text = `변경 ${n}`) => `<div class="hl" data-patchnote-field="highlight-${n}">${text}</div>`;
const fields = `${title}${summary}<div>${section}${highlight(1)}${highlight(2)}</div>`;
function page(body = fields) {
  return `<!doctype html><html lang="ko"><head><title>metadata title is not a field</title>
    <link rel="canonical" href="https://leerness.com/changelog/${version}">
    <script type="application/ld+json">{"summary":"not the body"}</script></head>
    <body><header>navigation summary</header><main><section class="detail" data-patchnote-version="${version}">
    <p><a class="back" href="/changelog">← 패치노트</a></p>
    <h1 data-patchnote-field="version">v${version}</h1>${body}
    <p><a class="back" href="https://github.com/example/releases">GitHub 릴리스 →</a></p>
    </section></main><footer>footer content</footer></body></html>`;
}

test('extracts actual body fields in order without version, chrome or metadata', () => {
  assert.deepEqual(readFields(page(), version), [
    { id: 'title', text: '실제 패치 제목' }, { id: 'summary', text: '운영 변경 요약' },
    { id: 'section', text: '핵심 변경' }, { id: 'highlight-1', text: '변경 1' }, { id: 'highlight-2', text: '변경 2' },
  ]);
});

test('includes only optional fields that are present', () => {
  assert.deepEqual(readFields(page(title), version), [{ id: 'title', text: '실제 패치 제목' }]);
  assert.deepEqual(readFields(page(title + summary), version), [
    { id: 'title', text: '실제 패치 제목' }, { id: 'summary', text: '운영 변경 요약' },
  ]);
  assert.deepEqual(readFields(page(`${title}<div>${section}${highlight(1)}</div>`), version).map(f => f.id),
    ['title', 'section', 'highlight-1']);
});

test('parses named/numeric entities, literal markup, nested inline text and Unicode once', () => {
  const body = '<p data-patchnote-field="title">&amp; &lt;실제&gt; &quot;제목&quot; &#x1F680; e\u0301</p>' +
    '<p data-patchnote-field="summary"> A&nbsp;<strong>보존</strong> &amp;amp; <code>&lt;tag&gt;</code>\r\n B </p>';
  assert.deepEqual(readFields(page(body), version), [
    { id: 'title', text: '& <실제> "제목" 🚀 e\u0301' }, { id: 'summary', text: 'A 보존 &amp; <tag> B' },
  ]);
});

test('line breaks and nested block boundaries keep words separate', () => {
  const body = `${title}<div>${section}${highlight(1, 'one<br>two<div>세 번째</div>four')}</div>`;
  assert.equal(readFields(page(body), version).at(-1).text, 'one two 세 번째 four');
});

test('excludes hidden descendants, comments, templates, script and style text', () => {
  const body = title + '<p data-patchnote-field="summary">실제 <span hidden>hidden</span>' +
    '<span aria-hidden="true">aria</span><span style="display: none !important">none</span>' +
    '<span style="visibility:hidden">invisible</span><span style="content-visibility:hidden">deferred</span>' +
    '<!-- comment --><template>template</template><script>"script"</script><style>.style{}</style> 본문</p>';
  assert.equal(readFields(page(body), version)[1].text, '실제 본문');
});

test('script-embedded fake markers cannot substitute for detail content', () => {
  const fake = `<section class="detail" data-patchnote-version="${version}">${title}${summary}</section>`;
  const html = '<!doctype html><html><head></head><body><script type="application/json">' + JSON.stringify(fake) + '</script></body></html>';
  assert.throws(() => readFields(html, version), /expected one detail root, found 0/);
});

const invalid = [
  ['empty HTML', () => '', /HTML is empty/],
  ['markerless HTML', () => page().replace(/ data-patchnote-[a-z]+="[^"]*"/g, ''), /expected one detail root/],
  ['duplicate roots', () => page().replace('</main>', `<section class="detail" data-patchnote-version="${version}"></section></main>`), /expected one detail root, found 2/],
  ['wrong version root', () => page().replace('data-patchnote-version="1.2.3"', 'data-patchnote-version="1.2.4"'), /another version/],
  ['wrong root element', () => page().replace('<section class=', '<article class=').replace('</section>', '</article>'), /detail root is wrong/],
  ['unclosed root', () => page().replace('</section>', ''), /detail root is malformed/],
  ['missing canonical', () => page().replace(/<link rel="canonical"[^>]+>/, ''), /expected one canonical/],
  ['duplicate canonical', () => page().replace('</head>', '<link rel="canonical" href="/changelog/1.2.3"></head>'), /expected one canonical/],
  ['wrong canonical route', () => page().replace('https://leerness.com/changelog/1.2.3', 'https://leerness.com/changelog/1.2.30'), /canonical route does not match/],
  ['canonical in body', () => page().replace(/<link rel="canonical"[^>]+>/, '').replace('<main>', '<link rel="canonical" href="/changelog/1.2.3"><main>'), /canonical route in head/],
  ['wrong visible version', () => page().replace('>v1.2.3</h1>', '>v1.2.30</h1>'), /visible version header does not match/],
  ['missing visible version', () => page().replace(/<h1[^>]*>.*?<\/h1>/, ''), /marked visible version header/],
  ['duplicate visible header', () => page().replace('</section>', '<h1>v1.2.3</h1></section>'), /marked visible version header/],
  ['missing actual title', () => page(fields.replace(title, '')), /actual title is missing/],
  ['metadata cannot supply title', () => page(fields.replace(title, '')), /actual title is missing/],
  ['duplicate title', () => page(title + fields), /duplicate field title/],
  ['duplicate highlight', () => page(fields + highlight(2)), /duplicate field highlight-2/],
  ['empty title', () => page(fields.replace('실제 패치 제목', '&nbsp;')), /title has no meaningful/],
  ['punctuation-only summary', () => page(fields.replace('운영 변경 요약', '... — \u200b')), /summary has no meaningful/],
  ['empty highlight', () => page(fields.replace('변경 2', '<span hidden>변경</span>')), /highlight-2 has no meaningful/],
  ['hidden field', () => page().replace('data-patchnote-field="summary"', 'hidden data-patchnote-field="summary"'), /field summary is hidden/],
  ['hidden root ancestor', () => page().replace('<main>', '<main style="display:none">'), /detail root is wrong, hidden/],
  ['hidden highlight parent', () => page().replace(`<div>${section}`, `<div aria-hidden="true">${section}`), /field section is hidden/],
  ['unknown marker', () => page().replace('data-patchnote-field="summary"', 'data-patchnote-field="description"'), /unknown field/],
  ['misordered fields', () => page(summary + title), /out of order/],
  ['wrong field tag', () => page().replace(title, title.replace('<p ', '<div ').replace('</p>', '</div>')), /malformed title element/],
  ['malformed field closure', () => page().replace(title, '<p data-patchnote-field="title">실제 패치 제목'), /malformed title element/],
  ['duplicate attributes', () => page().replace('data-patchnote-field="title"', 'data-patchnote-field="title" data-patchnote-field="summary"'), /malformed HTML \(duplicate-attribute/],
  ['marker outside detail', () => page().replace('<footer>', '<footer data-patchnote-field="summary">'), /outside the detail root/],
  ['nested title', () => page().replace(title, `<div>${title}</div>`), /direct detail child/],
  ['nested fields', () => page(`${title}${summary}<div>${section}${highlight(1, highlight(2))}</div>`), /nested in another field/],
  ['unmarked summary', () => page().replace(' data-patchnote-field="summary"', ''), /unmarked detail paragraph/],
  ['unmarked last highlight', () => page().replace(' data-patchnote-field="highlight-2"', ''), /unmarked highlight tile/],
  ['unmarked section', () => page().replace(' data-patchnote-field="section"', ''), /highlights need a section/],
  ['section without highlights', () => page(`${title}${summary}${section}`), /section has no highlights/],
  ['highlights without section', () => page(title + highlight(1)), /highlights need a section/],
  ['highlight numbering gap', () => page(`${title}${section}${highlight(1)}${highlight(3)}`), /consecutive numbering/],
  ['date-only release is explicitly unavailable', () => page(title.replace('실제 패치 제목', '2026-05-07')), /no summary or highlights; detail content is unavailable/],
];
for (const [name, html, error] of invalid) {
  test(`rejects ${name}`, () => assert.throws(() => readFields(html(), version), error));
}

test('rejects invalid version inputs rather than accepting an unrelated page', () => {
  for (const invalid of [null, undefined, '', 'v1.2.3', '../1.2.3', '1.2', '1.2.3?x']) {
    assert.throws(() => readFields(page(), invalid), /expected a bare release version/);
  }
});

test('accepts a trailing slash in the canonical Astro detail route', () => {
  assert.equal(readFields(page().replace('/changelog/1.2.3"', '/changelog/1.2.3/"'), version).length, 5);
});

test('fresh Astro build renders the real template and historical release fields', { timeout: 180000 }, () => {
  const root = path.resolve(__dirname, '..');
  const outDir = fs.mkdtempSync(path.join(os.tmpdir(), 'leerness-patchnote-fields-'));
  try {
    const build = spawnSync(process.execPath, [path.join(root, 'node_modules/astro/astro.js'), 'build', '--outDir', outDir],
      { cwd: root, encoding: 'utf8', timeout: 150000, maxBuffer: 4 * 1024 * 1024,
        env: { ...process.env, ASTRO_TELEMETRY_DISABLED: '1' } });
    assert.equal(build.error, undefined, build.error?.message);
    assert.equal(build.status, 0, `Astro build failed: ${(build.stderr || build.stdout).slice(-6000)}`);
    const releases = JSON.parse(fs.readFileSync(path.join(root, 'data/releases.json'), 'utf8')).releases;
    assert(releases.length > 0, 'real build must contain releases');
    let compared = 0, unavailable = 0;
    const normalize = text => String(text).replace(/\s+/gu, ' ').trim();
    for (const release of releases) {
      const html = fs.readFileSync(path.join(outDir, 'changelog', release.version, 'index.html'), 'utf8');
      if (!release.summary && !release.highlights?.length &&
          (release.title === release.date || release.title === release.version || release.title === 'v' + release.version)) {
        assert.throws(() => readFields(html, release.version), /no summary or highlights; detail content is unavailable/);
        unavailable++;
        continue;
      }
      const expected = [{ id: 'title', text: normalize(release.title) }];
      if (release.summary) expected.push({ id: 'summary', text: normalize(release.summary) });
      if (release.highlights?.length) {
        expected.push({ id: 'section', text: '핵심 변경' });
        release.highlights.forEach((text, i) => expected.push({ id: `highlight-${i + 1}`, text: normalize(text) }));
      }
      assert.deepEqual(readFields(html, release.version), expected, `actual built v${release.version}`);
      compared++;
    }
    assert(compared > 0, 'at least one complete release must be compared');
    console.log(`Fresh Astro detail extraction: ${compared} complete releases, ${unavailable} explicitly unavailable`);
  } finally {
    fs.rmSync(outDir, { recursive: true, force: true });
  }
});
