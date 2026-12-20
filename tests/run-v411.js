#!/usr/bin/env node
/**
 * MEDIA STUDIO OS — V4.1.1 storage/isolation/offline suite (synthetic data only).
 *
 * Prerequisites:
 *   1. Serve the repository root over HTTP:
 *        python3 -m http.server 8765
 *   2. Playwright 1.55 (or compatible) available.
 *
 * Run:
 *   python3 tools/build-white-label.py
 *   NODE_PATH=/tmp/pwtest/node_modules node tests/run-v411.js
 *
 * The suite rebuilds dist/, exercises both institutional builds and the default
 * /studio/ app, and never reads or commits real user projects/media.
 */
'use strict';

const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const BASE = 'http://127.0.0.1:8765';
const BADRAN = `${BASE}/dist/badran-tech/studio/index.html`;
const EXAMPLE = `${BASE}/dist/example-institute/studio/index.html`;
const DEFAULT = `${BASE}/studio/index.html`;
const OUT = fs.mkdtempSync(path.join(os.tmpdir(), 'mediastudio-v411-'));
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
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
    ...contextOptions
  });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  return { ctx, p, errors };
}

async function open(p, url) {
  await p.goto(url, { waitUntil: 'networkidle' });
  await p.waitForFunction(() => document.getElementById('boot')?.classList.contains('hide'), null, { timeout: 25000 });
  await p.waitForTimeout(700);
}

async function ensureController(p, url) {
  await p.goto(url, { waitUntil: 'networkidle' });
  await p.waitForFunction(() => document.getElementById('boot')?.classList.contains('hide'), null, { timeout: 25000 });
  await p.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 12000 }).catch(() => {});
  if (!(await p.evaluate(() => !!navigator.serviceWorker.controller))) {
    await p.reload({ waitUntil: 'networkidle' });
    await p.waitForFunction(() => document.getElementById('boot')?.classList.contains('hide'), null, { timeout: 25000 });
    await p.waitForFunction(() => navigator.serviceWorker?.controller, null, { timeout: 12000 });
  }
}

async function makeProject(p, marker) {
  await p.locator('#catalogGrid .card button.primary').first().click();
  await p.waitForTimeout(1400);
  await p.locator('#layers .layer').first().click();
  await p.fill('#textValue', marker);
  await p.waitForTimeout(250);
  await p.click('#saveProject');
  await p.waitForTimeout(1400);
  const id = await p.evaluate(() => window.MediaPackStorage.loadMeta('lastProject'));
  return p.evaluate(async ({ id, marker }) => {
    const ST = window.MediaPackStorage;
    const project = id ? await ST.getProject(id) : null;
    return { id, name: project?.name || '', hasMarker: (project?.svg || '').includes(marker) };
  }, { id, marker });
}

async function listProjects(p) {
  return p.evaluate(async () => window.MediaPackStorage.listProjects());
}

async function exportDownload(p, outName) {
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('#exportFull')]);
  const file = path.join(OUT, outName);
  await dl.saveAs(file);
  return file;
}

async function importPack(p, file) {
  await p.setInputFiles('#importFile', file);
  await p.waitForTimeout(4500);
}

async function readPack(deploy) {
  const root = path.join(ROOT, 'dist', deploy);
  const parts = JSON.parse(fs.readFileSync(path.join(root, 'parts.json'), 'utf8'));
  const packed = parts.map((rel) => fs.readFileSync(path.join(root, rel), 'utf8')).join('');
  const raw = Buffer.from(packed, 'base64');
  const stream = new Blob([new Uint8Array(raw)]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Response(stream).json();
}

function configs(slug) {
  return JSON.parse(fs.readFileSync(path.join(ROOT, 'dist', slug, 'studio', 'white-label.config.json'), 'utf8'));
}

(async () => {
  browser = await browserPromise;

  // Rebuild so the suite tests the current source, not a stale dist/.
  execFileSync(process.env.PYTHON || 'python3', ['tools/build-white-label.py'], {
    cwd: ROOT,
    stdio: ['ignore', 'pipe', 'pipe']
  });

  await test('V4.1.1 build: filtered catalogs/assets and shared engine', async () => {
    const bCfg = configs('badran-tech');
    const eCfg = configs('example-institute');
    const bManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist/badran-tech/catalog-manifest.json'), 'utf8'));
    const eManifest = JSON.parse(fs.readFileSync(path.join(ROOT, 'dist/example-institute/catalog-manifest.json'), 'utf8'));

    assert.strictEqual(bCfg.strictConfig, true);
    assert.strictEqual(eCfg.strictConfig, true);
    assert.strictEqual(bCfg.serviceWorker.parentAssets, true);
    assert.strictEqual(eCfg.serviceWorker.parentAssets, true);
    assert.strictEqual(bManifest.recordCount, 81);
    assert.strictEqual(eManifest.recordCount, 4);
    assert.deepStrictEqual(eManifest.recordIds, ['01', '02', '03', '31']);
    assert(eManifest.assetKeys.every((k) => k === '__ASSET_0__' || k === '__ASSET_1__'));
    assert(eManifest.extraKeys.every((k) => k === 'الخطوط/LICENSE.txt'));

    const bPack = await readPack('badran-tech');
    const ePack = await readPack('example-institute');
    assert.strictEqual(bPack.records.length, 81);
    assert.strictEqual(ePack.records.length, 4);
    assert.deepStrictEqual(ePack.records.map((r) => String(r.id)), ['01', '02', '03', '31']);
    assert(!ePack.assets['__ASSET_2__'] && !ePack.assets['__ASSET_3__']);
    assert(Object.keys(ePack.extra).every((k) => k === 'الخطوط/LICENSE.txt'));
    assert(Object.keys(bPack.extra).every((k) => k === 'الخطوط/LICENSE.txt'));
    assert.deepStrictEqual(
      JSON.parse(fs.readFileSync(path.join(ROOT, 'dist/white-label-manifest.json'), 'utf8')).builds.map((b) => b.engineSha256)
        .every((h) => h === JSON.parse(fs.readFileSync(path.join(ROOT, 'dist/badran-tech/studio/engine-manifest.json'), 'utf8')).engineSha256),
      true
    );
  });

  await test('V4.1.1 offline reload + cache isolation across builds', async () => {
    const { ctx, p, errors } = await newPage();
    try {
      const pages = {};
      for (const [name, url] of [['badran', BADRAN], ['example', EXAMPLE], ['default', DEFAULT]]) {
        const pg = await ctx.newPage();
        pg.on('pageerror', (e) => errors.push(e.message));
        await ensureController(pg, url);
        await pg.waitForFunction(() => document.getElementById('catalogStatus')?.textContent?.includes('عرض'), null, { timeout: 15000 });
        pages[name] = pg;
      }

      const caches = await pages.badran.evaluate(async () => caches.keys());
      assert(caches.some((k) => k.includes('badran')));
      assert(caches.some((k) => k.includes('example')));
      assert(caches.some((k) => k === 'media-studio-os-v4.1'));

      await ctx.setOffline(true);
      for (const [name, pg] of Object.entries(pages)) {
        await pg.reload({ waitUntil: 'domcontentloaded' });
        await pg.waitForFunction(() => document.getElementById('boot')?.classList.contains('hide'), null, { timeout: 20000 });
        const info = await pg.evaluate(() => ({
          status: document.getElementById('catalogStatus')?.textContent || '',
          namespace: window.MediaPackWhiteLabel?.config?.storage?.namespace,
          controller: !!navigator.serviceWorker.controller
        }));
        assert(info.controller, `${name}: offline reload not controlled`);
        assert(info.status.includes('عرض'), `${name}: offline catalog failed (${info.status})`);
        if (name === 'example') assert(info.status.includes('4 من 4'), `example count: ${info.status}`);
        else assert(info.status.includes('81 من 81'), `${name} count: ${info.status}`);
        assert.strictEqual(info.namespace, name === 'badran' ? 'badran-tech' : name === 'example' ? 'example-institute' : 'default');
      }
      assert.strictEqual(errors.length, 0, errors.join('|'));
    } finally {
      await ctx.close();
    }
  });

  await test('V4.1.1 lost/corrupted settings restores snapshot and blocks when no snapshot', async () => {
    const configPath = path.join(ROOT, 'dist/badran-tech/studio/white-label.config.json');
    const backup = path.join(OUT, 'badran.config.json');
    fs.copyFileSync(configPath, backup);
    const { ctx, p, errors } = await newPage({ serviceWorkers: 'block' });
    try {
      await open(p, BADRAN);
      const project = await makeProject(p, 'V411 يجب البقاء بعد فقد الإعدادات');
      assert(project.id && project.hasMarker, 'could not create/save project');

      // Settings file disappears: restore from the per-path snapshot, not default.
      fs.renameSync(configPath, `${configPath}.bak`);
      await p.reload({ waitUntil: 'networkidle' });
      await p.waitForFunction(() => document.getElementById('boot')?.classList.contains('hide'), null, { timeout: 20000 });
      const restored = await p.evaluate(async (id) => {
        const ST = window.MediaPackStorage;
        const all = await ST.listProjects();
        return {
          status: window.MediaPackWhiteLabel.getConfigStatus(),
          namespace: window.MediaPackWhiteLabel.config.storage.namespace,
          hasProject: all.some((x) => x.id === id),
          count: all.length
        };
      }, project.id);
      assert.strictEqual(restored.status, 'restored');
      assert.strictEqual(restored.namespace, 'badran-tech');
      assert(restored.hasProject, 'project disappeared after settings loss');

      // Corruption also restores the snapshot.
      fs.writeFileSync(configPath, '{ this is not json', 'utf8');
      await p.reload({ waitUntil: 'networkidle' });
      await p.waitForFunction(() => document.getElementById('boot')?.classList.contains('hide'), null, { timeout: 20000 });
      const corrupted = await p.evaluate(() => ({
        status: window.MediaPackWhiteLabel.getConfigStatus(),
        namespace: window.MediaPackWhiteLabel.config.storage.namespace
      }));
      assert.strictEqual(corrupted.status, 'restored');
      assert.strictEqual(corrupted.namespace, 'badran-tech');

      // A fresh profile with no snapshot must block, not open "default".
      const { ctx: emptyCtx, p: emptyPage, errors: emptyErrors } = await newPage({ serviceWorkers: 'block' });
      try {
        await emptyPage.goto(BADRAN, { waitUntil: 'networkidle' });
        await emptyPage.waitForFunction(() => !document.getElementById('boot')?.classList.contains('hide'), null, { timeout: 20000 });
        const blocked = await emptyPage.evaluate(() => ({
          status: window.MediaPackWhiteLabel.getConfigStatus(),
          blocked: window.MediaPackWhiteLabel.isBlocked(),
          text: document.getElementById('boot')?.textContent || ''
        }));
        assert.strictEqual(blocked.status, 'missing');
        assert.strictEqual(blocked.blocked, true);
        assert(/مفقود|تالف|اتصل/.test(blocked.text), blocked.text);
        assert.strictEqual(emptyErrors.length, 0, emptyErrors.join('|'));
      } finally {
        await emptyCtx.close();
      }
      assert.strictEqual(errors.length, 0, errors.join('|'));
    } finally {
      fs.copyFileSync(backup, configPath);
      await ctx.close();
    }
  });

  await test('V4.1.1 engine/build update and browser restart preserve projects', async () => {
    const { ctx, p, errors } = await newPage();
    const updateRoot = path.join(ROOT, 'dist/_v411-update');
    try {
      await open(p, BADRAN);
      const project = await makeProject(p, 'V411 تحديث المحرك');
      assert(project.id && project.hasMarker, 'could not create project');

      fs.cpSync(path.join(ROOT, 'dist/badran-tech'), updateRoot, { recursive: true });
      const updateConfigPath = path.join(updateRoot, 'studio/white-label.config.json');
      const updateCfg = JSON.parse(fs.readFileSync(updateConfigPath, 'utf8'));
      updateCfg.serviceWorker.scriptVersion = 'v411-update-1';
      updateCfg.tagline = 'نسخة تحديث اختبارية · المحرك نفسه';
      updateCfg.engine.version = '4.1.1';
      fs.writeFileSync(updateConfigPath, JSON.stringify(updateCfg, null, 2) + '\n', 'utf8');
      fs.appendFileSync(path.join(updateRoot, 'studio/js/util.js'), '\nwindow.__engineUpdateMarker = "v411-update";\n');

      await open(p, `${BASE}/dist/_v411-update/studio/index.html`);
      const updated = await p.evaluate(async (id) => {
        const ST = window.MediaPackStorage;
        const all = await ST.listProjects();
        return {
          marker: window.__engineUpdateMarker,
          tagline: document.querySelector('.brand p')?.textContent || '',
          namespace: window.MediaPackWhiteLabel.config.storage.namespace,
          hasProject: all.some((x) => x.id === id)
        };
      }, project.id);
      assert.strictEqual(updated.marker, 'v411-update');
      assert(updated.tagline.includes('تحديث'), updated.tagline);
      assert.strictEqual(updated.namespace, 'badran-tech');
      assert(updated.hasProject, 'project lost after engine/build update');

      // True browser restart with a persistent profile: data must survive.
      const userDataDir = path.join(OUT, 'profile');
      const launch = async () => chromium.launchPersistentContext(userDataDir, {
        ...(chromiumPath ? { executablePath: chromiumPath } : {}),
        args: ['--no-sandbox'],
        viewport: { width: 1440, height: 1000 }
      });
      const c1 = await launch();
      const p1 = await c1.newPage();
      await open(p1, BADRAN);
      const restartProject = await makeProject(p1, 'V411 إعادة تشغيل المتصفح');
      // Let the new worker finish install/activate before the profile is
      // reused; otherwise the next launch can briefly control with an empty
      // precache and report Offline even though the app itself is healthy.
      await p1.evaluate(async () => {
        await navigator.serviceWorker.ready;
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg?.active) {
          const cfg = await fetch('white-label.config.json', { cache: 'no-store' }).then((r) => r.json());
          const cache = await caches.open(cfg.serviceWorker.cacheName);
          await cache.match('./index.html');
        }
        await new Promise((r) => setTimeout(r, 300));
      });
      await c1.close();

      const c2 = await launch();
      const p2 = await c2.newPage();
      await open(p2, BADRAN);
      const afterRestart = await p2.evaluate(async (id) => {
        const all = await window.MediaPackStorage.listProjects();
        return { count: all.length, has: all.some((x) => x.id === id) };
      }, restartProject.id);
      assert(afterRestart.has, 'project lost after browser restart');
      assert(afterRestart.count >= 1);
      await c2.close();
      assert.strictEqual(errors.length, 0, errors.join('|'));
    } finally {
      fs.rmSync(updateRoot, { recursive: true, force: true });
      await ctx.close();
    }
  });

  await test('V4.1.1 same-origin namespace/cache collision is blocked', async () => {
    const { ctx, p, errors } = await newPage({ serviceWorkers: 'block' });
    const collisionRoot = path.join(ROOT, 'dist/_v411-collision');
    try {
      await open(p, BADRAN);
      fs.cpSync(path.join(ROOT, 'dist/badran-tech'), collisionRoot, { recursive: true });
      const collisionConfig = path.join(collisionRoot, 'studio/white-label.config.json');
      const cfg = JSON.parse(fs.readFileSync(collisionConfig, 'utf8'));
      cfg.slug = 'collision-institute';
      // Same namespace/cache as the already-registered Badran deployment.
      fs.writeFileSync(collisionConfig, JSON.stringify(cfg, null, 2) + '\n', 'utf8');

      await p.goto(`${BASE}/dist/_v411-collision/studio/index.html`, { waitUntil: 'networkidle' });
      await p.waitForFunction(() => !document.getElementById('boot')?.classList.contains('hide'), null, { timeout: 20000 });
      const blocked = await p.evaluate(() => ({
        status: window.MediaPackWhiteLabel.getConfigStatus(),
        blocked: window.MediaPackWhiteLabel.isBlocked(),
        text: document.getElementById('boot')?.textContent || ''
      }));
      assert.strictEqual(blocked.status, 'conflict');
      assert.strictEqual(blocked.blocked, true);
      assert(/تعارض/.test(blocked.text), blocked.text);
      assert.strictEqual(errors.length, 0, errors.join('|'));
    } finally {
      fs.rmSync(collisionRoot, { recursive: true, force: true });
      await ctx.close();
    }
  });

  await test('V4.1.1 old project import between builds', async () => {
    const { ctx, p, errors } = await newPage();
    const exampleCtx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
    const ep = await exampleCtx.newPage();
    const exampleErrors = [];
    ep.on('pageerror', (e) => exampleErrors.push(e.message));
    try {
      await open(p, BADRAN);
      const project = await makeProject(p, 'V411 استيراد مشروع قديم');
      assert(project.id && project.hasMarker, 'could not create source project');

      const pack = await exportDownload(p, 'old-project.mediapack');
      await open(ep, EXAMPLE);
      await importPack(ep, pack);
      const imported = await ep.evaluate(async (id) => {
        const all = await window.MediaPackStorage.listProjects();
        return { count: all.length, matches: all.filter((x) => x.id === id || (x.name || '').includes('V411 استيراد مشروع قديم')) };
      }, project.id);
      assert(imported.count >= 1, 'import did not create a project in the institutional build');
      assert(imported.matches.length >= 1, 'imported project content/name not found');
      assert.strictEqual(errors.length, 0, errors.join('|'));
      assert.strictEqual(exampleErrors.length, 0, exampleErrors.join('|'));
    } finally {
      await ctx.close();
      await exampleCtx.close();
    }
  });

  await test('V4.1.1 SW registration failure keeps institutional isolation', async () => {
    const { ctx, p, errors } = await newPage();
    try {
      await ctx.addInitScript(() => {
        if (navigator.serviceWorker) {
          navigator.serviceWorker.register = () => Promise.reject(new Error('SW blocked for RC test'));
        }
      });
      await open(p, BADRAN);
      const project = await makeProject(p, 'V411 فشل Service Worker');
      assert(project.id && project.hasMarker, 'could not create/save project');
      const online = await p.evaluate(async (id) => {
        const ST = window.MediaPackStorage;
        const all = await ST.listProjects();
        return {
          status: window.MediaPackWhiteLabel.getConfigStatus(),
          namespace: window.MediaPackWhiteLabel.config.storage.namespace,
          has: all.some((x) => x.id === id),
          controller: !!navigator.serviceWorker.controller
        };
      }, project.id);
      assert.strictEqual(online.status, 'ok');
      assert.strictEqual(online.namespace, 'badran-tech');
      assert(online.has, 'project missing after SW registration failure');
      assert.strictEqual(online.controller, false, 'test expected SW registration rejection');

      await p.reload({ waitUntil: 'networkidle' });
      await p.waitForFunction(() => document.getElementById('boot')?.classList.contains('hide'), null, { timeout: 25000 });
      const afterReload = await p.evaluate(async (id) => {
        const all = await window.MediaPackStorage.listProjects();
        return {
          namespace: window.MediaPackWhiteLabel.config.storage.namespace,
          has: all.some((x) => x.id === id)
        };
      }, project.id);
      assert.strictEqual(afterReload.namespace, 'badran-tech');
      assert(afterReload.has, 'project lost after SW failure reload');

      await p.goto(DEFAULT, { waitUntil: 'networkidle' });
      await p.waitForFunction(() => document.getElementById('boot')?.classList.contains('hide'), null, { timeout: 25000 });
      const defaultProjects = await p.evaluate(async () => window.MediaPackStorage.listProjects());
      assert(!defaultProjects.some((x) => x.id === project.id), 'Badran project leaked into default namespace');
      assert.strictEqual(errors.length, 0, errors.join(' | '));
    } finally {
      await ctx.close();
    }
  });

  await test('V4.1.1 old project/media survive engine upgrade and cross-build import', async () => {
    const { ctx, p, errors } = await newPage();
    const upgradeRoot = path.join(ROOT, 'dist/_v411-upgrade-rc');
    const exampleCtx = await browser.newContext({ viewport: { width: 1440, height: 1000 }, acceptDownloads: true });
    const ep = await exampleCtx.newPage();
    const exampleErrors = [];
    ep.on('pageerror', (e) => exampleErrors.push(e.message));
    const id = 'v411-media-' + Math.random().toString(36).slice(2, 8);
    try {
      await open(p, BADRAN);
      await p.evaluate(async (id) => {
        const ST = window.MediaPackStorage;
        await ST.initStorage();
        const pngBytes = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='), (c) => c.charCodeAt(0));
        const blob = new Blob([pngBytes], { type: 'image/png' });
        const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600"><rect width="800" height="600" fill="#111827"/><image href="media:m1" x="100" y="100" width="240" height="180" preserveAspectRatio="xMidYMid meet"/></svg>';
        await ST.saveProject({
          id,
          name: 'V411 media upgrade',
          templateId: '01',
          width: 800,
          height: 600,
          svg,
          media: [{ id: 'm1', name: 'asset.png', type: 'image/png', size: blob.size, blob, width: 1, height: 1 }]
        });
        await ST.saveProjectVersions(id, [{ id: 'v1', label: 'إصدار أول', date: new Date().toISOString(), xml: svg }]);
      }, id);
      await p.evaluate(async (id) => { await window.MediaPackEditor.openStoredProject(id); }, id);
      await p.waitForTimeout(1500);
      const current = await p.evaluate(() => {
        const e = window.MediaPackEditor.getProject();
        const btn = document.querySelector('#exportFull');
        return {
          id: e?.id || null,
          name: e?.name || '',
          visible: btn ? !btn.classList.contains('hide') && !!(btn.offsetWidth || btn.offsetHeight) : false,
          tab: document.getElementById('tab-editor')?.className || '',
          svgLen: (e?.svg || '').length,
          hasImage: /<image/i.test(e?.svg || ''),
          hasMediaRef: /media:m1/.test(e?.svg || ''),
          media: e?.media?.length || 0
        };
      });
      assert.strictEqual(current.id, id, 'editor current project is not the media project');
      assert(current.visible, 'export button not visible');
      const pack = path.join(OUT, 'v411-media-upgrade.mediapack');
      const packData = await p.evaluate(async (id) => {
        const assets = await window.MediaPackStorage.loadProjectAssets(id);
        const r = await window.MediaPackMediapack.exportMediapack(assets, { full: true });
        return { buf: Array.from(new Uint8Array(await r.blob.arrayBuffer())), manifest: r.manifest };
      }, id);
      assert(packData.manifest.media.length === 1, 'media pack manifest missing media');
      assert.strictEqual(packData.manifest.media[0].bytes, 68, 'media pack has unexpected media size');
      fs.writeFileSync(pack, Buffer.from(packData.buf));

      fs.cpSync(path.join(ROOT, 'dist/badran-tech'), upgradeRoot, { recursive: true });
      const upgradeConfig = path.join(upgradeRoot, 'studio/white-label.config.json');
      const cfg = JSON.parse(fs.readFileSync(upgradeConfig, 'utf8'));
      cfg.engine.version = '5.0-rc';
      cfg.serviceWorker.scriptVersion = 'v50-rc';
      fs.writeFileSync(upgradeConfig, JSON.stringify(cfg, null, 2) + '\n', 'utf8');

      await open(p, `${BASE}/dist/_v411-upgrade-rc/studio/index.html`);
      const upgraded = await p.evaluate(async (id) => {
        const ST = window.MediaPackStorage;
        const all = await ST.listProjects();
        const assets = await ST.loadProjectAssets(id);
        return {
          namespace: window.MediaPackWhiteLabel.config.storage.namespace,
          has: all.some((x) => x.id === id),
          media: assets?.media?.length || 0,
          mediaSize: assets?.media?.[0] ? assets.media[0].blob.size : 0,
          mediaIsPng: assets?.media?.[0] ? new Uint8Array(await assets.media[0].blob.slice(0, 8).arrayBuffer())[0] === 0x89 : false,
          versions: (await ST.loadProjectVersions(id))?.versions?.length || 0
        };
      }, id);
      assert.strictEqual(upgraded.namespace, 'badran-tech');
      assert(upgraded.has, 'project lost after engine upgrade');
      assert.strictEqual(upgraded.media, 1, 'media lost after engine upgrade');
      assert.ok(upgraded.mediaSize > 0 && upgraded.mediaIsPng, 'engine upgrade changed media bytes');
      assert.strictEqual(upgraded.versions, 1, 'version lost after engine upgrade');

      await open(ep, EXAMPLE);
      await importPack(ep, pack);
      const imported = await ep.evaluate(async (name) => {
        const ST = window.MediaPackStorage;
        const all = await ST.listProjects();
        const project = all.find((x) => x.name === name);
        if (!project) return null;
        const assets = await ST.loadProjectAssets(project.id);
        return {
          id: project.id,
          media: assets?.media?.length || 0,
          mediaSize: assets?.media?.[0] ? assets.media[0].blob.size : 0,
          mediaIsPng: assets?.media?.[0] ? new Uint8Array(await assets.media[0].blob.slice(0, 8).arrayBuffer())[0] === 0x89 : false
        };
      }, 'V411 media upgrade');
      assert(imported, 'imported project not found in example build');
      assert.strictEqual(imported.media, 1, 'media lost on cross-build import');
      assert.ok(imported.mediaSize > 0 && imported.mediaIsPng, 'cross-build import changed media bytes');

      await ep.evaluate(async (id) => {
        const ST = window.MediaPackStorage;
        const assets = await ST.loadProjectAssets(id);
        await ST.saveProjectVersions(id, [{
          id: 'v1',
          label: 'إصدار مستورد',
          date: new Date().toISOString(),
          xml: assets.svg
        }]);
      }, imported.id);
      await ep.reload({ waitUntil: 'networkidle' });
      await ep.waitForFunction(() => document.getElementById('boot')?.classList.contains('hide'), null, { timeout: 25000 });
      const versions = await ep.evaluate(async (id) => (await window.MediaPackStorage.loadProjectVersions(id))?.versions?.length || 0, imported.id);
      assert.ok(versions >= 1, 'imported version history did not persist after reload');
      assert.strictEqual(errors.length, 0, errors.join(' | '));
      assert.strictEqual(exampleErrors.length, 0, exampleErrors.join(' | '));
    } finally {
      fs.rmSync(upgradeRoot, { recursive: true, force: true });
      await ctx.close();
      await exampleCtx.close();
    }
  });
  const passed = results.filter((r) => r.status === 'pass').length;
  const report = {
    suite: 'MEDIA STUDIO OS V4.1.1',
    generatedAt: new Date().toISOString(),
    total: results.length,
    passed,
    failed: results.length - passed,
    results
  };
  fs.mkdirSync(path.join(__dirname, 'results'), { recursive: true });
  fs.writeFileSync(path.join(__dirname, 'results/V4.1.1.json'), JSON.stringify(report, null, 2), 'utf8');
  console.log(`\nV4.1.1 suite: ${passed}/${results.length} passed`);
  await browser.close();
  process.exit(passed === results.length ? 0 : 1);
})().catch(async (err) => {
  console.error('suite setup failed:', err);
  try { await browser?.close(); } catch (e) { /* ignore */ }
  process.exit(2);
});