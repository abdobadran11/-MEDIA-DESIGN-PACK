#!/usr/bin/env node
/**
 * MEDIA STUDIO OS — V4.7 project management suite (synthetic data only).
 * Covers copy isolation, rename persistence, search, media filter, sorting, and deleting a copy.
 *
 * Run: NODE_PATH=tests/node_modules node tests/run-v47.js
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
}

async function makeProject(p, id, name, withMedia) {
  return p.evaluate(async ({ id, name, withMedia }) => {
    const ST = window.MediaPackStorage;
    await ST.initStorage();
    const blob = withMedia ? new Blob(['v47-media'], { type: 'image/png' }) : null;
    const project = {
      id,
      name,
      templateId: '01',
      width: 800,
      height: 600,
      svg: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect data-edit-id="e0" x="40" y="40" width="200" height="120" fill="#1d4ed8"/></svg>',
      media: blob ? [{ id: 'm1', name: 'asset.png', type: 'image/png', size: blob.size, blob, width: 1, height: 1 }] : []
    };
    await ST.saveProject(project);
    return id;
  }, { id, name, withMedia });
}

async function names(p) {
  return p.evaluate(() => [...document.querySelectorAll('#projectList .project-item .pname')].map((n) => n.textContent));
}

async function main() {
  browser = await browserPromise;
  try {
    await test('copy creates isolated project with media and versions', async () => {
      const { ctx, p, errors } = await newPage();
      const ids = [];
      try {
        await open(p);
        const a = 'v47-src-' + Math.random().toString(36).slice(2,8);
        const b = 'v47-copy-' + Math.random().toString(36).slice(2,8);
        ids.push(a, b);
        await makeProject(p, a, 'Original', true);
        await p.evaluate(async (id) => {
          const ST = window.MediaPackStorage;
          await ST.saveProjectVersions(id, [{ id: 'v1', label: 'إصدار 1', date: new Date().toISOString(), xml: '<svg/>' }]);
        }, a);
        const copy = await p.evaluate(async (id) => window.MediaPackStorage.copyProject(id, 'Copy Name'), a);
        ids.push(copy.id);
        assert.notStrictEqual(copy.id, a);
        assert.strictEqual(copy.name, 'Copy Name');
        assert.strictEqual(copy.media.length, 1);

        const check = await p.evaluate(async ({ srcId, copyId }) => {
          const ST = window.MediaPackStorage;
          const src = await ST.loadProjectAssets(srcId);
          const copy = await ST.loadProjectAssets(copyId);
          return {
            srcMedia: src.media.length,
            copyMedia: copy.media.length,
            copyText: await copy.media[0].blob.text(),
            srcVersions: (await ST.loadProjectVersions(srcId))?.versions?.length || 0,
            copyVersions: (await ST.loadProjectVersions(copyId))?.versions?.length || 0
          };
        }, { srcId: a, copyId: copy.id });
        assert.strictEqual(check.srcMedia, 1);
        assert.strictEqual(check.copyMedia, 1);
        assert.strictEqual(check.copyText, 'v47-media');
        assert.strictEqual(check.srcVersions, 1);
        assert.strictEqual(check.copyVersions, 1);
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await p.evaluate(async (ids) => {
          const ST = window.MediaPackStorage;
          for (const id of ids) await ST.deleteProject(id);
        }, ids).catch(() => {});
        await ctx.close();
      }
    });

    await test('rename persists and updates the project record', async () => {
      const { ctx, p, errors } = await newPage();
      const ids = [];
      try {
        await open(p);
        const a = 'v47-ren-' + Math.random().toString(36).slice(2,8);
        ids.push(a);
        await makeProject(p, a, 'Before', false);
        await p.evaluate(async (id) => window.MediaPackStorage.renameProject(id, 'After Rename'), a);
        const loaded = await p.evaluate(async (id) => window.MediaPackStorage.loadProjectAssets(id), a);
        assert.strictEqual(loaded.name, 'After Rename');
        await p.reload({ waitUntil: 'networkidle' });
        await p.waitForFunction(() => document.getElementById('boot')?.classList.contains('hide'), null, { timeout: 25000 });
        const listed = await p.evaluate(async (id) => {
          const ST = window.MediaPackStorage;
          const all = await ST.listProjects();
          return all.find((x) => x.id === id)?.name || null;
        }, a);
        assert.strictEqual(listed, 'After Rename');
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await p.evaluate(async (ids) => {
          const ST = window.MediaPackStorage;
          for (const id of ids) await ST.deleteProject(id);
        }, ids).catch(() => {});
        await ctx.close();
      }
    });

    await test('project search filters by name', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        await makeProject(p, 'v47-s1-' + Math.random().toString(36).slice(2,8), 'Zebra Alpha', true);
        await makeProject(p, 'v47-s2-' + Math.random().toString(36).slice(2,8), 'Mango Beta', false);
        await makeProject(p, 'v47-s3-' + Math.random().toString(36).slice(2,8), 'Kiwi Gamma', true);
        await p.click('[data-tab="storage"]');
        await p.waitForFunction(() => document.querySelectorAll('#projectList .project-item').length >= 3, null, { timeout: 10000 });
        await p.fill('#projectSearch', 'alpha');
        await p.waitForFunction(() => document.querySelectorAll('#projectList .project-item').length === 1, null, { timeout: 5000 });
        assert.ok((await names(p))[0].includes('Zebra Alpha'));
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });

    await test('media filter and name sorting work together', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        await makeProject(p, 'v47-f1-' + Math.random().toString(36).slice(2,8), 'Zulu Media', true);
        await makeProject(p, 'v47-f2-' + Math.random().toString(36).slice(2,8), 'Alpha None', false);
        await makeProject(p, 'v47-f3-' + Math.random().toString(36).slice(2,8), 'Mike Media', true);
        await p.click('[data-tab="storage"]');
        await p.waitForFunction(() => document.querySelectorAll('#projectList .project-item').length >= 3, null, { timeout: 10000 });
        await p.selectOption('#projectSort', 'name');
        await p.waitForFunction(() => document.querySelectorAll('#projectList .project-item').length === 3, null, { timeout: 5000 });
        assert.deepStrictEqual(await names(p), ['Alpha None', 'Mike Media', 'Zulu Media']);
        await p.selectOption('#projectFilter', 'media');
        await p.waitForTimeout(250);
        await p.waitForFunction(() => document.querySelectorAll('#projectList .project-item').length === 2, null, { timeout: 5000 });
        assert.deepStrictEqual(await names(p), ['Mike Media', 'Zulu Media']);
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });

    await test('deleting a copy leaves the original intact', async () => {
      const { ctx, p, errors } = await newPage();
      const ids = [];
      try {
        await open(p);
        const a = 'v47-del-' + Math.random().toString(36).slice(2,8);
        ids.push(a);
        await makeProject(p, a, 'Keep Me', true);
        const copy = await p.evaluate(async (id) => window.MediaPackStorage.copyProject(id, 'Delete Copy'), a);
        ids.push(copy.id);
        await p.evaluate(async (id) => window.MediaPackStorage.deleteProject(id), copy.id);
        const still = await p.evaluate(async (id) => !!(await window.MediaPackStorage.loadProjectAssets(id)), a);
        assert.strictEqual(still, true);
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
    fs.writeFileSync(path.join(OUT, 'V4.7.json'), JSON.stringify({ results, passed, failed: failed.length }, null, 2));
    console.log(`\nV4.7 suite: ${passed}/${results.length} passed`);
    if (failed.length) for (const f of failed) console.log(`FAIL ${f.name}: ${f.error}`);
    await browser.close();
    process.exit(failed.length ? 1 : 0);
  }
}

main();