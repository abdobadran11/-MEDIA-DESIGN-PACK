#!/usr/bin/env node
/**
 * MEDIA STUDIO OS — V4.8 White-Label management/validation suite (synthetic data only).
 * Covers instance validation, invalid-config rejection, build manifests, registry consistency,
 * and deployment isolation metadata.
 *
 * Run: NODE_PATH=tests/node_modules node tests/run-v48.js
 * Requires repo root served on :8765 (not strictly needed; builds are filesystem-based).
 */
'use strict';

const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
const path = require('path');
const assert = require('assert');
const { spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const DIST = path.join(ROOT, 'dist');
const INSTANCES = path.join(ROOT, 'white-label', 'instances');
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
function run(args) {
  return spawnSync('python3', args, { cwd: ROOT, encoding: 'utf8' });
}

async function newPage() {
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  return { ctx, p, errors };
}

async function main() {
  browser = await browserPromise;
  const tmp = fs.mkdtempSync(path.join(ROOT, 'tests', '.tmp-v48-'));
  try {
    await test('validator accepts all shipped instances and build manifest', async () => {
      const r = run(['tools/validate-white-label.py', '--dist', 'dist']);
      assert.strictEqual(r.status, 0, r.stderr || r.stdout);
      assert.ok(r.stdout.includes('OK: 2'), r.stdout);
    });

    await test('invalid instance duplicate namespace/prefix and missing asset is rejected', async () => {
      const bad = path.join(tmp, 'instances');
      fs.mkdirSync(bad, { recursive: true });
      const good = JSON.parse(fs.readFileSync(path.join(INSTANCES, 'example-institute.json'), 'utf8'));
      fs.writeFileSync(path.join(bad, 'good.json'), JSON.stringify(good, null, 2));
      const cfg = JSON.parse(JSON.stringify(good));
      cfg.slug = 'example-institute-bad';
      cfg.storage.namespace = 'example-institute';
      cfg.serviceWorker.cachePrefix = 'media-studio-os-example-';
      cfg.logo = 'assets/missing-logo.svg';
      fs.writeFileSync(path.join(bad, 'bad.json'), JSON.stringify(cfg, null, 2));
      const r = run(['tools/validate-white-label.py', '--instances', bad]);
      assert.notStrictEqual(r.status, 0);
      assert.match(r.stderr, /duplicate storage\.namespace/);
      assert.match(r.stderr, /duplicate cachePrefix/);
      assert.match(r.stderr, /missing-logo\.svg/);
    });

    await test('build manifest has two isolated builds with distinct namespaces/prefixes', async () => {
      const manifest = JSON.parse(fs.readFileSync(path.join(DIST, 'white-label-manifest.json'), 'utf8'));
      assert.strictEqual(manifest.schemaVersion, 1);
      assert.strictEqual(manifest.builds.length, 2);
      const slugs = manifest.builds.map((b) => b.slug).sort();
      assert.deepStrictEqual(slugs, ['badran-tech', 'example-institute']);
      assert.strictEqual(new Set(manifest.builds.map((b) => b.storageNamespace)).size, 2);
      assert.strictEqual(new Set(manifest.builds.map((b) => b.cachePrefix)).size, 2);
      assert.strictEqual(new Set(manifest.builds.map((b) => b.cacheName)).size, 2);
      assert.strictEqual(new Set(manifest.builds.map((b) => b.buildId)).size, 2);
      assert.strictEqual(new Set(manifest.builds.map((b) => b.engineSha256)).size, 1);
      const bySlug = Object.fromEntries(manifest.builds.map((b) => [b.slug, b]));
      assert.strictEqual(bySlug['badran-tech'].catalog.recordCount, 81);
      assert.strictEqual(bySlug['example-institute'].catalog.recordCount, 4);
      assert.ok(bySlug['badran-tech'].buildId.length >= 16);
    });

    await test('registry matches build manifest and deployment assets exist', async () => {
      const registry = JSON.parse(fs.readFileSync(path.join(ROOT, 'white-label/registry.json'), 'utf8'));
      const manifest = JSON.parse(fs.readFileSync(path.join(DIST, 'white-label-manifest.json'), 'utf8'));
      assert.strictEqual(registry.engineSha256, manifest.engineSha256);
      assert.deepStrictEqual(registry.builds.map((b) => [b.slug, b.buildId, b.storageNamespace]),
        manifest.builds.map((b) => [b.slug, b.buildId, b.storageNamespace]));
      for (const b of manifest.builds) {
        assert.ok(fs.existsSync(path.join(DIST, b.slug, 'studio', 'index.html')));
        assert.ok(fs.existsSync(path.join(DIST, b.slug, 'studio', 'engine-manifest.json')));
        assert.ok(fs.existsSync(path.join(DIST, b.slug, 'studio', 'manifest.webmanifest')));
        const cfg = JSON.parse(fs.readFileSync(path.join(DIST, b.slug, 'studio', 'white-label.config.json'), 'utf8'));
        assert.strictEqual(cfg.storage.namespace, b.storageNamespace);
        const em = JSON.parse(fs.readFileSync(path.join(DIST, b.slug, 'studio', 'engine-manifest.json'), 'utf8'));
        assert.strictEqual(em.engineSha256, manifest.engineSha256);
        assert.strictEqual(em.buildId, b.buildId);
      }
    });

    await test('deployment runtime is reachable and serves the private engine', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await p.goto(`${'http://127.0.0.1:8765'}/dist/example-institute/studio/index.html`, { waitUntil: 'networkidle', timeout: 15000 });
        await p.waitForFunction(() => document.getElementById('boot')?.classList.contains('hide'), null, { timeout: 20000 });
        const name = await p.evaluate(() => document.body?.innerText?.slice(0, 300) || '');
        assert.ok(name.length > 0, 'runtime page body empty');
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });
  } finally {
    const passed = results.filter((r) => r.status === 'pass').length;
    const failed = results.filter((r) => r.status === 'fail');
    fs.writeFileSync(path.join(OUT, 'V4.8.json'), JSON.stringify({ results, passed, failed: failed.length }, null, 2));
    console.log(`\nV4.8 suite: ${passed}/${results.length} passed`);
    if (failed.length) for (const f of failed) console.log(`FAIL ${f.name}: ${f.error}`);
    fs.rmSync(tmp, { recursive: true, force: true });
    await browser.close();
    process.exit(failed.length ? 1 : 0);
  }
}

main();