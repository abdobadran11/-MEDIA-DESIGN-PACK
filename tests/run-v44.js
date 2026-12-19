#!/usr/bin/env node
/**
 * MEDIA STUDIO OS — V4.4 image studio suite (synthetic data only).
 * Covers batch settings/ZIP, combine with mixed aspect ratios, export dimensions/format,
 * invalid-file rejection, and the image-count cap.
 *
 * Run: NODE_PATH=tests/node_modules node tests/run-v44.js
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
  await p.click('[data-tab="images"]');
  await p.waitForTimeout(350);
}

async function png(p, w, h, marker) {
  const dataUrl = await p.evaluate(({ w, h, marker }) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#1d4ed8'; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#c9a54a';
    ctx.fillRect(Math.floor(w * 0.2), Math.floor(h * 0.2), Math.floor(w * 0.6), Math.floor(h * 0.6));
    ctx.fillStyle = '#061344';
    ctx.font = `${Math.max(12, Math.floor(Math.min(w, h) / 8))}px sans-serif`;
    ctx.fillText(marker, 12, Math.floor(h * 0.85));
    return c.toDataURL('image/png');
  }, { w, h, marker });
  return Buffer.from(dataUrl.split(',')[1], 'base64');
}

async function addImages(p, files, expected) {
  await p.setInputFiles('#imgFiles', files);
  await p.waitForFunction((n) => document.querySelectorAll('#imgList .thumb-item').length === n, expected, { timeout: 10000 });
  await p.waitForTimeout(250);
}

async function main() {
  browser = await browserPromise;
  try {
    await test('batch applies current frame/watermark to every image and ZIPs valid entries', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        const a = await png(p, 200, 120, 'batch-a');
        const b = await png(p, 100, 100, 'batch-b');
        await addImages(p, [
          { name: 'a.png', mimeType: 'image/png', buffer: a },
          { name: 'b.png', mimeType: 'image/png', buffer: b }
        ], 2);

        await p.click('#imgFrame');
        await p.selectOption('#fPreset', 'border');
        await p.fill('#fWidth', '20');
        await p.fill('#fPadding', '10');
        await p.fill('#fPaddingB', '0');
        await p.fill('#fColor', '#061344');
        await p.click('#fApply');
        await p.click('#imgWatermark');
        await p.fill('#wmText', 'V44');
        await p.click('#wmApply');

        const out = await p.evaluate(async () => {
          const entries = await window.MediaPackImage.buildBatch({ applyAll: true, format: 'image/png', quality: 0.9, maxDim: 2400 });
          const zipBlob = await window.MediaPackZip.createZip(entries);
          const list = await window.MediaPackZip.readZip(new Uint8Array(await zipBlob.arrayBuffer()));
          const decoded = await Promise.all(entries.map(async (e) => {
            const bmp = await createImageBitmap(e.data);
            const meta = { width: bmp.width, height: bmp.height };
            bmp.close();
            return meta;
          }));
          return { entries: entries.length, decoded, names: list.map((e) => e.name) };
        });
        assert.strictEqual(out.entries, 2);
        assert.strictEqual(out.decoded.length, 2);
        assert.deepStrictEqual(out.decoded.map((d) => [d.width, d.height]), [[160, 160], [160, 160]]);
        assert.deepStrictEqual(out.names, ['image_001_160x160.png', 'image_002_160x160.png']);
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });

    await test('combine keeps mixed aspect ratios without stretching', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        await addImages(p, [
          { name: 'wide.png', mimeType: 'image/png', buffer: await png(p, 200, 120, 'wide') },
          { name: 'tall.png', mimeType: 'image/png', buffer: await png(p, 120, 200, 'tall') }
        ], 2);
        await p.click('#imgCombine');
        await p.waitForFunction(() => window.MediaPackImage.images.length === 3, null, { timeout: 10000 });
        const dims = await p.evaluate(() => {
          const img = window.MediaPackImage.images[window.MediaPackImage.images.length - 1];
          return { width: img.bmp.width, height: img.bmp.height, name: img.name };
        });
        assert.strictEqual(dims.width, 472, `unexpected combined width ${dims.width}`);
        assert.strictEqual(dims.height, 248, `unexpected combined height ${dims.height}`);
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });

    await test('single export honors resize, format, quality and max dimension', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        await addImages(p, [{ name: 'export.png', mimeType: 'image/png', buffer: await png(p, 200, 120, 'export') }], 1);
        await p.click('#imgResize');
        await p.fill('#rsW', '100');
        await p.fill('#rsH', '80');
        await p.click('#rsApply');
        await p.selectOption('#imgFormat', 'image/jpeg');
        await p.fill('#imgQuality', '0.8');
        await p.fill('#imgMaxDim', '500');
        const out = await p.evaluate(async () => {
          const o = await window.MediaPackImage.buildExport(window.MediaPackImage.getCurrent(), {
            format: 'image/jpeg', quality: 0.8, maxDim: 500
          });
          const buf = new Uint8Array(await o.blob.arrayBuffer());
          return { width: o.width, height: o.height, ext: o.ext, name: o.name, type: o.blob.type, bytes: buf.length };
        });
        assert.strictEqual(out.width, 100);
        assert.strictEqual(out.height, 80);
        assert.strictEqual(out.ext, 'jpg');
        assert.ok(out.name.endsWith('_100x80.jpg'));
        assert.ok(out.type.includes('jpeg'));
        assert.ok(out.bytes > 0);
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });

    await test('invalid image is rejected with feedback and valid image stays', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        const good = await png(p, 80, 60, 'valid');
        await addImages(p, [{ name: 'good.png', mimeType: 'image/png', buffer: good }], 1);
        await p.setInputFiles('#imgFiles', [
          { name: 'good.png', mimeType: 'image/png', buffer: good },
          { name: 'bad.png', mimeType: 'image/png', buffer: Buffer.from('definitely not a png') }
        ]);
        await p.waitForFunction(() => document.querySelectorAll('#imgList .thumb-item').length === 2, null, { timeout: 10000 });
        const toast = await p.textContent('#toast');
        assert.ok(toast.includes('تجاهل 1'), `unexpected toast: ${toast}`);
        assert.ok(toast.includes('غير صالحة'), `unexpected toast: ${toast}`);
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });

    await test('image-count cap is enforced before decoding', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        const one = await png(p, 24, 24, 'cap');
        const files = Array.from({ length: 201 }, (_, i) => ({ name: `f${i}.png`, mimeType: 'image/png', buffer: one }));
        await p.setInputFiles('#imgFiles', files);
        await p.waitForFunction(() => !document.getElementById('toast')?.classList.contains('hide'), null, { timeout: 10000 });
        const state = await p.evaluate(() => ({
          thumbs: document.querySelectorAll('#imgList .thumb-item').length,
          images: window.MediaPackImage.images.length,
          toast: document.getElementById('toast')?.textContent || ''
        }));
        assert.strictEqual(state.thumbs, 0);
        assert.strictEqual(state.images, 0);
        assert.ok(state.toast.includes('يتجاوز'), `unexpected toast: ${state.toast}`);
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });
  } finally {
    const passed = results.filter((r) => r.status === 'pass').length;
    const failed = results.filter((r) => r.status === 'fail');
    fs.writeFileSync(path.join(OUT, 'V4.4.json'), JSON.stringify({ results, passed, failed: failed.length }, null, 2));
    console.log(`\nV4.4 suite: ${passed}/${results.length} passed`);
    if (failed.length) for (const f of failed) console.log(`FAIL ${f.name}: ${f.error}`);
    await browser.close();
    process.exit(failed.length ? 1 : 0);
  }
}

main();