#!/usr/bin/env node
/**
 * MEDIA STUDIO OS — V4.1 regression/security suite (synthetic data only).
 *
 * Prerequisites:
 *   1. Serve the repository root over HTTP (file:// lacks SW/OPFS behavior):
 *        python3 -m http.server 8765
 *   2. Playwright 1.55 (or compatible) available, e.g. npm install in tests/.
 *
 * Run:
 *   node tests/run-v41.js
 *
 * The suite uses the app's own templates and a synthetic 900×600 fixture.
 * It does not read, upload, or commit user media/projects.
 */
'use strict';

const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');

const BASE_URL = process.env.BASE_URL || 'http://127.0.0.1:8765/studio/index.html';
const FIXTURE = path.join(__dirname, 'fixtures', 'photo.png');
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'mediastudio-v41-'));
const results = [];
const chromiumPath = process.env.CHROMIUM_PATH || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : null);
const browserPromise = chromium.launch({
  ...(chromiumPath ? { executablePath: chromiumPath } : {}),
  args: ['--no-sandbox']
});
let browser;

function record(name, status, extra = {}) {
  results.push({ name, status, ...extra });
}

async function test(name, fn) {
  const t0 = Date.now();
  try {
    await fn();
    record(name, 'pass', { ms: Date.now() - t0 });
    console.log(`PASS ${name}`);
  } catch (err) {
    record(name, 'fail', { ms: Date.now() - t0, error: err.message });
    console.log(`FAIL ${name}: ${err.message}`);
  }
}

async function newPage(contextOptions = {}) {
  const { initScript, ...rest } = contextOptions;
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true, ...rest });
  if (initScript) await ctx.addInitScript(initScript);
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  return { ctx, p, errors };
}

async function open(p) {
  await p.goto(BASE_URL, { waitUntil: 'networkidle' });
  await p.waitForTimeout(1600);
}

async function importData(p, data, filename = 'test.mediapack') {
  await p.evaluate(async ({ data, filename }) => {
    const file = new File([data], filename, { type: 'application/zip' });
    const dt = new DataTransfer();
    dt.items.add(file);
    const input = document.getElementById('importFile');
    input.files = dt.files;
    input.dispatchEvent(new Event('change', { bubbles: true }));
  }, { data, filename });
  await p.waitForTimeout(3200);
}

async function importPath(p, filePath) {
  await p.setInputFiles('#importFile', filePath);
  await p.waitForTimeout(3200);
}

async function exportDownload(p, selector, outName) {
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click(selector)]);
  const file = path.join(OUT, outName);
  await dl.saveAs(file);
  return file;
}

function uint8(buffer) {
  return new Uint8Array(buffer);
}

(async () => {
  browser = await browserPromise;
  // ---------------------------------------------------------------- branding/identity
  await test('V4.1 branding + multi-identity persistence/switch/import-no-overwrite', async () => {
    const { ctx, p, errors } = await newPage();
    try {
      await open(p);
      const manifest = await p.evaluate(async () => JSON.parse(await (await fetch('manifest.webmanifest')).text()));
      assert(manifest.name.includes('MEDIA STUDIO OS') && manifest.name.includes('BADRAN TECH'));
      assert.strictEqual(manifest.short_name, 'MEDIA STUDIO OS');
      assert((await p.innerText('.brand')).includes('MEDIA STUDIO OS'));
      assert((await p.innerText('.brand')).includes('BADRAN TECH'));

      await p.click('#tabs button[data-tab="identity"]');
      await p.waitForTimeout(500);
      assert.strictEqual(await p.locator('#identitySelect option').count(), 1);
      assert((await p.innerText('.app-card')).includes('MEDIA STUDIO OS'));
      assert((await p.innerText('.app-card')).includes('BADRAN TECH'));

      await p.click('#identityNew');
      await p.waitForTimeout(400);
      assert.strictEqual(await p.locator('#identitySelect option').count(), 2);
      await p.fill('#identityOrgName', 'خطت BADRAN');
      await p.fill('#identityPrimary', '#b00020');
      await p.click('#identityApply');
      await p.waitForTimeout(400);

      await p.reload({ waitUntil: 'networkidle' });
      await p.waitForTimeout(1400);
      await p.click('#tabs button[data-tab="identity"]');
      await p.waitForTimeout(500);
      assert.strictEqual(await p.locator('#identitySelect option').count(), 2);
      assert.strictEqual(await p.inputValue('#identityOrgName'), 'خطت BADRAN');
      const ids = await p.evaluate(() => ({
        app: window.MediaPackIdentity.getApp().name,
        active: window.MediaPackIdentity.get().name,
        list: window.MediaPackIdentity.list().map((i) => i.name)
      }));
      assert.strictEqual(ids.app, 'MEDIA STUDIO OS');
      assert(ids.list.includes('BADRAN TECH') && ids.list.includes('خطت BADRAN'));
      assert(!ids.list.includes('MEDIA STUDIO OS'), 'app identity leaked into organization list');

      // import the same identity -> new copy, never overwrite
      const pack = await exportDownload(p, '#identityExport', 'identity.json');
      await p.setInputFiles('#identityImportFile', pack);
      await p.waitForTimeout(1200);
      assert.strictEqual(await p.locator('#identitySelect option').count(), 3);

      // switch back to the original identity and verify persistence
      const firstVal = await p.locator('#identitySelect option').first().getAttribute('value');
      await p.selectOption('#identitySelect', firstVal);
      await p.click('#identitySwitch');
      await p.waitForTimeout(400);
      assert.strictEqual(await p.inputValue('#identityOrgName'), 'BADRAN TECH');
      await p.reload({ waitUntil: 'networkidle' });
      await p.waitForTimeout(1400);
      await p.click('#tabs button[data-tab="identity"]');
      await p.waitForTimeout(500);
      assert.strictEqual(await p.inputValue('#identityOrgName'), 'BADRAN TECH');
      assert.strictEqual(errors.length, 0, errors.join('|'));
    } finally {
      await ctx.close();
    }
  });

  // ---------------------------------------------------------------- dimensions/reset/undo
  await test('V4.1 dimensions label, reset undo/redo sync', async () => {
    const { ctx, p, errors } = await newPage();
    try {
      await open(p);
      await p.locator('#catalogGrid .card button.primary').first().click();
      await p.waitForTimeout(1200);
      assert((await p.innerText('#dimensions')).startsWith('2480 × 3508'));
      await p.click('#sizeBtn');
      await p.fill('#sizeW', '1080');
      await p.fill('#sizeH', '1350');
      await p.click('#sizeApply');
      await p.waitForTimeout(700);
      assert((await p.innerText('#dimensions')).startsWith('1080 × 1350'));
      await p.click('#reset');
      await p.waitForTimeout(700);
      assert((await p.innerText('#dimensions')).startsWith('2480 × 3508'));
      assert(!(await p.$eval('#undo', (el) => el.disabled)), 'undo disabled after reset (history was wiped)');
      await p.click('#undo');
      await p.waitForTimeout(500);
      assert((await p.innerText('#dimensions')).includes('1080 × 1350'));
      await p.click('#redo');
      await p.waitForTimeout(500);
      assert((await p.innerText('#dimensions')).startsWith('2480 × 3508'));
      assert.strictEqual(errors.length, 0, errors.join('|'));
    } finally {
      await ctx.close();
    }
  });

  // ---------------------------------------------------------------- duplicate project id
  await test('V4.1 import with existing project id creates a protected copy', async () => {
    const { ctx, p, errors } = await newPage();
    try {
      await open(p);
      await p.locator('#catalogGrid .card button.primary').first().click();
      await p.waitForTimeout(1200);
      await p.locator('#layers .layer').first().click();
      const unique = 'نص أصلي يجب حفظه V41';
      await p.fill('#textValue', unique);
      await p.waitForTimeout(300);
      await p.click('#saveProject');
      await p.waitForTimeout(1000);
      const oldId = await p.evaluate(() => window.MediaPackStorage.loadMeta('lastProject'));
      assert(oldId);

      const pack = await exportDownload(p, '#exportFull', 'same-id.mediapack');
      await importPath(p, pack);
      await p.waitForTimeout(1200);

      const info = await p.evaluate(async (oldId) => {
        const ST = window.MediaPackStorage;
        const all = await ST.listProjects();
        const old = await ST.getProject(oldId);
        const neu = all.filter((x) => x.id !== oldId);
        return {
          count: all.length,
          oldHasText: (old?.svg || '').includes('نص أصلي يجب حفظه V41'),
          newCount: neu.length,
          newNames: neu.map((x) => x.name),
          newIds: neu.map((x) => x.id)
        };
      }, oldId);
      assert(info.count >= 2);
      assert(info.oldHasText, 'original project was modified/overwritten');
      assert(info.newCount >= 1);
      assert(info.newIds.every((id) => id !== oldId));
      assert(info.newNames.some((n) => n.includes('(استيراد)')));
      assert.strictEqual(errors.length, 0, errors.join('|'));
    } finally {
      await ctx.close();
    }
  });

  // ---------------------------------------------------------------- light relink
  await test('V4.1 light import placeholders + relink preserves media id/save', async () => {
    const { ctx, p, errors } = await newPage();
    try {
      await open(p);
      await p.locator('#catalogGrid .card button.primary').first().click();
      await p.waitForTimeout(1200);
      await p.evaluate(() => { document.getElementById('file').value = ''; });
      await p.setInputFiles('#file', FIXTURE);
      await p.waitForTimeout(1500);
      const light = await exportDownload(p, '#exportLight', 'relink-light.mediapack');
      await importPath(p, light);
      await p.waitForTimeout(1000);

      assert.strictEqual(await p.locator('#preview g[data-missing-id]').count(), 1);
      const slot = await p.evaluate(() => {
        const g = document.querySelector('#preview g[data-missing-id]');
        return { id: g?.dataset.missingId, file: g?.dataset.missingFile };
      });
      assert(slot.id, 'light placeholder lost its manifest media id');
      assert(slot.file, 'light placeholder lost its source file');

      await p.setInputFiles('#relinkInput', FIXTURE);
      await p.waitForTimeout(2500);
      assert.strictEqual(await p.locator('#preview g[data-missing-id]').count(), 0);
      const state = await p.evaluate(() => {
        const proj = window.MediaPackEditor.getProject();
        return {
          mediaCount: (proj.media || []).length,
          mediaId: proj.media?.[0]?.id,
          refs: [...document.querySelectorAll('#preview image')].map((i) => i.getAttribute('href')).filter((h) => h && h.startsWith('media:')),
          status: document.getElementById('saveStatus')?.textContent || ''
        };
      });
      assert.strictEqual(state.mediaCount, 1);
      assert.strictEqual(state.mediaId, slot.id, 'relink did not reuse the placeholder media id');
      assert(state.refs.includes(`media:${slot.id}`));
      assert(/saved|تم الحفظ/.test(state.status), 'relinked project was not saved');
      assert.strictEqual(errors.length, 0, errors.join('|'));
    } finally {
      await ctx.close();
    }
  });

  // ---------------------------------------------------------------- storage failure/quota warning
  await test('V4.1 save failure preserves project + storage near-full warning', async () => {
    const { ctx, p, errors } = await newPage();
    try {
      await open(p);
      await p.locator('#catalogGrid .card button.primary').first().click();
      await p.waitForTimeout(1200);
      await p.locator('#layers .layer').first().click();
      await p.fill('#textValue', 'نص قبل فشل الحفظ');
      await p.waitForTimeout(300);
      await p.click('#saveProject');
      await p.waitForTimeout(1000);
      const id = await p.evaluate(() => window.MediaPackStorage.loadMeta('lastProject'));

      await p.evaluate(async () => {
        const ST = window.MediaPackStorage;
        window.__origSave = ST.saveProject;
        ST.saveProject = async () => {
          const e = new Error('QuotaExceededError');
          e.name = 'QuotaExceededError';
          throw e;
        };
      });
      await p.fill('#textValue', 'نص جديد يجب ألا يُحفظ');
      await p.click('#saveProject');
      await p.waitForTimeout(1200);
      assert((await p.innerText('#saveStatus')).includes('ممتلئة'), 'failure was not reported as storage full');
      const preserved = await p.evaluate(async (id) => {
        const ST = window.MediaPackStorage;
        const proj = await ST.getProject(id);
        return {
          hasOld: (proj?.svg || '').includes('نص قبل فشل الحفظ'),
          hasNew: (proj?.svg || '').includes('نص جديد يجب ألا يُحفظ')
        };
      }, id);
      assert(preserved.hasOld && !preserved.hasNew, 'failed save altered the stored project');
      await p.evaluate(() => { window.MediaPackStorage.saveProject = window.__origSave; });

      await p.evaluate(() => {
        navigator.storage.estimate = async () => ({ usage: 950, quota: 1000 });
      });
      await p.click('#btnStorage');
      await p.waitForTimeout(400);
      await p.click('#refreshStorage');
      await p.waitForTimeout(600);
      const banner = await p.innerText('#storageBanner');
      assert(banner.includes('قريبة') || banner.includes('ممتلئة'), 'near-full banner missing: ' + banner);
      assert.strictEqual(errors.length, 0, errors.join('|'));
    } finally {
      await ctx.close();
    }
  });

  // ---------------------------------------------------------------- SW isolation/scope
  await test('V4.1 service worker scope + cache isolation from other origin apps', async () => {
    const { ctx, p, errors } = await newPage({
      initScript: async () => {
        try {
          const c = await caches.open('other-app-cache');
          await c.put('https://example.com/other', new Response('other-site'));
        } catch (_) { /* ignore */ }
      }
    });
    try {
      await open(p);
      const info = await p.evaluate(async () => {
        const reg = await navigator.serviceWorker.getRegistration('/studio/');
        const keys = await caches.keys();
        return {
          scope: reg?.scope || null,
          keys,
          otherKept: keys.includes('other-app-cache'),
          appKeys: keys.filter((k) => k.startsWith('media-studio-os-'))
        };
      });
      assert(info.scope && info.scope.includes('/studio/'), 'SW scope is not the app directory');
      assert(info.otherKept, 'SW deleted another app cache on the same origin');
      assert(info.appKeys.length >= 1, 'app cache was not created');
      assert.strictEqual(errors.length, 0, errors.join('|'));
    } finally {
      await ctx.close();
    }
  });

  // ---------------------------------------------------------------- zip traversal
  await test('V4.1 zip traversal entry rejected without creating a project', async () => {
    const { ctx, p, errors } = await newPage();
    try {
      await open(p);
      await p.locator('#catalogGrid .card button.primary').first().click();
      await p.waitForTimeout(900);
      const before = await p.evaluate(() => window.MediaPackStorage.listProjects().then((x) => x.length));
      const traversal = await p.evaluate(async () => {
        const manifest = {
          format: 'mediapack', version: 1, name: 'traversal', id: 'proj_traversal',
          template: { width: 1080, height: 1350 }, media: [], createdAt: new Date().toISOString()
        };
        const blob = await MediaPackZip.createZip([
          { path: 'manifest.json', data: JSON.stringify(manifest) },
          { path: '../evil.png', data: new Uint8Array([1, 2, 3]) }
        ]);
        return new Uint8Array(await blob.arrayBuffer());
      });
      await importData(p, traversal);
      const after = await p.evaluate(() => window.MediaPackStorage.listProjects().then((x) => x.length));
      assert.strictEqual(after, before, 'traversal zip created a project');
      const toast = await p.evaluate(() => document.querySelector('.toast')?.textContent || '');
      assert(/غير آمن|ZIP|zip/i.test(toast), 'traversal rejection was not explained: ' + toast);
      assert.strictEqual(errors.length, 0, errors.join('|'));
    } finally {
      await ctx.close();
    }
  });

  // ---------------------------------------------------------------- SVG script/external rejection
  await test('V4.1 SVG script/external pack refused without execution', async () => {
    const { ctx, p, errors } = await newPage();
    try {
      await open(p);
      await p.locator('#catalogGrid .card button.primary').first().click();
      await p.waitForTimeout(1000);
      const base = await exportDownload(p, '#exportFull', 'sanitize-base.mediapack');
      const buf = new Uint8Array(fs.readFileSync(base));
      const idBefore = await p.evaluate(() => window.MediaPackStorage.loadMeta('lastProject'));
      const evil = await p.evaluate(async (b) => {
        const entries = await MediaPackZip.readZip(b);
        const doc = entries.find((e) => e.name === 'document.svg');
        let text = new TextDecoder().decode(doc.data);
        text = text.replace(/<\/svg>/i, '<script>window.__pwned = 1;</script><image href="https://evil.example/x.png"></image></svg>');
        const out = entries.map((e) => ({
          path: e.name,
          data: e.name === 'document.svg' ? new TextEncoder().encode(text) : e.data
        }));
        const blob = await MediaPackZip.createZip(out);
        return new Uint8Array(await blob.arrayBuffer());
      }, buf);
      await importData(p, evil);
      const idAfter = await p.evaluate(() => window.MediaPackStorage.loadMeta('lastProject'));
      assert.strictEqual(idAfter, idBefore, 'malicious pack was accepted');
      const toast = await p.evaluate(() => document.querySelector('.toast')?.textContent || '');
      assert(/سكربت|أمان|script/i.test(toast), 'malicious import was not refused: ' + toast);
      const state = await p.evaluate(() => {
        const svg = window.MediaPackEditor.getProject()?.svg || '';
        return {
          hasScript: /<script/i.test(svg),
          hasExternal: /href=["']https?:\/\/evil/i.test(svg),
          pwned: window.__pwned
        };
      });
      assert(!state.hasScript && !state.hasExternal && state.pwned === undefined);
      assert.strictEqual(errors.length, 0, errors.join('|'));
    } finally {
      await ctx.close();
    }
  });

  // ---------------------------------------------------------------- export/import limits + bomb + decompression cap
  await test('V4.1 export/import limits, zip bomb and decompression cap', async () => {
    const { ctx, p, errors } = await newPage();
    try {
      await open(p);
      await p.locator('#catalogGrid .card button.primary').first().click();
      await p.waitForTimeout(900);

      const exportLimit = await p.evaluate(async () => {
        const fake = {
          svg: '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"><rect width="10" height="10"/></svg>',
          media: Array.from({ length: 201 }, (_, i) => ({ id: 'm' + i, name: 'm' + i, type: 'image/png', size: 10 }))
        };
        try {
          await MediaPackMediapack.exportMediapack(fake, { full: true, getMediaBlob: async () => new Blob(['x']) });
          return { ok: true };
        } catch (e) {
          return { ok: false, message: e.message };
        }
      });
      assert(!exportLimit.ok && /عدد الوسائط|حد/.test(exportLimit.message), 'export media limit not enforced');

      const limitsBase = await exportDownload(p, '#exportFull', 'limits-base.mediapack');
      const huge = await p.evaluate(async (b) => {
        const entries = await MediaPackZip.readZip(b);
        const me = entries.find((e) => e.name === 'manifest.json');
        const manifest = JSON.parse(new TextDecoder().decode(me.data));
        manifest.media = [{
          id: 'huge', file: 'media/huge.png', bytes: 400 * 1024 * 1024,
          name: 'huge', type: 'image/png', width: 1, height: 1
        }];
        const tiny = Uint8Array.from(
          atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl2n1kAAAAASUVORK5CYII='),
          (c) => c.charCodeAt(0)
        );
        const out = entries.map((e) => ({
          path: e.name,
          data: e.name === 'manifest.json' ? new TextEncoder().encode(JSON.stringify(manifest)) : e.data
        }));
        out.push({ path: 'media/huge.png', data: tiny });
        const blob = await MediaPackZip.createZip(out);
        return new Uint8Array(await blob.arrayBuffer());
      }, new Uint8Array(fs.readFileSync(limitsBase)));
      await importData(p, huge);
      const toast = await p.evaluate(() => document.querySelector('.toast')?.textContent || '');
      assert(/معلن|حد/.test(toast), 'declared media limit not enforced: ' + toast);

      const bomb = await p.evaluate(async () => {
        const zeros = new Uint8Array(300 * 1024);
        const blob = await MediaPackZip.createZip([{ path: 'media/big.bin', data: zeros }]);
        try {
          await MediaPackZip.readZip(new Uint8Array(await blob.arrayBuffer()));
          return { ok: true };
        } catch (e) {
          return { ok: false, message: e.message };
        }
      });
      assert(!bomb.ok && /bomb|انفجار|حد/i.test(bomb.message), 'zip bomb not rejected: ' + bomb.message);

      const cap = await p.evaluate(async () => {
        const zeros = new Uint8Array(2 * 1024 * 1024);
        const blob = await MediaPackZip.createZip([{ path: 'media/big.bin', data: zeros }]);
        try {
          await MediaPackZip.readZip(new Uint8Array(await blob.arrayBuffer()), { maxFile: 1024, maxTotal: 10 * 1024 * 1024 });
          return { ok: true };
        } catch (e) {
          return { ok: false, message: e.message };
        }
      });
      assert(!cap.ok && /فك|حد|تجاوز/i.test(cap.message), 'decompression cap not enforced: ' + cap.message);
      assert.strictEqual(errors.length, 0, errors.join('|'));
    } finally {
      await ctx.close();
    }
  });

  await browser.close();
  fs.rmSync(OUT, { recursive: true, force: true });

  const passed = results.filter((r) => r.status === 'pass').length;
  const failed = results.filter((r) => r.status === 'fail');
  const report = {
    suite: 'MEDIA STUDIO OS V4.1',
    baseUrl: BASE_URL,
    generatedAt: new Date().toISOString(),
    total: results.length,
    passed,
    failed: failed.length,
    results
  };
  fs.mkdirSync(path.join(__dirname, 'results'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'results', 'V4.1.json'), JSON.stringify(report, null, 2), 'utf8');

  console.log(`\nV4.1 suite: ${passed}/${results.length} passed`);
  if (failed.length) {
    console.error('Failures:');
    for (const f of failed) console.error(` - ${f.name}: ${f.error}`);
    process.exit(1);
  }
  console.log('V41_ALL_PASS');
})().catch((err) => {
  console.error('RUNNER_FAILURE', err);
  process.exit(1);
});