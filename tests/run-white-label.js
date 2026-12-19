#!/usr/bin/env node
/**
 * MEDIA STUDIO OS — white-label architecture suite (synthetic data only).
 *
 * Builds independent deployments from white-label/instances/*.json, serves the
 * repository root over HTTP, and verifies:
 *   - shared engine digest across builds;
 *   - per-app branding, catalog scope, IndexedDB/OPFS namespaces and caches;
 *   - project isolation between two apps on the same origin;
 *   - a settings-file-only branding/catalog change without engine edits.
 *
 * Run: node tests/run-white-label.js
 */
'use strict';

const { chromium } = require('playwright');
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const http = require('http');
const assert = require('assert');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const BUILD = path.join(ROOT, 'tools', 'build-white-label.py');
const RESULTS = path.join(__dirname, 'results', 'WHITE-LABEL.json');
const chromiumPath = process.env.CHROMIUM_PATH || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : null);

const results = [];
const browserPromise = chromium.launch({
  ...(chromiumPath ? { executablePath: chromiumPath } : {}),
  args: ['--no-sandbox']
});
let browser;
let server = null;
let port = 0;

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

function freePort() {
  return new Promise((resolve, reject) => {
    const net = require('net');
    const srv = net.createServer();
    srv.once('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const p = srv.address().port;
      srv.close(() => resolve(p));
    });
  });
}

function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const tick = () => {
      http.get(url, (res) => {
        res.resume();
        if (res.statusCode < 500) resolve();
        else if (Date.now() - start > timeoutMs) reject(new Error(`server returned ${res.statusCode}`));
        else setTimeout(tick, 100);
      }).on('error', () => {
        if (Date.now() - start > timeoutMs) reject(new Error('server did not start'));
        else setTimeout(tick, 100);
      });
    };
    tick();
  });
}

async function startServer() {
  port = await freePort();
  server = require('child_process').spawn('python3', ['-m', 'http.server', String(port), '--bind', '127.0.0.1'], {
    cwd: ROOT,
    stdio: 'ignore'
  });
  await waitForServer(`http://127.0.0.1:${port}/dist/white-label-manifest.json`);
}

async function openApp(context, url) {
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', (err) => errors.push(err.message));
  await page.goto(url, { waitUntil: 'networkidle' });
  await page.waitForFunction(() => document.getElementById('boot')?.classList.contains('hide'), null, { timeout: 20000 });
  await page.waitForTimeout(700);
  return { page, errors };
}

async function makeProject(page, text) {
  await page.locator('#catalogGrid .card button.primary').first().click();
  await page.waitForTimeout(1100);
  await page.locator('#layers .layer').first().click().catch(() => {});
  await page.waitForTimeout(250);
  await page.fill('#textValue', text);
  await page.waitForTimeout(250);
  await page.click('#saveProject');
  await page.waitForTimeout(1600);
  return page.evaluate(async (text) => {
    const id = await window.MediaPackStorage.loadMeta('lastProject');
    const project = id ? await window.MediaPackStorage.getProject(id) : null;
    return { id, saved: Boolean(project?.svg?.includes(text)) };
  }, text);
}

async function opfsNamespaceDirs(page) {
  return page.evaluate(async () => {
    const root = await navigator.storage.getDirectory();
    const out = [];
    for await (const entry of root.values()) if (entry.kind === 'directory') out.push(entry.name);
    return out.sort();
  });
}

async function opfsPutSentinel(page, namespace, name) {
  return page.evaluate(async ({ ns, name }) => {
    const root = await navigator.storage.getDirectory();
    const nsDir = await root.getDirectoryHandle(ns, { create: true });
    const fh = await nsDir.getFileHandle(name, { create: true });
    const writable = await fh.createWritable();
    await writable.write(new Blob(['sentinel']));
    await writable.close();
  }, { ns: namespace, name });
}

async function opfsHasSentinel(page, namespace, name) {
  return page.evaluate(async ({ ns, name }) => {
    try {
      const root = await navigator.storage.getDirectory();
      const nsDir = await root.getDirectoryHandle(ns);
      await nsDir.getFileHandle(name);
      return true;
    } catch (_) {
      return false;
    }
  }, { ns: namespace, name });
}

async function main() {
  browser = await browserPromise;
  try {
    execFileSync('python3', [BUILD], { cwd: ROOT, stdio: 'pipe' });
    await startServer();

    const badranUrl = `http://127.0.0.1:${port}/dist/badran-tech/studio/index.html`;
    const exampleUrl = `http://127.0.0.1:${port}/dist/example-institute/studio/index.html`;
    const configTestUrl = `http://127.0.0.1:${port}/dist/_config-test/studio/index.html`;

    await test('build creates isolated deployments with one shared engine digest', async () => {
      const rootManifest = JSON.parse(fs.readFileSync(path.join(DIST, 'white-label-manifest.json'), 'utf8'));
      assert.strictEqual(rootManifest.builds.length, 2, 'expected two white-label builds');
      assert.strictEqual(new Set(rootManifest.builds.map((b) => b.engineSha256)).size, 1, 'engine digests differ');

      const bDir = path.join(DIST, 'badran-tech', 'studio');
      const eDir = path.join(DIST, 'example-institute', 'studio');
      for (const slug of ['badran-tech', 'example-institute']) {
        const rootPage = path.join(DIST, slug, 'index.html');
        assert(fs.existsSync(rootPage), `missing root redirect for ${slug}`);
        assert(fs.readFileSync(rootPage, 'utf8').includes('studio/'), `root redirect does not target studio/ for ${slug}`);
      }
      for (const dir of [bDir, eDir]) {
        for (const file of ['index.html', 'sw.js', 'manifest.webmanifest', 'white-label.config.json', 'engine-manifest.json', 'WHITE-LABEL-NOTICE.txt']) {
          assert(fs.existsSync(path.join(dir, file)), `missing ${file} in ${dir}`);
        }
        for (const icon of ['icons/icon-192.png', 'icons/icon-512.png', 'icons/maskable-512.png', 'icons/icon.svg']) {
          assert(fs.existsSync(path.join(dir, icon)), `missing ${icon} in ${dir}`);
        }
      }

      const bCfg = JSON.parse(fs.readFileSync(path.join(bDir, 'white-label.config.json'), 'utf8'));
      const eCfg = JSON.parse(fs.readFileSync(path.join(eDir, 'white-label.config.json'), 'utf8'));
      assert.strictEqual(bCfg.storage.namespace, 'badran-tech');
      assert.strictEqual(eCfg.storage.namespace, 'example-institute');
      assert.notStrictEqual(bCfg.serviceWorker.cacheName, eCfg.serviceWorker.cacheName);
      assert.notStrictEqual(bCfg.serviceWorker.cachePrefix, eCfg.serviceWorker.cachePrefix);
      assert.deepStrictEqual(eCfg.catalog.includeIds, ['01', '02', '03', '31']);
      assert(fs.existsSync(path.join(eDir, 'assets', 'example-logo.svg')), 'example logo asset missing');
      assert(fs.readFileSync(path.join(eDir, 'WHITE-LABEL-NOTICE.txt'), 'utf8').includes('BADRAN TECH'));

      const bEngine = JSON.parse(fs.readFileSync(path.join(bDir, 'engine-manifest.json'), 'utf8'));
      const eEngine = JSON.parse(fs.readFileSync(path.join(eDir, 'engine-manifest.json'), 'utf8'));
      assert.strictEqual(bEngine.engineSha256, eEngine.engineSha256);
      assert.notStrictEqual(bEngine.buildId, eEngine.buildId);
      assert(fs.existsSync(path.join(DIST, 'example-institute', 'studio', 'icons', 'icon-512.png')));
    });

    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    const bad = await openApp(context, badranUrl);
    const ex = await openApp(context, exampleUrl);

    await test('Badran deployment uses full catalog and private storage/cache namespaces', async () => {
      const data = await bad.page.evaluate(async () => ({
        title: document.title,
        brand: document.querySelector('.brand h1')?.textContent,
        catalog: document.getElementById('catalogStatus')?.textContent,
        storage: await window.MediaPackStorage.storageInfo(),
        dbs: (await indexedDB.databases()).map((d) => d.name),
        caches: await caches.keys(),
        scopes: (await navigator.serviceWorker.getRegistrations()).map((r) => r.scope),
        manifest: await (await fetch('./manifest.webmanifest')).json(),
        engine: await (await fetch('./engine-manifest.json')).json()
      }));
      assert.strictEqual(data.brand, 'MEDIA STUDIO OS');
      assert.match(data.catalog, /81 .*\(60 قالباً \+ 21 إطاراً\)/);
      assert.strictEqual(data.storage.namespace, 'badran-tech');
      assert.strictEqual(data.storage.dbName, 'mediapack-studio-badran-tech');
      assert(data.dbs.includes('mediapack-studio-badran-tech'));
      assert(data.caches.includes('media-studio-os-badran-v5'));
      assert(data.scopes.some((s) => s.endsWith('/dist/badran-tech/studio/')));
      assert.strictEqual(data.manifest.name, 'MEDIA STUDIO OS');
      const rootManifest = JSON.parse(fs.readFileSync(path.join(DIST, 'white-label-manifest.json'), 'utf8'));
      assert.strictEqual(data.engine.engineSha256, rootManifest.engineSha256);
      assert.strictEqual(bad.errors.length, 0, bad.errors.join('|'));
    });

    await test('Example deployment uses scoped catalog and separate storage/cache namespaces', async () => {
      const data = await ex.page.evaluate(async () => ({
        title: document.title,
        brand: document.querySelector('.brand h1')?.textContent,
        logo: document.querySelector('.brand-mark img')?.getAttribute('src'),
        catalog: document.getElementById('catalogStatus')?.textContent,
        storage: await window.MediaPackStorage.storageInfo(),
        dbs: (await indexedDB.databases()).map((d) => d.name),
        caches: await caches.keys(),
        scopes: (await navigator.serviceWorker.getRegistrations()).map((r) => r.scope),
        manifest: await (await fetch('./manifest.webmanifest')).json(),
        engine: await (await fetch('./engine-manifest.json')).json()
      }));
      assert.strictEqual(data.brand, 'مؤسسة النموذج');
      assert.strictEqual(data.logo, 'assets/example-logo.svg');
      assert.match(data.catalog, /4 .*\(4 قالباً \+ 0 إطاراً\)/);
      assert.strictEqual(data.storage.namespace, 'example-institute');
      assert.strictEqual(data.storage.dbName, 'mediapack-studio-example-institute');
      assert(data.dbs.includes('mediapack-studio-example-institute'));
      assert(data.dbs.includes('mediapack-studio-badran-tech'));
      assert(data.caches.includes('media-studio-os-example-v5'));
      assert(data.caches.includes('media-studio-os-badran-v5'));
      assert(data.scopes.some((s) => s.endsWith('/dist/example-institute/studio/')));
      assert.strictEqual(data.manifest.name, 'مؤسسة النموذج');
      assert.strictEqual(data.engine.engineSha256, (await (await fetch('http://127.0.0.1:' + port + '/dist/badran-tech/studio/engine-manifest.json')).json()).engineSha256);
      assert.strictEqual(ex.errors.length, 0, ex.errors.join('|'));
    });

    await test('projects are isolated between apps on the same origin', async () => {
      const beforeExample = await ex.page.evaluate(async () => (await window.MediaPackStorage.listProjects()).length);
      assert.strictEqual(beforeExample, 0, 'Example saw Badran projects');

      const bProject = await makeProject(bad.page, 'مشروع BADRAN تجريبي');
      assert(bProject.id && bProject.saved, 'Badran project was not saved');
      const eProject = await makeProject(ex.page, 'مشروع المؤسسة التجريبي');
      assert(eProject.id && eProject.saved, 'Example project was not saved');

      const bList = await bad.page.evaluate(async () => window.MediaPackStorage.listProjects());
      const eList = await ex.page.evaluate(async () => window.MediaPackStorage.listProjects());
      assert.strictEqual(bList.length, 1);
      assert.strictEqual(eList.length, 1);
      assert(!bList.some((p) => p.id === eProject.id), 'Badran can see Example project');
      assert(!eList.some((p) => p.id === bProject.id), 'Example can see Badran project');

      const bInfo = await bad.page.evaluate(async () => window.MediaPackStorage.storageInfo());
      const eInfo = await ex.page.evaluate(async () => window.MediaPackStorage.storageInfo());
      assert.notStrictEqual(bInfo.dbName, eInfo.dbName);
      assert.notStrictEqual(bInfo.namespace, eInfo.namespace);

      const bDirs = await opfsNamespaceDirs(bad.page);
      const eDirs = await opfsNamespaceDirs(ex.page);
      assert(bDirs.includes('badran-tech') && bDirs.includes('example-institute'));
      assert(eDirs.includes('badran-tech') && eDirs.includes('example-institute'));

      // OPFS is origin-wide, so verify the app namespace roots are distinct by
      // writing a sentinel in one and proving it is absent from the other.
      await opfsPutSentinel(bad.page, 'badran-tech', 'wl-badran-sentinel');
      assert(!(await opfsHasSentinel(ex.page, 'example-institute', 'wl-badran-sentinel')), 'Example OPFS sees Badran sentinel');
      await opfsPutSentinel(ex.page, 'example-institute', 'wl-example-sentinel');
      assert(!(await opfsHasSentinel(bad.page, 'badran-tech', 'wl-example-sentinel')), 'Badran OPFS sees Example sentinel');
    });

    const configTestDir = path.join(DIST, '_config-test');
    fs.cpSync(path.join(DIST, 'example-institute'), configTestDir, { recursive: true });
    const cfgPath = path.join(configTestDir, 'studio', 'white-label.config.json');
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    cfg.name = 'اسم تجريبي للهوية';
    cfg.catalog = { includeIds: ['01'] };
    fs.writeFileSync(cfgPath, JSON.stringify(cfg, null, 2) + '\n', 'utf8');

    const configContext = await browser.newContext({ serviceWorkers: 'block' });
    const configPage = await configContext.newPage();
    const configErrors = [];
    configPage.on('pageerror', (err) => configErrors.push(err.message));
    await configPage.goto(configTestUrl, { waitUntil: 'networkidle' });
    await configPage.waitForFunction(() => document.getElementById('boot')?.classList.contains('hide'), null, { timeout: 20000 });
    await configPage.waitForTimeout(700);
    const configData = await configPage.evaluate(async () => ({
      brand: document.querySelector('.brand h1')?.textContent,
      catalog: document.getElementById('catalogStatus')?.textContent,
      engine: await (await fetch('./engine-manifest.json')).json()
    }));

    await test('settings file changes branding/catalog without changing the engine', async () => {
      assert.strictEqual(configData.brand, 'اسم تجريبي للهوية');
      assert.match(configData.catalog, /1 .*\(1 قالباً \+ 0 إطاراً\)/);
      const exampleEngine = JSON.parse(fs.readFileSync(path.join(DIST, 'example-institute', 'studio', 'engine-manifest.json'), 'utf8'));
      assert.strictEqual(configData.engine.engineSha256, exampleEngine.engineSha256);
      assert.strictEqual(configErrors.length, 0, configErrors.join('|'));
    });

    await configContext.close();
    fs.rmSync(configTestDir, { recursive: true, force: true });
    await context.close();
  } catch (err) {
    record('suite setup', 'fail', { error: err.message });
    console.log(`FAIL suite setup: ${err.message}`);
  } finally {
    if (server) server.kill();
    if (browser) await browser.close().catch(() => {});
    const passed = results.filter((r) => r.status === 'pass').length;
    const payload = {
      suite: 'MEDIA STUDIO OS white-label architecture',
      generatedAt: new Date().toISOString(),
      total: results.length,
      passed,
      failed: results.length - passed,
      results
    };
    fs.mkdirSync(path.dirname(RESULTS), { recursive: true });
    fs.writeFileSync(RESULTS, JSON.stringify(payload, null, 2) + '\n', 'utf8');
    console.log(`\nWHITE-LABEL suite: ${passed}/${results.length} passed`);
    if (results.some((r) => r.status === 'fail')) process.exitCode = 1;
  }
}

main();