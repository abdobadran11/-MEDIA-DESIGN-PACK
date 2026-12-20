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
    await test('PNG batch pixels match source shapes', async () => {
      const { ctx, p, errors } = await newPage();
      const id = 'v50-pixel-' + Math.random().toString(36).slice(2, 8);
      try {
        await open(p);
        await p.evaluate(async (id) => {
          const ST = window.MediaPackStorage;
          await ST.initStorage();
          const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="300" viewBox="0 0 400 300"><rect width="400" height="300" fill="#111827"/><rect x="100" y="80" width="200" height="140" fill="#dc2626"/></svg>';
          await ST.saveProject({ id, name: 'Pixel PNG', templateId: '01', width: 400, height: 300, svg, media: [] });
        }, id);
        const out = await p.evaluate(async (id) => {
          const r = await window.MediaPackEditor.exportProjectsBatch([id], { format: 'png', download: false });
          const z = await window.MediaPackZip.readZip(new Uint8Array(await r.zip.arrayBuffer()));
          const manifest = JSON.parse(new TextDecoder().decode(z.find((e) => e.name === 'manifest.json').data));
          const png = z.find((e) => e.name.endsWith('.png'));
          const bmp = await createImageBitmap(new Blob([png.data], { type: 'image/png' }));
          const c = document.createElement('canvas');
          c.width = bmp.width; c.height = bmp.height;
          const cx = c.getContext('2d');
          cx.drawImage(bmp, 0, 0);
          const px = (x, y) => Array.from(cx.getImageData(x, y, 1, 1).data);
          return {
            manifest,
            width: bmp.width,
            height: bmp.height,
            bg: px(20, 20),
            rect: px(200, 150),
            outside: px(350, 250)
          };
        }, id);
        assert.strictEqual(out.width, 400);
        assert.strictEqual(out.height, 300);
        assert.strictEqual(out.manifest.projects.length, 1);
        const close = (a, b, tol = 14) => a.length === b.length && a.every((v, i) => Math.abs(v - b[i]) <= tol);
        assert(close(out.bg, [17, 24, 39, 255]), `background pixel mismatch: ${out.bg}`);
        assert(close(out.rect, [220, 38, 38, 255]), `rect pixel mismatch: ${out.rect}`);
        assert(close(out.outside, [17, 24, 39, 255]), `outside pixel mismatch: ${out.outside}`);
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await p.evaluate(async (id) => { await window.MediaPackStorage.deleteProject(id); }, id).catch(() => {});
        await ctx.close();
      }
    });

    await test('PNG batch deduplicates sanitized filenames inside ZIP', async () => {
      const { ctx, p, errors } = await newPage();
      const ids = [];
      try {
        await open(p);
        for (const name of ['A/B', 'A:B', 'A?B', 'A*B']) {
          const id = 'v50-collide-' + Math.random().toString(36).slice(2, 8);
          ids.push(id);
          await makeProject(p, id, name, false);
        }
        const out = await p.evaluate(async (ids) => {
          const r = await window.MediaPackEditor.exportProjectsBatch(ids, { format: 'svg', download: false });
          const z = await window.MediaPackZip.readZip(new Uint8Array(await r.zip.arrayBuffer()));
          const manifest = JSON.parse(new TextDecoder().decode(z.find((e) => e.name === 'manifest.json').data));
          return { count: r.count, manifest, entries: z.map((e) => e.name) };
        }, ids);
        assert.strictEqual(out.count, 4);
        assert.strictEqual(out.manifest.projects.length, 4);
        const files = out.manifest.projects.map((x) => x.file);
        assert.strictEqual(new Set(files).size, 4, `duplicate paths: ${files.join(', ')}`);
        assert.ok(out.entries.filter((n) => n.endsWith('.svg')).length === 4);
        assert.strictEqual(new Set(out.entries).size, out.entries.length, 'ZIP contains duplicate entry names');
        assert.ok(out.manifest.projects.every((x) => out.entries.includes(x.file)));
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await p.evaluate(async (ids) => {
          const ST = window.MediaPackStorage;
          for (const id of ids) await ST.deleteProject(id);
        }, ids).catch(() => {});
        await ctx.close();
      }
    });

    await test('batch export overlaps autosave without losing edits', async () => {
      const { ctx, p, errors } = await newPage();
      const ids = [];
      try {
        await open(p);
        const target = 'v50-race-' + Math.random().toString(36).slice(2, 8);
        ids.push(target);
        for (let i = 0; i < 4; i++) {
          const id = 'v50-race-' + i + '-' + Math.random().toString(36).slice(2, 8);
          ids.push(id);
          await makeProject(p, id, `Race ${i}`, false);
        }
        await p.evaluate(async (id) => {
          const ST = window.MediaPackStorage;
          await ST.initStorage();
          const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect data-edit-id="bg" width="800" height="600" fill="#111827"/><text data-edit-id="t1" x="40" y="100" font-size="40" fill="#fff">old</text></svg>';
          await ST.saveProject({ id, name: 'Autosave Race', templateId: '01', width: 800, height: 600, svg, media: [] });
        }, target);
        await p.evaluate(async (id) => { await window.MediaPackEditor.openStoredProject(id); }, target);
        await p.waitForTimeout(400);
        await p.locator('#preview [data-edit-id="t1"]').click();
        await p.fill('#textValue', 'autosave-race');
        await p.waitForTimeout(100);
        await p.evaluate(() => {
          const ST = window.MediaPackStorage;
          window.__origSave = ST.saveProject;
          window.__saveCalls = 0;
          ST.saveProject = async (proj) => {
            window.__saveCalls += 1;
            await new Promise((r) => setTimeout(r, 2500));
            return window.__origSave(proj);
          };
        });
        const out = await p.evaluate(async (ids) => {
          const r = await window.MediaPackEditor.exportProjectsBatch(ids, { format: 'png', download: false });
          return { count: r.count, manifest: r.manifest };
        }, ids);
        await p.waitForFunction(() => window.__saveCalls > 0, null, { timeout: 10000 });
        await p.waitForFunction(() => (document.getElementById('saveStatus')?.textContent || '').includes('تم الحفظ'), null, { timeout: 15000 }).catch(() => {});
        const saved = await p.evaluate(async (id) => {
          const proj = await window.MediaPackStorage.loadProjectAssets(id);
          return { svg: proj?.svg || '', status: document.getElementById('saveStatus')?.textContent || '' };
        }, target);
        assert.strictEqual(out.count, ids.length);
        assert(saved.svg.includes('autosave-race'), 'edit lost while export overlapped autosave');
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await p.evaluate(async (ids) => {
          const ST = window.MediaPackStorage;
          for (const id of ids) await ST.deleteProject(id);
        }, ids).catch(() => {});
        await ctx.close();
      }
    });

    await test('performance budgets for boot and PNG batch export', async () => {
      const { ctx, p, errors } = await newPage();
      const ids = [];
      try {
        const t0 = Date.now();
        await open(p);
        const bootMs = Date.now() - t0;
        for (let i = 0; i < 8; i++) {
          const id = 'v50-perf-' + i + '-' + Math.random().toString(36).slice(2, 8);
          ids.push(id);
          await makeProject(p, id, `Perf ${i}`, false);
        }
        const t1 = Date.now();
        const out = await p.evaluate(async (ids) => {
          const r = await window.MediaPackEditor.exportProjectsBatch(ids, { format: 'png', download: false });
          return { count: r.count };
        }, ids);
        const batchMs = Date.now() - t1;
        fs.writeFileSync(path.join(OUT, 'V5.0-perf.json'), JSON.stringify({ bootMs, batchMs, count: out.count }, null, 2));
        assert.ok(bootMs < 20000, `boot budget exceeded: ${bootMs}ms`);
        assert.ok(batchMs < 60000, `batch budget exceeded: ${batchMs}ms`);
        assert.strictEqual(out.count, 8);
        assert.ok(errors.length === 0, errors.join(' | '));
        console.log(`PERF boot=${bootMs}ms batch=${batchMs}ms count=${out.count}`);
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