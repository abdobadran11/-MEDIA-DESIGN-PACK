#!/usr/bin/env node
/**
 * MEDIA STUDIO OS — V4.9 Professional batch-export suite (synthetic data only).
 * Covers batch ZIP/SVG export, embedded media, manifest integrity, rejection of missing projects,
 * and the storage-panel UI action.
 *
 * Run: NODE_PATH=tests/node_modules node tests/run-v49.js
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
  await p.waitForTimeout(300);
}

async function makeProject(p, id, name, withMedia) {
  return p.evaluate(async ({ id, name, withMedia }) => {
    const ST = window.MediaPackStorage;
    await ST.initStorage();
    const blob = withMedia ? new Blob(['v49-image'], { type: 'image/png' }) : null;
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

async function main() {
  browser = await browserPromise;
  try {
    await test('batch export embeds media and writes manifest', async () => {
      const { ctx, p, errors } = await newPage();
      const ids = [];
      try {
        await open(p);
        const a = 'v49-a-' + Math.random().toString(36).slice(2, 8);
        const b = 'v49-b-' + Math.random().toString(36).slice(2, 8);
        ids.push(a, b);
        await makeProject(p, a, 'Alpha With Media', true);
        await makeProject(p, b, 'Beta No Media', false);
        const out = await p.evaluate(async (ids) => {
          const r = await window.MediaPackEditor.exportProjectsBatch(ids, { download: false });
          const z = await window.MediaPackZip.readZip(new Uint8Array(await r.zip.arrayBuffer()));
          const manifest = JSON.parse(new TextDecoder().decode(z.find((e) => e.name === 'manifest.json').data));
          const svg = z.find((e) => e.name.endsWith('.svg'));
          return {
            count: r.count,
            manifest,
            entries: z.map((e) => ({ name: e.name, size: e.data.length })),
            svg: svg ? new TextDecoder().decode(svg.data) : ''
          };
        }, ids);
        assert.strictEqual(out.count, 2);
        assert.strictEqual(out.manifest.count, 2);
        assert.strictEqual(out.manifest.projects.length, 2);
        assert.ok(out.entries.some((e) => e.name === 'manifest.json'));
        assert.ok(out.entries.some((e) => e.name.endsWith('.svg')));
        assert.ok(out.svg.includes('data:image/png;base64'));
        assert.ok(!out.svg.includes('media:m1'));
        assert.ok(out.manifest.projects.every((x) => x.id && x.name && x.width === 800 && x.height === 600));
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await p.evaluate(async (ids) => {
          const ST = window.MediaPackStorage;
          for (const id of ids) await ST.deleteProject(id);
        }, ids).catch(() => {});
        await ctx.close();
      }
    });

    await test('batch export rejects nonexistent/missing projects', async () => {
      const { ctx, p } = await newPage();
      try {
        await open(p);
        const err = await p.evaluate(async () => {
          try {
            await window.MediaPackEditor.exportProjectsBatch(['does-not-exist'], { download: false });
            return null;
          } catch (e) {
            return e.message;
          }
        });
        assert.ok(err, 'expected rejection for missing project');
        assert.ok(/لا توجد وسائط/.test(err));
      } finally {
        await ctx.close();
      }
    });

    await test('batch export does not modify source projects', async () => {
      const { ctx, p, errors } = await newPage();
      const ids = [];
      try {
        await open(p);
        const a = 'v49-c-' + Math.random().toString(36).slice(2, 8);
        const b = 'v49-d-' + Math.random().toString(36).slice(2, 8);
        ids.push(a, b);
        await makeProject(p, a, 'Stable A', true);
        await makeProject(p, b, 'Stable B', true);
        const before = await projectList(p);
        await p.evaluate(async (ids) => {
          await window.MediaPackEditor.exportProjectsBatch(ids, { download: false });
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

    await test('storage panel exposes batch export action', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        const uid = 'v49-ui-' + Math.random().toString(36).slice(2, 8);
        await makeProject(p, uid, 'UI Batch', true);
        await p.evaluate(async (id) => { await window.MediaPackEditor.openStoredProject(id); }, uid);
        await p.waitForTimeout(500);
        const btn = p.locator('#batchExport');
        assert.strictEqual(await btn.count(), 1);
        await p.evaluate(() => { window.confirm = () => true; });
        const downloadPromise = p.waitForEvent('download', { timeout: 15000 });
        await btn.click();
        const download = await downloadPromise;
        assert.ok(download.suggestedFilename().endsWith('.zip'));
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });
  } finally {
    const passed = results.filter((r) => r.status === 'pass').length;
    const failed = results.filter((r) => r.status === 'fail');
    fs.writeFileSync(path.join(OUT, 'V4.9.json'), JSON.stringify({ results, passed, failed: failed.length }, null, 2));
    console.log(`\nV4.9 suite: ${passed}/${results.length} passed`);
    if (failed.length) for (const f of failed) console.log(`FAIL ${f.name}: ${f.error}`);
    await browser.close();
    process.exit(failed.length ? 1 : 0);
  }
}

main();