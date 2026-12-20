#!/usr/bin/env node
/**
 * MEDIA STUDIO OS — V4.3.1 hardening suite (synthetic data only).
 * Covers OPFS media restore after reload, per-project version persistence/isolation,
 * blocked/corrupted institutional settings, snapshot recovery, and cache-prefix safety.
 *
 * Run: NODE_PATH=tests/node_modules node tests/run-v431.js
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
const BADRAN = `${BASE}/dist/badran-tech/studio/index.html`;
const DIST = path.join(ROOT, 'dist');
const BADRAN_DIR = path.join(DIST, 'badran-tech');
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
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  return { ctx, p, errors };
}

async function open(p) {
  await p.goto(DEFAULT, { waitUntil: 'networkidle' });
  await p.waitForFunction(() => document.getElementById('boot')?.classList.contains('hide'), null, { timeout: 25000 });
  await p.waitForTimeout(400);
}

async function makeSyntheticProject(p, id, marker) {
  return p.evaluate(async ({ id, marker }) => {
    const ST = window.MediaPackStorage;
    await ST.initStorage();
    const blob = new Blob([`synthetic-${marker}`], { type: 'image/png' });
    const project = {
      id,
      name: marker,
      templateId: '01',
      width: 800,
      height: 600,
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect data-edit-id="e0" data-name="عنصر 1" x="40" y="40" width="200" height="120" fill="#1d4ed8"/></svg>',
      media: [{ id: 'm1', name: 'synthetic.png', type: 'image/png', size: blob.size, blob, width: 1, height: 1 }]
    };
    await ST.saveProject(project);
    return id;
  }, { id, marker });
}

async function openStored(p, id) {
  await p.evaluate(async (id) => { await window.MediaPackEditor.openStoredProject(id); }, id);
  await p.waitForTimeout(600);
}

async function main() {
  browser = await browserPromise;
  try {
    await test('OPFS media survives a full page reload', async () => {
      const { ctx, p, errors } = await newPage();
      const id = 'v431-opfs-' + Date.now().toString(36);
      try {
        await open(p);
        await makeSyntheticProject(p, id, 'opfs-media');
        await p.reload({ waitUntil: 'networkidle' });
        await p.waitForFunction(() => document.getElementById('boot')?.classList.contains('hide'), null, { timeout: 25000 });
        const restored = await p.evaluate(async (id) => {
          const ST = window.MediaPackStorage;
          await ST.initStorage();
          const full = await ST.loadProjectAssets(id);
          const m = full?.media?.[0];
          return {
            found: !!full,
            hasBlob: !!(m?.blob),
            name: m?.name,
            size: m?.blob?.size,
            file: m?.file,
            storage: m?.storage,
            text: m?.blob ? await m.blob.text() : null
          };
        }, id);
        assert.ok(restored.found, 'project not found after reload');
        assert.ok(restored.hasBlob, 'OPFS media blob not restored');
        assert.strictEqual(restored.name, 'synthetic.png');
        assert.ok(restored.size > 0);
        assert.strictEqual(restored.storage, 'opfs');
        assert.strictEqual(restored.text, 'synthetic-opfs-media');
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await p.evaluate(async (id) => { await window.MediaPackStorage.deleteProject(id); }, id).catch(() => {});
        await ctx.close();
      }
    });

    await test('version history persists per project and is isolated', async () => {
      const { ctx, p, errors } = await newPage();
      const a = 'v431-ver-a-' + Date.now().toString(36);
      const b = 'v431-ver-b-' + Date.now().toString(36);
      try {
        await open(p);
        await makeSyntheticProject(p, a, 'version-a');
        await makeSyntheticProject(p, b, 'version-b');
        await openStored(p, a);
        await p.click('[data-tab="editor"]');
        await p.waitForTimeout(250);
        await p.click('#versionBtn');
        await p.click('#saveVersion');
        await p.waitForTimeout(300);
        await p.evaluate(() => document.querySelector('[data-edit-id="e0"]')?.setAttribute('transform', 'translate(37 51)'));
        await p.reload({ waitUntil: 'networkidle' });
        await p.waitForFunction(() => document.getElementById('boot')?.classList.contains('hide'), null, { timeout: 25000 });
        await openStored(p, a);
        await p.click('[data-tab="editor"]');
        await p.waitForTimeout(250);
        await p.click('#versionBtn');
        const aText = await p.textContent('#versionList');
        assert.ok(aText.includes('إصدار 1'), 'version missing after reload');
        assert.ok(aText.includes('استعادة'), 'version actions missing');

        await openStored(p, b);
        await p.click('[data-tab="editor"]');
        await p.waitForTimeout(250);
        await p.click('#versionBtn');
        const bText = await p.textContent('#versionList');
        assert.ok(!bText.includes('إصدار 1'), 'version leaked into another project');
        assert.ok(bText.includes('لا توجد إصدارات'), 'expected empty project versions');
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await p.evaluate(async (ids) => {
          const ST = window.MediaPackStorage;
          for (const id of ids) await ST.deleteProject(id);
        }, [a, b]).catch(() => {});
        await ctx.close();
      }
    });

    await test('missing institutional settings block storage instead of opening default', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await p.route('**/white-label.config.json', (route) => route.abort());
        await p.goto(BADRAN, { waitUntil: 'networkidle' });
        await p.waitForTimeout(1800);
        const blocked = await p.evaluate(async () => ({
          status: window.MediaPackWhiteLabel?.getConfigStatus?.(),
          bootHidden: document.getElementById('boot')?.classList.contains('hide'),
          dbs: ((await indexedDB.databases()) || []).map((d) => d.name)
        }));
        assert.strictEqual(blocked.status, 'missing');
        assert.ok(!blocked.bootHidden, 'app should stay on boot when settings are missing');
        assert.ok(!blocked.dbs.includes('mediapack-studio'), 'blocked app opened default storage');
        assert.ok(!blocked.dbs.includes('mediapack-studio-badran-tech'), 'blocked app opened institutional storage');
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });

    await test('settings snapshot restores the same institutional namespace', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await p.goto(BADRAN, { waitUntil: 'networkidle' });
        await p.waitForFunction(() => document.getElementById('boot')?.classList.contains('hide'), null, { timeout: 25000 });
        await p.evaluate(async () => {
          const key = 'mediapack.white-label.config.v1:' + location.pathname.replace(/\/index\.html$/, '');
          const cfg = await fetch('white-label.config.json', { cache: 'no-store' }).then((r) => r.json());
          localStorage.setItem(key, JSON.stringify(cfg));
        });
        await p.route('**/white-label.config.json', (route) => route.abort());
        await p.reload({ waitUntil: 'networkidle' });
        await p.waitForFunction(() => document.getElementById('boot')?.classList.contains('hide'), null, { timeout: 25000 });
        const state = await p.evaluate(async () => {
          const ST = window.MediaPackStorage;
          await ST.initStorage();
          const info = await ST.storageInfo();
          return {
            status: window.MediaPackWhiteLabel.getConfigStatus(),
            namespace: info.namespace,
            dbName: info.dbName
          };
        });
        assert.strictEqual(state.status, 'restored');
        assert.strictEqual(state.namespace, 'badran-tech');
        assert.strictEqual(state.dbName, 'mediapack-studio-badran-tech');
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });

    await test('OPFS media recovers when project/media records lack file/storage', async () => {
      const { ctx, p, errors } = await newPage();
      const id = 'v431-opfs-recover-' + Date.now().toString(36);
      try {
        await open(p);
        await makeSyntheticProject(p, id, 'opfs-recover');
        const recovered = await p.evaluate(async (id) => {
          const ST = window.MediaPackStorage;
          await ST.initStorage();
          const db = await new Promise((resolve, reject) => {
            const req = indexedDB.open('mediapack-studio');
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
          });
          await new Promise((resolve, reject) => {
            const tx = db.transaction(['projects', 'media'], 'readwrite');
            const getProject = tx.objectStore('projects').get(id);
            getProject.onsuccess = () => {
              const project = getProject.result;
              if (project) project.media = (project.media || []).map((m) => {
                const { file, storage, ...rest } = m;
                return rest;
              });
              tx.objectStore('projects').put(project);
            };
            const allMedia = tx.objectStore('media').getAll();
            allMedia.onsuccess = () => {
              for (const m of allMedia.result || []) {
                if (m.projectId === id) {
                  const { file, storage, ...rest } = m;
                  tx.objectStore('media').put(rest);
                }
              }
            };
            tx.oncomplete = () => resolve();
            tx.onerror = () => reject(tx.error);
            tx.onabort = () => reject(tx.error);
          });
          db.close();
          const full = await ST.loadProjectAssets(id);
          const m = full?.media?.[0];
          return {
            found: !!full,
            text: m?.blob ? await m.blob.text() : null,
            file: m?.file,
            storage: m?.storage
          };
        }, id);
        assert.ok(recovered.found, 'project disappeared after metadata recovery');
        assert.strictEqual(recovered.text, 'synthetic-opfs-recover');
        assert.ok(recovered.file, 'OPFS file reference was not restored');
        assert.strictEqual(recovered.storage, 'opfs');
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await p.evaluate(async (id) => { await window.MediaPackStorage.deleteProject(id); }, id).catch(() => {});
        await ctx.close();
      }
    });

    await test('empty and incomplete settings are rejected even when JSON is valid', async () => {
      const buildDir = path.join(DIST, 'v431-config-empty');
      fs.rmSync(buildDir, { recursive: true, force: true });
      fs.cpSync(BADRAN_DIR, buildDir, { recursive: true });
      fs.writeFileSync(path.join(buildDir, 'studio/white-label.config.json'), '{}\n', 'utf8');
      const { ctx, p, errors } = await newPage();
      const partialDir = path.join(DIST, 'v431-config-partial');
      try {
        await p.goto(`${BASE}/dist/v431-config-empty/studio/index.html`, { waitUntil: 'networkidle' });
        await p.waitForTimeout(1800);
        const empty = await p.evaluate(async () => ({
          status: window.MediaPackWhiteLabel?.getConfigStatus?.(),
          bootHidden: document.getElementById('boot')?.classList.contains('hide'),
          dbs: ((await indexedDB.databases()) || []).map((d) => d.name)
        }));
        assert.strictEqual(empty.status, 'missing');
        assert.ok(!empty.bootHidden, 'empty settings must not boot the app');
        assert.ok(!empty.dbs.includes('mediapack-studio'), 'empty settings opened default storage');
        assert.ok(!empty.dbs.includes('mediapack-studio-badran-tech'), 'empty settings opened institutional storage');

        fs.rmSync(partialDir, { recursive: true, force: true });
        fs.cpSync(BADRAN_DIR, partialDir, { recursive: true });
        fs.writeFileSync(path.join(partialDir, 'studio/white-label.config.json'), '{"schemaVersion":1,"slug":"badran-tech"}\n', 'utf8');
        await p.goto(`${BASE}/dist/v431-config-partial/studio/index.html`, { waitUntil: 'networkidle' });
        await p.waitForTimeout(1800);
        const partial = await p.evaluate(async () => ({
          status: window.MediaPackWhiteLabel?.getConfigStatus?.(),
          bootHidden: document.getElementById('boot')?.classList.contains('hide'),
          dbs: ((await indexedDB.databases()) || []).map((d) => d.name)
        }));
        assert.strictEqual(partial.status, 'missing');
        assert.ok(!partial.bootHidden, 'incomplete settings must not boot the app');
        assert.ok(!partial.dbs.some((d) => d.startsWith('mediapack-studio')), 'incomplete settings opened institutional storage');
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        fs.rmSync(buildDir, { recursive: true, force: true });
        fs.rmSync(partialDir, { recursive: true, force: true });
        await ctx.close();
      }
    });

    await test('invalid service-worker config does not delete another institution cache during activation', async () => {
      const buildDir = path.join(DIST, 'v431-sw-invalid');
      fs.rmSync(buildDir, { recursive: true, force: true });
      fs.cpSync(BADRAN_DIR, buildDir, { recursive: true });
      fs.writeFileSync(path.join(buildDir, 'studio/white-label.config.json'), '{}\n', 'utf8');
      const url = `${BASE}/dist/v431-sw-invalid/studio/index.html`;
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: true });
      const p = await ctx.newPage();
      const errors = [];
      p.on('pageerror', (e) => errors.push(e.message));
      try {
        await p.goto(url, { waitUntil: 'networkidle' });
        await p.waitForTimeout(1200);
        const result = await p.evaluate(async () => {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.unregister()));
          const other = await caches.open('media-studio-os-example-v5');
          await other.put('/keep-other.txt', new Response('other'));
          const own = await caches.open('media-studio-os-badran-v5');
          await own.put('/keep-own.txt', new Response('own'));
          const reg = await navigator.serviceWorker.register('./sw.js');
          await navigator.serviceWorker.ready;
          await new Promise((r) => setTimeout(r, 700));
          return { keys: (await caches.keys()).sort(), active: !!reg.active };
        });
        assert.ok(result.active, 'service worker did not activate');
        assert.ok(result.keys.includes('media-studio-os-example-v5'), 'another institution cache was deleted during activation');
        assert.ok(result.keys.includes('media-studio-os-badran-v5'), 'this app cache was deleted during activation');
        await p.evaluate(async () => {
          for (const k of ['media-studio-os-example-v5', 'media-studio-os-badran-v5', 'media-studio-os-v4.1']) await caches.delete(k);
        });
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        fs.rmSync(buildDir, { recursive: true, force: true });
        await ctx.close();
      }
    });

    await test('service-worker purge prefixes are isolated per deployment', async () => {
      const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
      const badranCfg = JSON.parse(read('dist/badran-tech/studio/white-label.config.json'));
      const exampleCfg = JSON.parse(read('dist/example-institute/studio/white-label.config.json'));
      const defaultCfg = JSON.parse(read('studio/white-label.config.json'));
      const badran = read('dist/badran-tech/studio/sw.js');
      const example = read('dist/example-institute/studio/sw.js');
      assert.strictEqual(badranCfg.serviceWorker.cachePrefix, 'media-studio-os-badran-');
      assert.strictEqual(exampleCfg.serviceWorker.cachePrefix, 'media-studio-os-example-');
      assert.strictEqual(defaultCfg.serviceWorker.cachePrefix, 'media-studio-os-default-');
      assert.ok(badran.includes('startsWith(ACTIVE_PREFIX)'));
      assert.ok(example.includes('startsWith(ACTIVE_PREFIX)'));
      assert.ok(!badran.includes('media-studio-os-example-'), 'Badran SW touches Example cache prefix');
      assert.ok(!example.includes('media-studio-os-badran-'), 'Example SW touches Badran cache prefix');
      assert.ok(!badranCfg.serviceWorker.cachePrefix.includes('example'), 'Badran config shares Example prefix');
      assert.ok(!exampleCfg.serviceWorker.cachePrefix.includes('badran'), 'Example config shares Badran prefix');
    });
  } finally {
    const passed = results.filter((r) => r.status === 'pass').length;
    const failed = results.filter((r) => r.status === 'fail');
    fs.writeFileSync(path.join(OUT, 'V4.3.1.json'), JSON.stringify({ results, passed, failed: failed.length }, null, 2));
    console.log(`\nV4.3.1 suite: ${passed}/${results.length} passed`);
    if (failed.length) for (const f of failed) console.log(`FAIL ${f.name}: ${f.error}`);
    await browser.close();
    process.exit(failed.length ? 1 : 0);
  }
}

main();