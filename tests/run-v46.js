#!/usr/bin/env node
/**
 * MEDIA STUDIO OS — V4.6 print studio suite (synthetic data only).
 * Covers HTML escaping, paper/margin/table clamping, local persistence, and print modal integration.
 *
 * Run: NODE_PATH=tests/node_modules node tests/run-v46.js
 * Requires repo root served on :8765.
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

async function newPage() {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  return { ctx, p, errors };
}

async function open(p) {
  await p.goto(DEFAULT, { waitUntil: 'networkidle' });
  await p.waitForFunction(() => document.getElementById('boot')?.classList.contains('hide'), null, { timeout: 25000 });
  await p.waitForTimeout(400);
  await p.click('[data-tab="print"]');
  await p.waitForTimeout(500);
}

async function main() {
  browser = await browserPromise;
  try {
    await test('print document HTML is escaped in title/body/org', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        const title = '</title><script>window.__xss=1</script>';
        const body = '<img src=x onerror="window.__xss=2">';
        await p.fill('#docTitle', title);
        await p.fill('#docBody', body);
        await p.fill('#docOrg', '<svg onload="window.__xss=3">');
        await p.click('#printUpdate');
        const srcdoc = await p.evaluate(() => document.getElementById('printDocFrame').srcdoc || '');
        assert.ok(srcdoc.includes('&lt;script&gt;'), 'script not escaped in title');
        assert.ok(srcdoc.includes('&lt;img'), 'img not escaped in body');
        assert.ok(srcdoc.includes('&lt;svg'), 'svg not escaped in org');
        assert.ok(!srcdoc.includes('<script>'), 'raw script tag present');
        assert.ok(!srcdoc.includes('<img src=x'), 'raw image tag present');
        assert.ok(!srcdoc.includes('<svg onload'), 'raw svg tag present');
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });

    await test('paper/margin/table inputs are clamped', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        await p.fill('#printMargins', '999');
        await p.fill('#docRows', '999');
        await p.fill('#docCols', '999');
        await p.click('#printUpdate');
        const doc = await p.evaluate(() => window.MediaPackPrint.getDoc());
        assert.strictEqual(doc.margins, 40);
        assert.strictEqual(doc.rows, 40);
        assert.strictEqual(doc.cols, 12);
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });

    await test('print document persists locally and reloads', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        const title = 'بطاقة تقرير 2026';
        const body = 'نص محفوظ محلياً دون خادم.';
        await p.fill('#docTitle', title);
        await p.fill('#docBody', body);
        await p.click('#printSave');
        await p.waitForFunction(() => document.getElementById('toast')?.textContent.includes('تم حفظ المستند'), null, { timeout: 8000 });
        await p.reload({ waitUntil: 'networkidle' });
        await p.waitForFunction(() => document.getElementById('boot')?.classList.contains('hide'), null, { timeout: 25000 });
        await p.click('[data-tab="print"]');
        await p.waitForTimeout(700);
        const doc = await p.evaluate(() => window.MediaPackPrint.getDoc());
        assert.strictEqual(doc.title, title);
        assert.strictEqual(doc.body, body);
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });

    await test('print modal opens, uses current document, and closes', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        const title = 'معاينة قبل الطباعة';
        await p.fill('#docTitle', title);
        await p.click('#printUpdate');
        await p.click('#printPdf');
        await p.waitForSelector('#printDocModalFrame', { timeout: 5000 });
        const srcdoc = await p.evaluate(() => document.getElementById('printDocModalFrame').srcdoc || '');
        assert.ok(srcdoc.includes(title), 'modal does not use current title');
        await p.click('#printDocClose');
        await p.waitForFunction(() => !document.querySelector('#printDocModalFrame'), null, { timeout: 5000 });
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });
    await test('print modal builds landscape A4 and invokes print', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        await p.fill('#docTitle', 'بطاقة RC');
        await p.fill('#docBody', 'نص للطباعة من فحص RC.');
        await p.selectOption('#printSize', 'landscape');
        await p.click('#printUpdate');
        await p.click('#printPdf');
        console.log('DBG print modal opened');
        await p.waitForSelector('#printDocModalFrame', { timeout: 5000 });
        console.log('DBG print iframe present');
        console.log('DBG print ready', await p.evaluate(() => {
          const frame = document.querySelector('#printDocModalFrame');
          return {
            ready: frame?.contentDocument?.readyState || null,
            doc: !!frame?.contentDocument,
            srcdocLen: (frame?.srcdoc || '').length
          };
        }));
        await p.waitForTimeout(1200);
        const info = await p.evaluate(() => {
          const frame = document.querySelector('#printDocModalFrame');
          const ready = frame?.contentDocument?.readyState || null;
          Object.defineProperty(frame.contentWindow, 'print', {
            configurable: true,
            value: () => { frame.contentWindow.__printCalled = true; }
          });
          return {
            ready,
            srcdoc: frame.srcdoc || '',
            title: document.getElementById('docTitle')?.value || ''
          };
        });
        console.log('DBG print override', info.ready, info.srcdoc.length);
        assert(/@page\s*\{size:\s*297mm 210mm/.test(info.srcdoc), 'landscape page size missing');
        assert(info.srcdoc.includes('بطاقة RC'), 'modal does not use current title');
        assert(info.srcdoc.includes('نص للطباعة'), 'modal does not use current body');
        await p.click('#printDocDo');
        console.log('DBG print clicked', await p.evaluate(() => {
          const frame = document.querySelector('#printDocModalFrame');
          return {
            called: frame?.contentWindow?.__printCalled === true,
            printType: typeof frame?.contentWindow?.print
          };
        }));
        await p.waitForFunction(() => document.querySelector('#printDocModalFrame')?.contentWindow?.__printCalled === true, null, { timeout: 5000 });
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });
  } finally {
    const passed = results.filter((r) => r.status === 'pass').length;
    const failed = results.filter((r) => r.status === 'fail');
    fs.writeFileSync(path.join(OUT, 'V4.6.json'), JSON.stringify({ results, passed, failed: failed.length }, null, 2));
    console.log(`\nV4.6 suite: ${passed}/${results.length} passed`);
    if (failed.length) for (const f of failed) console.log(`FAIL ${f.name}: ${f.error}`);
    await browser.close();
    process.exit(failed.length ? 1 : 0);
  }
}

main();