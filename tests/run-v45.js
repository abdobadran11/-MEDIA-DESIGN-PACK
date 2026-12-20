#!/usr/bin/env node
/**
 * MEDIA STUDIO OS — V4.5 video studio suite (synthetic data only).
 * Covers invalid-video rejection, valid metadata/preview, trim guard, and target/bitrate scaling.
 *
 * Run: NODE_PATH=tests/node_modules node tests/run-v45.js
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
  await p.click('[data-tab="video"]');
  await p.waitForTimeout(350);
}

async function makeVideo(p, w, h, ms = 500) {
  const data = await p.evaluate(async ({ w, h, ms }) => {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    const x = c.getContext('2d');
    const stream = c.captureStream(10);
    const types = ['video/webm;codecs=vp9', 'video/webm'];
    const mime = types.find((t) => MediaRecorder.isTypeSupported(t)) || '';
    const rec = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 800000 });
    const chunks = [];
    rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
    const done = new Promise((r) => { rec.onstop = r; });
    rec.start();
    const t0 = performance.now();
    await new Promise((res) => {
      function f() {
        x.fillStyle = '#061344'; x.fillRect(0, 0, w, h);
        x.fillStyle = '#c9a54a'; x.fillRect(20, 20, w - 40, h - 40);
        if (performance.now() - t0 < ms) requestAnimationFrame(f); else res();
      }
      requestAnimationFrame(f);
    });
    rec.stop();
    await done;
    const blob = new Blob(chunks, { type: rec.mimeType || 'video/webm' });
    const arr = Array.from(new Uint8Array(await blob.arrayBuffer()));
    return { b64: arr.map((n) => n.toString(16).padStart(2, '0')).join(''), type: blob.type };
  }, { w, h, ms });
  return Buffer.from(data.b64, 'hex');
}

async function loadVideo(p, w, h, ms = 500) {
  const buf = await makeVideo(p, w, h, ms);
  await p.setInputFiles('#vidFile', [{ name: 'tiny.webm', mimeType: 'video/webm', buffer: buf }]);
  await p.waitForFunction(({ w, h }) => {
    const s = window.MediaPackVideo.getState();
    return s.width === w && s.height === h && s.duration > 0;
  }, { w, h }, { timeout: 40000 });
  await p.waitForTimeout(300);
}

async function main() {
  browser = await browserPromise;
  try {
    await test('invalid video is rejected and export stays blocked', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        await p.setInputFiles('#vidFile', [{ name: 'fake.mp4', mimeType: 'video/mp4', buffer: Buffer.from('not a video') }]);
        await p.waitForFunction(() => document.getElementById('vidStatus').textContent.includes('تعذر قراءة'), null, { timeout: 12000 });
        const state = await p.evaluate(() => {
          const s = window.MediaPackVideo.getState();
          return { duration: s.duration, width: s.width, height: s.height, file: !!s.file };
        });
        assert.strictEqual(state.duration, 0);
        assert.strictEqual(state.width, 0);
        assert.strictEqual(state.height, 0);
        assert.strictEqual(state.file, false);
        await p.click('#vidExport');
        await p.waitForFunction(() => (document.getElementById('toast')?.textContent || '').includes('اختر فيديو'), null, { timeout: 5000 });
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });

    await test('valid video loads metadata and preview completes', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        await loadVideo(p, 1280, 720, 500);
        const meta = await p.textContent('#vidMeta');
        assert.ok(meta.includes('1280×720'), `unexpected meta: ${meta}`);
        await p.fill('#vidIntro', '0');
        await p.fill('#vidOutro', '0');
        await p.fill('#vidStart', '0');
        await p.fill('#vidEnd', '0.4');
        await p.click('#vidPreview');
        await p.waitForFunction(() => document.getElementById('vidStatus').textContent.includes('انتهت المعاينة'), null, { timeout: 30000 });
        const state = await p.evaluate(() => ({ active: window.MediaPackVideo.getState().active }));
        assert.strictEqual(state.active, false);
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });

    await test('zero-length trim blocks export and downloads nothing', async () => {
      const { ctx, p, errors } = await newPage();
      let download = false;
      try {
        await open(p);
        p.on('download', () => { download = true; });
        await loadVideo(p, 640, 360, 500);
        await p.fill('#vidStart', '0.2');
        await p.fill('#vidEnd', '0.2');
        await p.click('#vidExport');
        await p.waitForFunction(() => document.getElementById('vidStatus').textContent.includes('مدة القص'), null, { timeout: 8000 });
        await p.waitForTimeout(800);
        assert.strictEqual(download, false, 'export downloaded despite invalid trim');
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });

    await test('target size and bitrate follow quality settings', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        await loadVideo(p, 1280, 720, 500);
        const cases = [];
        for (const q of ['high', 'medium', 'low']) {
          await p.selectOption('#vidQuality', q);
          const r = await p.evaluate(() => ({
            size: window.MediaPackVideo.targetSize(),
            bitrate: window.MediaPackVideo.bitrate()
          }));
          cases.push({ q, ...r });
        }
        assert.deepStrictEqual(cases.map((c) => [c.size.w, c.size.h]), [[1280, 720], [1280, 720], [853, 480]]);
        assert.deepStrictEqual(cases.map((c) => c.bitrate), [8000000, 4500000, 2200000]);
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });
    await test('full video export produces a playable file', async () => {
      const { ctx, p, errors } = await newPage();
      const out = path.join(OUT, 'V4.5-full-export.webm');
      try {
        await open(p);
        await loadVideo(p, 640, 360, 800);
        const duration = await p.evaluate(() => window.MediaPackVideo.getState().duration);
        await p.fill('#vidIntro', '0');
        await p.fill('#vidOutro', '0');
        await p.fill('#vidStart', '0');
        await p.fill('#vidEnd', String(duration));
        const [download] = await Promise.all([
          p.waitForEvent('download', { timeout: 30000 }),
          p.click('#vidExport')
        ]);
        await download.saveAs(out);
        const buf = fs.readFileSync(out);
        assert.ok(buf.length > 4000, `export too small: ${buf.length}`);
        const isWebM = buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3;
        const isMp4 = buf.toString('ascii', 4, 8) === 'ftyp';
        assert.ok(isWebM || isMp4, 'export is not a known video container');
        const playable = await p.evaluate(async (b64) => {
          const bin = atob(b64);
          const bytes = new Uint8Array(bin.length);
          for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
          const url = URL.createObjectURL(new Blob([bytes], { type: 'video/webm' }));
          const v = document.createElement('video');
          v.src = url;
          await new Promise((resolve, reject) => {
            v.onloadedmetadata = resolve;
            v.onerror = () => reject(new Error('video metadata failed'));
          });
          const result = { duration: v.duration, width: v.videoWidth, height: v.videoHeight };
          URL.revokeObjectURL(url);
          return result;
        }, buf.toString('base64'));
        assert(playable.duration > 0.5, `video not playable: ${JSON.stringify(playable)}`);
        assert(playable.width > 0 && playable.height > 0, 'video dimensions missing');
        const status = await p.textContent('#vidStatus');
        assert(/تم التصدير/.test(status), status);
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        fs.rmSync(out, { force: true });
        await ctx.close();
      }
    });
  } finally {
    const passed = results.filter((r) => r.status === 'pass').length;
    const failed = results.filter((r) => r.status === 'fail');
    fs.writeFileSync(path.join(OUT, 'V4.5.json'), JSON.stringify({ results, passed, failed: failed.length }, null, 2));
    console.log(`\nV4.5 suite: ${passed}/${results.length} passed`);
    if (failed.length) for (const f of failed) console.log(`FAIL ${f.name}: ${f.error}`);
    await browser.close();
    process.exit(failed.length ? 1 : 0);
  }
}

main();