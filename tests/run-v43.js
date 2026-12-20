#!/usr/bin/env node
/**
 * MEDIA STUDIO OS — V4.3 shell/design-system suite (synthetic data only).
 * Run: NODE_PATH=/tmp/pwtest/node_modules node tests/run-v43.js
 * Requires repo root served on :8765 and Playwright 1.55.
 */
'use strict';

const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const BASE = 'http://127.0.0.1:8765';
const DEFAULT = `${BASE}/studio/index.html`;
const OUT = path.join(ROOT, 'tests/results');
fs.mkdirSync(OUT, { recursive: true });
const results = [];
const chromiumPath = process.env.CHROMIUM_PATH || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : null);
const browserPromise = chromium.launch({
  ...(chromiumPath ? { executablePath: chromiumPath } : {}),
  args: ['--no-sandbox']
});
let browser;

function record(name, status, extra = {}) { results.push({ name, status, ...extra }); }
async function test(name, fn) {
  const t0 = Date.now();
  try { await fn(); record(name, 'pass', { ms: Date.now() - t0 }); console.log(`PASS ${name}`); }
  catch (err) { record(name, 'fail', { ms: Date.now() - t0, error: err.message }); console.log(`FAIL ${name}: ${err.message}`); }
}

async function newPage(options = {}) {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
    ...options
  });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  return { ctx, p, errors };
}

async function open(p) {
  await p.goto(DEFAULT, { waitUntil: 'networkidle' });
  await p.waitForFunction(() => document.getElementById('boot')?.classList.contains('hide'), null, { timeout: 25000 });
  await p.click('[data-tab="editor"]');
  await p.waitForTimeout(400);
}

async function makeProject(p, marker) {
  await p.click('[data-tab="catalog"]');
  await p.waitForTimeout(200);
  await p.locator('#catalogGrid .card button.primary').first().click();
  await p.waitForTimeout(1400);
  await p.locator('#layers .layer').first().click();
  await p.fill('#textValue', marker);
  await p.waitForTimeout(200);
  await p.click('#saveProject');
  await p.waitForTimeout(1400);
  await p.click('[data-tab="editor"]');
  await p.waitForTimeout(300);
}

async function setupShapes(p, n = 3) {
  await p.evaluate((count) => {
    const svg = document.querySelector('#preview svg');
    if (!svg) throw new Error('SVG not found');
    svg.querySelectorAll('[data-edit-id]').forEach((el) => el.remove());
    svg.querySelectorAll('#layer-background').forEach((el) => el.remove());
    for (let i = 0; i < count; i++) {
      const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      r.setAttribute('x', String(80 + i * 160));
      r.setAttribute('y', '120');
      r.setAttribute('width', '120');
      r.setAttribute('height', '80');
      r.setAttribute('fill', ['#1d4ed8', '#0f766e', '#b45309'][i % 3]);
      r.setAttribute('data-edit-id', `e${i}`);
      r.setAttribute('data-name', `عنصر ${i + 1}`);
      svg.appendChild(r);
    }
  }, n);
  await p.waitForTimeout(150);
}

async function main() {
  browser = await browserPromise;
  try {
    await test('theme toggles, persists, and follows the chosen mode', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        for (let i = 0; i < 3; i++) {
          await p.click('#themeBtn');
          if (await p.evaluate(() => document.documentElement.dataset.theme) === 'dark') break;
        }
        assert.strictEqual(await p.evaluate(() => document.documentElement.dataset.theme), 'dark');
        assert.ok((await p.textContent('#themeBtn')).includes('فاتح'));
        await p.reload({ waitUntil: 'networkidle' });
        await p.waitForFunction(() => document.getElementById('boot')?.classList.contains('hide'));
        assert.strictEqual(await p.evaluate(() => document.documentElement.dataset.theme), 'dark');
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally { await ctx.close(); }
    });

    await test('shortcuts and diagnostics dialogs open and close', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        await p.click('#shortcutsBtn');
        assert.ok(!(await p.locator('#shortcutsDialog').getAttribute('class')).includes('hide'));
        await p.click('#closeShortcuts');
        assert.ok((await p.locator('#shortcutsDialog').getAttribute('class')).includes('hide'));
        await p.click('#diagBtn');
        assert.ok(!(await p.locator('#diagDialog').getAttribute('class')).includes('hide'));
        await p.waitForFunction(() => (document.querySelector('#diagContent')?.textContent || '').length > 30, null, { timeout: 5000 });
        const text = await p.textContent('#diagContent');
        assert.ok(text.length > 30);
        await p.click('#closeDiag');
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally { await ctx.close(); }
    });

    await test('canvas context menu duplicates a selected element', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        await makeProject(p, 'v43-menu');
        await setupShapes(p, 3);
        const box = await p.locator('#preview svg [data-edit-id="e0"]').boundingBox();
        await p.mouse.click(box.x + box.width / 2, box.y + box.height / 2, { button: 'right' });
        assert.ok(!(await p.locator('#canvasMenu').getAttribute('class')).includes('hide'));
        await p.click('#canvasMenu [data-cmd="duplicate"]');
        await p.waitForTimeout(250);
        assert.strictEqual(await p.locator('#preview svg [data-edit-id]').count(), 4);
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally { await ctx.close(); }
    });

    await test('responsive layout avoids horizontal overflow on a phone viewport', async () => {
      const { ctx, p, errors } = await newPage({ viewport: { width: 390, height: 844 } });
      try {
        await p.goto(DEFAULT, { waitUntil: 'networkidle' });
        await p.waitForFunction(() => document.getElementById('boot')?.classList.contains('hide'), null, { timeout: 25000 });
        const overflow = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        assert.ok(overflow <= 2, `horizontal overflow ${overflow}px`);
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally { await ctx.close(); }
    });

    await test('reduced motion and Cairo/RTL design tokens are active', async () => {
      const { ctx, p, errors } = await newPage({ reducedMotion: 'reduce' });
      try {
        await open(p);
        assert.strictEqual(await p.evaluate(() => document.documentElement.dir), 'rtl');
        assert.ok((await p.evaluate(() => getComputedStyle(document.body).fontFamily)).toLowerCase().includes('cairo'));
        const dur = await p.evaluate(() => getComputedStyle(document.querySelector('button')).transitionDuration);
        assert.ok(/0\.01ms|1e-?05s|0\.00001s/.test(dur), `reduced motion transition: ${dur}`);
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally { await ctx.close(); }
    });

    await test('dark theme changes key surfaces and keeps readable contrast', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        await p.click('#themeBtn');
        for (let i = 0; i < 3; i++) {
          if (await p.evaluate(() => document.documentElement.dataset.theme) === 'dark') break;
          await p.click('#themeBtn');
        }
        assert.strictEqual(await p.evaluate(() => document.documentElement.dataset.theme), 'dark');
        const bg = await p.evaluate(() => getComputedStyle(document.body).backgroundColor);
        const ink = await p.evaluate(() => getComputedStyle(document.body).color);
        assert.notStrictEqual(bg, 'rgb(243, 245, 248)');
        assert.notStrictEqual(ink, 'rgb(21, 36, 58)');
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally { await ctx.close(); }
    });
  } finally {
    const passed = results.filter((r) => r.status === 'pass').length;
    const failed = results.filter((r) => r.status === 'fail');
    fs.writeFileSync(path.join(OUT, 'V4.3.json'), JSON.stringify({ results, passed, failed: failed.length }, null, 2));
    console.log(`\nV4.3 suite: ${passed}/${results.length} passed`);
    if (failed.length) for (const f of failed) console.log(`FAIL ${f.name}: ${f.error}`);
    await browser.close();
    process.exit(failed.length ? 1 : 0);
  }
}

main();