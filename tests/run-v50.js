#!/usr/bin/env node
/**
 * MEDIA STUDIO OS — V5.0 Professional batch export suite (synthetic data only).
 * Covers PNG batch export with embedded media, max-dimension scaling, SVG regression,
 * the UI format selector/download, and source-project immutability.
 *
 * Run: NODE_PATH=tests/node_modules node tests/run-v50.js
 * Requires repo root served on :8765.
 */
'use strict';

const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const { spawnSync } = require('child_process');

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
  await p.waitForTimeout(300);
}

async function makeProject(p, id, name, withMedia) {
  return p.evaluate(async ({ id, name, withMedia }) => {
    const ST = window.MediaPackStorage;
    await ST.initStorage();
    const blob = withMedia ? new Blob(['v50-image'], { type: 'image/png' }) : null;
    const svg = withMedia
      ? '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect data-edit-id="bg" width="800" height="600" fill="#111827"/><image href="media:m1" x="100" y="100" width="200" height="150" preserveAspectRatio="xMidYMid meet"/></svg>'
      : '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect data-edit-id="bg" width="800" height="600" fill="#111827"/></svg>';
    const project = {
      id,
      name,
      templateId: '01',
      width: 800,
      height: 600,
      svg,
      media: blob ? [{ id: 'm1', name: 'asset.png', type: 'image/png', size: blob.size, blob, width: 1, height: 1 }] : []
    };
    await ST.saveProject(project);
    return id;
  }, { id, name, withMedia });
}

async function projectList(p) {
  return p.evaluate(async () => {
    const ST = window.MediaPackStorage;
    return (await ST.listProjects()).map((x) => ({ id: x.id, name: x.name, media: (x.media || []).length }));
  });
}

function zipEntries(file) {
  const r = spawnSync('python3', ['-c', `
import sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as z:
    for n in z.namelist():
        print(n)
`, file], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(r.stderr || 'zip read failed');
  return r.stdout.split('\n').filter(Boolean);
}

async function main() {
  browser = await browserPromise;
  try {
    await test('PNG batch exports valid PNGs with manifest and embedded media', async () => {
      const { ctx, p, errors } = await newPage();
      const ids = [];
      try {
        await open(p);
        const a = 'v50-a-' + Math.random().toString(36).slice(2, 8);
        const b = 'v50-b-' + Math.random().toString(36).slice(2, 8);
        ids.push(a, b);
        await makeProject(p, a, 'Alpha PNG', true);
        await makeProject(p, b, 'Beta PNG', false);
        const out = await p.evaluate(async (ids) => {
          const r = await window.MediaPackEditor.exportProjectsBatch(ids, { format: 'png', download: false });
          const z = await window.MediaPackZip.readZip(new Uint8Array(await r.zip.arrayBuffer()));
          const manifest = JSON.parse(new TextDecoder().decode(z.find((e) => e.name === 'manifest.json').data));
          const png = z.find((e) => e.name.endsWith('.png'));
          const bmp = await createImageBitmap(new Blob([png.data], { type: 'image/png' }));
          return {
            count: r.count,
            manifest,
            entries: z.map((e) => ({ name: e.name, size: e.data.length })),
            signature: Array.from(png.data.slice(0, 8)),
            width: bmp.width,
            height: bmp.height
          };
        }, ids);
        assert.strictEqual(out.count, 2);
        assert.strictEqual(out.manifest.format, 'png');
        assert.strictEqual(out.manifest.count, 2);
        assert.ok(out.entries.some((e) => e.name === 'manifest.json'));
        assert.ok(out.entries.filter((e) => e.name.endsWith('.png')).length === 2);
        assert.deepStrictEqual(out.signature, [137, 80, 78, 71, 13, 10, 26, 10]);
        assert.strictEqual(out.width, 800);
        assert.strictEqual(out.height, 600);
        assert.ok(out.manifest.projects.every((x) => x.width === 800 && x.height === 600 && x.bytes > 1000));
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await p.evaluate(async (ids) => {
          const ST = window.MediaPackStorage;
          for (const id of ids) await ST.deleteProject(id);
        }, ids).catch(() => {});
        await ctx.close();
      }
    });

    await test('PNG batch honors maxDimension scaling', async () => {
      const { ctx, p } = await newPage();
      const a = 'v50-scale-' + Math.random().toString(36).slice(2, 8);
      try {
        await open(p);
        await makeProject(p, a, 'Scale PNG', true);
        const out = await p.evaluate(async (id) => {
          const r = await window.MediaPackEditor.exportProjectsBatch([id], { format: 'png', maxDimension: 400, download: false });
          const z = await window.MediaPackZip.readZip(new Uint8Array(await r.zip.arrayBuffer()));
          const manifest = JSON.parse(new TextDecoder().decode(z.find((e) => e.name === 'manifest.json').data));
          const png = z.find((e) => e.name.endsWith('.png'));
          const bmp = await createImageBitmap(new Blob([png.data], { type: 'image/png' }));
          return { manifest, width: bmp.width, height: bmp.height };
        }, a);
        assert.strictEqual(out.manifest.maxDimension, 400);
        assert.strictEqual(out.manifest.projects[0].width, 400);
        assert.strictEqual(out.manifest.projects[0].height, 300);
        assert.strictEqual(out.width, 400);
        assert.strictEqual(out.height, 300);
      } finally {
        await p.evaluate(async (id) => { await window.MediaPackStorage.deleteProject(id); }, a).catch(() => {});
        await ctx.close();
      }
    });

    await test('SVG batch remains available as a regression path', async () => {
      const { ctx, p, errors } = await newPage();
      const ids = [];
      try {
        await open(p);
        const a = 'v50-svg-' + Math.random().toString(36).slice(2, 8);
        ids.push(a);
        await makeProject(p, a, 'SVG Regression', true);
        const out = await p.evaluate(async (id) => {
          const r = await window.MediaPackEditor.exportProjectsBatch([id], { format: 'svg', download: false });
          const z = await window.MediaPackZip.readZip(new Uint8Array(await r.zip.arrayBuffer()));
          const manifest = JSON.parse(new TextDecoder().decode(z.find((e) => e.name === 'manifest.json').data));
          const svg = z.find((e) => e.name.endsWith('.svg'));
          return { count: r.count, manifest, svg: svg ? new TextDecoder().decode(svg.data) : '' };
        }, a);
        assert.strictEqual(out.count, 1);
        assert.strictEqual(out.manifest.format, 'svg');
        assert.ok(out.svg.includes('data:image/png;base64'));
        assert.ok(!out.svg.includes('media:m1'));
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await p.evaluate(async (ids) => {
          const ST = window.MediaPackStorage;
          for (const id of ids) await ST.deleteProject(id);
        }, ids).catch(() => {});
        await ctx.close();
      }
    });

    await test('UI format selector exports a downloadable ZIP', async () => {
      const { ctx, p, errors } = await newPage();
      const id = 'v50-ui-' + Math.random().toString(36).slice(2, 8);
      const zipPath = path.join(OUT, 'V5.0-ui.zip');
      try {
        await open(p);
        await makeProject(p, id, 'UI PNG', true);
        await p.evaluate(async (id) => { await window.MediaPackEditor.openStoredProject(id); }, id);
        await p.waitForTimeout(400);
        await p.selectOption('#batchFormat', 'png');
        assert.strictEqual(await p.inputValue('#batchFormat'), 'png');
        await p.evaluate(() => { window.confirm = () => true; });
        const downloadPromise = p.waitForEvent('download', { timeout: 20000 });
        await p.locator('#batchExport').click();
        const download = await downloadPromise;
        assert.ok(download.suggestedFilename().endsWith('.zip'));
        await download.saveAs(zipPath);
        const names = zipEntries(zipPath);
        assert.ok(names.includes('manifest.json'));
        assert.ok(names.some((n) => n.endsWith('.png')), names.join(','));
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await p.evaluate(async (id) => { await window.MediaPackStorage.deleteProject(id); }, id).catch(() => {});
        try { fs.rmSync(zipPath, { force: true }); } catch (_) {}
        await ctx.close();
      }
    });

    await test('PNG batch export does not modify source projects', async () => {
      const { ctx, p, errors } = await newPage();
      const ids = [];
      try {
        await open(p);
        const a = 'v50-immutable-' + Math.random().toString(36).slice(2, 8);
        const b = 'v50-immutable2-' + Math.random().toString(36).slice(2, 8);
        ids.push(a, b);
        await makeProject(p, a, 'Immutable A', true);
        await makeProject(p, b, 'Immutable B', false);
        const before = await projectList(p);
        await p.evaluate(async (ids) => {
          await window.MediaPackEditor.exportProjectsBatch(ids, { format: 'png', download: false });
        }, ids);
        const after = await projectList(p);
        assert.deepStrictEqual(after, before);
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await p.evaluate(async (ids) => {
          const ST = window.MediaPackStorage;
          for (const id of ids) await ST.deleteProject(id);
        }, ids).catch(() => {});
        await ctx.close();
      }
    });
  } finally {
    const passed = results.filter((r) => r.status === 'pass').length;
    const failed = results.filter((r) => r.status === 'fail');
    fs.writeFileSync(path.join(OUT, 'V5.0.json'), JSON.stringify({ results, passed, failed: failed.length }, null, 2));
    console.log(`\nV5.0 suite: ${passed}/${results.length} passed`);
    if (failed.length) for (const f of failed) console.log(`FAIL ${f.name}: ${f.error}`);
    await browser.close();
    process.exit(failed.length ? 1 : 0);
  }
}

main();