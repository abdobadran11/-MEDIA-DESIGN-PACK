#!/usr/bin/env node
/**
 * MEDIA STUDIO OS — V4.2 editor interaction suite (synthetic data only).
 *
 * Prerequisites: serve repo root on :8765, Playwright 1.55 available.
 * Run: NODE_PATH=/tmp/pwtest/node_modules node tests/run-v42.js
 *
 * Exercises multi-select, group/ungroup, align/distribute, lock, duplicate/delete,
 * keyboard shortcuts and multi-mode. No real user projects/media are read.
 */
'use strict';

const { chromium } = require('playwright');
const fs = require('fs');
const os = require('os');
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

async function newPage(options = {}) {
  const ctx = await browser.newContext({
    viewport: { width: 1440, height: 1000 },
    acceptDownloads: true,
    ...options
  });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(e.message));
  return { ctx, p, errors };
}

async function open(p) {
  await p.goto(DEFAULT, { waitUntil: 'networkidle' });
  await p.waitForFunction(() => document.getElementById('boot')?.classList.contains('hide'), null, { timeout: 25000 });
  await p.click('[data-tab="editor"]');
  await p.waitForTimeout(500);
}

async function makeProject(p, marker) {
  await p.click('[data-tab="catalog"]');
  await p.waitForTimeout(250);
  await p.locator('#catalogGrid .card button.primary').first().click();
  await p.waitForTimeout(1400);
  await p.locator('#layers .layer').first().click();
  await p.fill('#textValue', marker);
  await p.waitForTimeout(250);
  await p.click('#saveProject');
  await p.waitForTimeout(1400);
  await p.click('[data-tab="editor"]');
  await p.waitForTimeout(400);
}

async function setupShapes(p, n = 3) {
  await p.evaluate((count) => {
    const svg = document.querySelector('#preview svg');
    if (!svg) throw new Error('SVG not found');
    svg.querySelectorAll('[data-edit-id]').forEach((el) => el.remove());
    svg.querySelectorAll('#layer-background').forEach((el) => el.remove());
    for (let i = 0; i < count; i++) {
      const r = document.createElementNS('http://www.w3.org/2000/svg', 'rect');
      r.setAttribute('x', String(80 + i * 160));
      r.setAttribute('y', '120');
      r.setAttribute('width', '120');
      r.setAttribute('height', '80');
      r.setAttribute('fill', ['#1d4ed8', '#0f766e', '#b45309'][i % 3]);
      r.setAttribute('data-edit-id', `e${i}`);
      r.setAttribute('data-name', `عنصر ${i + 1}`);
      svg.appendChild(r);
    }
  }, n);
  await p.waitForTimeout(150);
}

async function selectThree(p) {
  const els = p.locator('#preview svg [data-edit-id]');
  for (let i = 0; i < 3; i++) {
    await els.nth(i).click({ modifiers: ['Shift'] });
    await p.waitForTimeout(80);
  }
}

async function boxes(p) {
  return p.evaluate(() => {
    const svg = document.querySelector('#preview svg');
    const sr = svg.getBoundingClientRect();
    return [...document.querySelectorAll('#preview svg [data-name^="عنصر "]')]
      .map((el) => {
        const r = el.getBoundingClientRect();
        return {
          id: el.getAttribute('data-edit-id'),
          x: r.left - sr.left,
          y: r.top - sr.top,
          w: r.width,
          h: r.height,
        };
      })
      .sort((a, b) => a.x - b.x);
  });
}

async function main() {
  browser = await browserPromise;
  try {
    await test('multi-select: shift-click adds elements and shows multi actions', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        await makeProject(p, 'v42-multi');
        await setupShapes(p, 3);
        await selectThree(p);
        assert.match(await p.textContent('#selectedName'), /3 عناصر/);
        assert.ok(!(await p.locator('#multiBar').getAttribute('class')).includes('hide'));
        const count = await p.locator('#preview svg [data-edit-id]').count();
        assert.strictEqual(count, 3);
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });

    await test('group and ungroup selected elements', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        await makeProject(p, 'v42-group');
        await setupShapes(p, 3);
        await selectThree(p);
        await p.click('#multiGroup');
        await p.waitForTimeout(250);
        const grouped = await p.evaluate(() => {
          const g = document.querySelector('#preview svg g[data-edit-id][data-name="مجموعة"]');
          return g ? { children: g.children.length, topLevel: document.querySelectorAll('#preview svg > [data-edit-id]').length } : null;
        });
        assert.ok(grouped, 'group not found');
        assert.strictEqual(grouped.children, 3);
        assert.strictEqual(grouped.topLevel, 1);
        await p.click('#multiUngroup');
        await p.waitForTimeout(250);
        const after = await p.evaluate(() => ({
          group: !!document.querySelector('#preview svg g[data-edit-id][data-name="مجموعة"]'),
          topLevel: document.querySelectorAll('#preview svg > [data-edit-id]').length,
        }));
        assert.strictEqual(after.group, false);
        assert.strictEqual(after.topLevel, 3);
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });

    await test('align and distribute multi-selection', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        await makeProject(p, 'v42-align');
        await setupShapes(p, 3);
        await selectThree(p);
        await p.selectOption('#alignMode', 'left');
        await p.click('#multiAlign');
        await p.waitForTimeout(200);
        const aligned = await boxes(p);
        assert.ok(Math.abs(aligned[0].x - aligned[1].x) < 0.01);
        assert.ok(Math.abs(aligned[0].x - aligned[2].x) < 0.01);
        await setupShapes(p, 3);
        await selectThree(p);
        await p.click('#multiDistribute');
        await p.waitForTimeout(200);
        const dist = await boxes(p);
        const gaps = dist.slice(1).map((b, i) => b.x - (dist[i].x + dist[i].w));
        assert.ok(Math.abs(gaps[0] - gaps[1]) < 0.01, `gaps unequal: ${gaps}`);
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });

    await test('lock, duplicate-all and delete-all with undo', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        await makeProject(p, 'v42-lock');
        await setupShapes(p, 3);
        await selectThree(p);
        await p.click('#multiLock');
        assert.ok(await p.evaluate(() => [...document.querySelectorAll('#preview svg [data-name^="عنصر "]')].every((el) => el.getAttribute('data-lock') === 'true')));
        await p.click('#multiLock');
        assert.ok(await p.evaluate(() => [...document.querySelectorAll('#preview svg [data-name^="عنصر "]')].every((el) => !el.hasAttribute('data-lock'))));
        const before = await p.locator('#preview svg [data-name^="عنصر "]').count();
        assert.strictEqual(before, 3);
        await p.click('#multiDelete');
        assert.strictEqual(await p.locator('#preview svg [data-name^="عنصر "]').count(), 0);
        await p.keyboard.press('ControlOrMeta+z');
        await p.waitForTimeout(250);
        assert.strictEqual(await p.locator('#preview svg [data-name^="عنصر "]').count(), 3);
        await selectThree(p);
        await p.click('#multiDuplicate');
        assert.strictEqual(await p.locator('#preview svg [data-name^="عنصر "]').count(), 6);
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });

    await test('keyboard group/ungroup and multi-mode tapping', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        await makeProject(p, 'v42-keys');
        await setupShapes(p, 3);
        await selectThree(p);
        await p.keyboard.press('ControlOrMeta+g');
        await p.waitForTimeout(200);
        assert.ok(await p.evaluate(() => !!document.querySelector('#preview svg g[data-edit-id][data-name="مجموعة"]')));
        await p.keyboard.press('ControlOrMeta+Shift+g');
        await p.waitForTimeout(200);
        assert.ok(await p.evaluate(() => !document.querySelector('#preview svg g[data-edit-id][data-name="مجموعة"]')));
        await p.click('#multiToggle');
        assert.ok(await p.locator('#multiToggle').evaluate((el) => el.classList.contains('active')));
        const els = p.locator('#preview svg [data-edit-id]');
        await els.nth(0).click();
        await els.nth(1).click();
        assert.match(await p.textContent('#selectedName'), /2 عناصر/);
        await els.nth(2).click();
        assert.match(await p.textContent('#selectedName'), /3 عناصر/);
        await p.click('#multiToggle');
        await els.nth(0).click();
        assert.match(await p.textContent('#selectedName'), /عنصر 1/);
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });

    await test('undo/redo survives grouping and multi delete', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        await makeProject(p, 'v42-history');
        await setupShapes(p, 3);
        await selectThree(p);
        await p.click('#multiGroup');
        await p.waitForTimeout(200);
        await p.keyboard.press('ControlOrMeta+z');
        await p.waitForTimeout(250);
        assert.strictEqual(await p.locator('#preview svg [data-edit-id]').count(), 3);
        await p.keyboard.press('ControlOrMeta+Shift+z');
        await p.waitForTimeout(250);
        assert.ok(await p.evaluate(() => !!document.querySelector('#preview svg g[data-edit-id][data-name="مجموعة"]')));
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });

    await test('version history saves and restores a snapshot', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        await makeProject(p, 'v42-versions');
        await setupShapes(p, 3);
        await selectThree(p);
        await p.click('#versionBtn');
        await p.click('#saveVersion');
        await p.click('#closeVersions');
        await p.evaluate(() => {
          const el = document.querySelector('[data-edit-id="e0"]');
          el.setAttribute('transform', 'translate(37 51)');
        });
        await p.click('#versionBtn');
        await p.locator('#versionList [data-version="0"]').click();
        await p.waitForTimeout(300);
        assert.strictEqual(
          await p.evaluate(() => document.querySelector('[data-edit-id="e0"]')?.getAttribute('transform') || null),
          null,
        );
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });

    await test('snap-to-grid during pointer drag', async () => {
      const { ctx, p, errors } = await newPage();
      try {
        await open(p);
        await makeProject(p, 'v42-snap');
        await setupShapes(p, 3);
        const box = await p.locator('#preview svg [data-edit-id="e0"]').boundingBox();
        await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
        await p.mouse.down();
        await p.mouse.move(box.x + box.width / 2 + 45, box.y + box.height / 2 + 45, { steps: 6 });
        await p.mouse.up();
        await p.waitForTimeout(250);
        const tr = await p.evaluate(() => document.querySelector('[data-edit-id="e0"]')?.getAttribute('transform') || '');
        const nums = [...tr.matchAll(/-?\d+(?:\.\d+)?/g)].map(Number);
        assert.ok(nums.length >= 2, `unexpected transform: ${tr}`);
        assert.ok(nums.every((n) => Math.abs(n % 20) < 0.01), `not snapped to 20px grid: ${tr}`);
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });

    await test('touch multi-select taps elements', async () => {
      const { ctx, p, errors } = await newPage({ hasTouch: true });
      try {
        await open(p);
        await makeProject(p, 'v42-touch');
        await setupShapes(p, 3);
        await p.click('#multiToggle');
        const els = p.locator('#preview svg [data-edit-id]');
        await els.nth(0).tap();
        await els.nth(1).tap();
        assert.match(await p.textContent('#selectedName'), /2 عناصر/);
        assert.ok(errors.length === 0, errors.join(' | '));
      } finally {
        await ctx.close();
      }
    });
  } finally {
    const passed = results.filter((r) => r.status === 'pass').length;
    const failed = results.filter((r) => r.status === 'fail');
    fs.writeFileSync(path.join(OUT, 'V4.2.json'), JSON.stringify({ results, passed, failed: failed.length }, null, 2));
    console.log(`\nV4.2 suite: ${passed}/${results.length} passed`);
    if (failed.length) {
      for (const f of failed) console.log(`FAIL ${f.name}: ${f.error}`);
    }
    await browser.close();
    process.exit(failed.length ? 1 : 0);
  }
}

main();