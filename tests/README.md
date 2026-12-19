# V4.1 tests — MEDIA STUDIO OS / BADRAN TECH

Regression/security suite for the V4.1 stability, security, identity, storage and
mediapack-limit work. The suite uses the app's own templates and one synthetic
fixture (`fixtures/photo.png`, 900×600). It does **not** read/upload or commit
user media, projects, identity logos, or personal data.

## Prerequisites

- Node.js 24+ (or a compatible Node with Playwright).
- Playwright 1.55 (declared in `package.json`; install only if your environment
  does not already provide it — this repo did not install new tools).
- Chromium. The runner uses `/usr/bin/chromium` when present and otherwise Playwright's
  bundled browser; override with `CHROMIUM_PATH=/path/to/chromium`.
- A local HTTP server (required for OPFS/service worker behavior; `file://` is
  not valid for these tests).

## Run

From the repository root:

```bash
python3 -m http.server 8765
# in another terminal:
NODE_PATH=/path/to/node_modules node tests/run-v41.js
```

With `npm install` in `tests/`:

```bash
cd tests
npm install
npm test
```

Override the app URL if needed:

```bash
BASE_URL=http://127.0.0.1:8765/studio/index.html node tests/run-v41.js
```

The runner writes `results/V4.1.json` with pass/fail, durations and the base URL.
It creates temporary download artifacts in the OS temp directory and removes them
after the run; it does not use `/tmp` for heavy storage.

## Coverage (9 tests)

1. Branding (`MEDIA STUDIO OS` / `BADRAN TECH`) and multi-identity persistence,
   switching, and import-as-new-copy behavior.
2. Dimension label, reset-to-original, and undo/redo history sync.
3. Import with an existing project id creates a protected copy and leaves the
   original project unchanged.
4. Light import placeholders preserve media id/file; relink replaces the
   placeholder, reuses the id, and saves.
5. Storage failure preserves the old project and reports full storage; near-full
   banner appears from mocked storage estimates.
6. Service worker scope is the app directory, and another app's cache on the same
   origin is not deleted.
7. Zip traversal (`../`) is rejected without creating a project.
8. SVG script/external-reference packs are refused without execution.
9. Export media count limit, declared media bytes limit, zip-bomb ratio, and
   chunked decompression cap are enforced.

## Known limitations / not covered here

- Real physical disk-full is not forced; the failure test injects
  `QuotaExceededError` at the persistence boundary and mocks `navigator.storage.
  estimate` for the near-full UI. A CDP quota-override test can be added later.
- Safari/iOS PWA installation and real-device touch/offline behavior are not
  covered (Chromium desktop only).
- V4.2 editor features (multi-select, grouping, guides, version history, touch
  polishing) are intentionally not tested until V4.1 is accepted.