'use strict';

// Optional. Use a local Chromium installation and intercept every request before it reaches the network.
const assert = require('node:assert/strict');
const test = require('node:test');
const path = require('node:path');
const fs = require('node:fs');
const { chromium } = require(process.env.LEERNESS_TEST_PLAYWRIGHT || 'playwright');
const root = path.resolve(__dirname, '../dist');
const site = 'https://preview.invalid';
const files = new Map(fs.readdirSync(root, { recursive: true, withFileTypes: true })
  .filter(file => file.isFile())
  .map(file => {
    const src = path.join(file.parentPath, file.name);
    return ['/' + path.relative(root, src).split(path.sep).join('/'), src];
  }));

test('Leerness.com interaction regressions', async t => {
  const browser = await chromium.launch({ executablePath: process.env.LEERNESS_TEST_BROWSER });
  t.after(() => browser.close());
  const page = await browser.newPage({ hasTouch: true, reducedMotion: 'reduce', serviceWorkers: 'block' });
  const errors = [];
  page.setDefaultTimeout(6000);
  page.on('pageerror', err => errors.push(err.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    const file = files.get(url.pathname) || files.get(url.pathname.replace(/\/?$/, '/index.html'));
    if (url.origin === site && file) return route.fulfill({ path: file });
    errors.push(url.origin + url.pathname);
    return route.abort();
  });
  async function resize(width) {
    await page.setViewportSize({ width, height: width < 761 ? 844 : 900 });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), 0);
  }

  await t.test('Keyboard navigation and denied clipboard access retain a usable fallback', async () => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw Error('denied'); } } });
    });
    await resize(390);
    await page.goto(site + '/');
    const toggle = page.locator('.toggle');
    await toggle.press('Enter');
    assert.equal(await page.locator('#primary a').first().evaluate(n => n === document.activeElement), true);
    await page.keyboard.press('Escape');
    assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
    assert.ok(await toggle.evaluate(n => n === document.activeElement));
    await toggle.tap();
    await resize(1440);
    await resize(390);
    assert.ok(await page.locator('#primary').isHidden());
    await page.locator('.hero-actions .command button').press('Enter');
    await page.waitForSelector('.copy-feedback:not(:empty)');
    assert.equal(await page.evaluate(() => getSelection().toString()), 'npm i -g leerness');
  });

  await t.test('A responsive map keeps the visible graph inside its frame', async () => {
    await page.goto(site + '/graph-demo.html');
    await page.waitForSelector('#world [data-id]');
    for (const width of [1440, 1024, 761, 640, 390, 320, 1440]) {
      await resize(width);
      const outside = await page.evaluate(() => {
        const frame = document.querySelector('#graph').getBoundingClientRect();
        return [...document.querySelectorAll('#world path,#world g')].filter(node => {
          const r = node.getBoundingClientRect();
          return r.left < frame.left-1 || r.top < frame.top-1 || r.right > frame.right+1 || r.bottom > frame.bottom+1;
        }).map(node => node.getAttribute('data-id') || node.getAttribute('d'));
      });
      assert.deepEqual(outside, [], 'map bounds at ' + width);
    }
  });

  await t.test('An exact hidden ID never selects a decision which mentions it', async () => {
    await page.goto(site + '/graph-demo.html');
    const tasks = page.getByRole('button', { name: '작업', exact: true });
    await tasks.click();
    await page.fill('#search', 'T-0001');
    await page.press('#search', 'Enter');
    assert.equal(await page.inputValue('#picker'), '');
    assert.match(await page.locator('#feedback').textContent(), /작업 유형/);
    await tasks.click();
    await page.press('#search', 'Enter');
    assert.equal(await page.inputValue('#picker'), 'T-0001');
    await page.getByRole('button', { name: 'D-1', exact: true }).click();
    assert.equal(await page.inputValue('#picker'), 'D-1');
  });

  await t.test('Exact versions, category intersection and back navigation preserve search state', async () => {
    await resize(390);
    await page.goto(site + '/changelog/');
    await page.locator('[data-direction="1"]').click();
    assert.equal(new URL(page.url()).searchParams.get('page'), '2');
    await page.goBack();
    assert.equal(new URL(page.url()).searchParams.get('page'), null);
    await page.fill('#search', 'v1.9.26');
    const visible = page.locator('.records li:visible');
    assert.equal(await visible.count(), 1);
    assert.equal(await visible.getAttribute('data-version'), '1.9.26');
    await page.fill('#search', '1.9.260');
    await page.selectOption('#category', 'security');
    assert.ok(await page.locator('.empty').isVisible());
    await page.selectOption('#category', '');
    await page.reload();
    assert.equal(await visible.getAttribute('data-version'), '1.9.260');
    await page.locator('#clear').click();
    assert.ok(await visible.count() > 1);
    assert.ok(await page.locator('#search').evaluate(n => n === document.activeElement));
  });
  assert.deepEqual(errors, []);
});
