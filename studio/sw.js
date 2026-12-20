/* sw.js — white-label offline shell + catalog precache.
   Cache names/prefixes come from the deployment's settings file so separate
   institutions never share a cache. Only this app's prefix is removed. */
const DEFAULT_CONFIG = {
  serviceWorker: {
    cacheName: 'media-studio-os-v4.1',
    cachePrefix: 'media-studio-os-'
  }
};
const ASSETS = [
  "./", "./index.html", "./css/studio.css",
  "js/util.js", "js/zip.js", "js/mediapack.js", "js/storage.js",
  "js/catalog.js", "js/white-label.js", "js/editor.js", "js/identity.js",
  "js/image-studio.js", "js/print-studio.js", "js/video-studio.js", "js/app.js",
  "./white-label.config.json", "./manifest.webmanifest",
  "./icons/icon.svg", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/maskable-512.png",
  "../preview.jpg",
  "fonts/Cairo-400.ttf", "fonts/Cairo-700.ttf", "fonts/Cairo-900.ttf",
  "../parts.json",
  "../pack/part-000.txt", "../pack/part-001.txt", "../pack/part-002.txt", "../pack/part-003.txt",
  "../pack/part-004.txt", "../pack/part-005.txt", "../pack/part-006.txt", "../pack/part-007.txt",
  "../pack/part-008.txt", "../pack/part-009.txt", "../pack/part-010.txt", "../pack/part-011.txt",
  "../pack/part-012.txt", "../pack/part-013.txt", "../pack/part-014.txt", "../pack/part-015.txt",
  "../pack/part-016.txt", "../pack/part-017.txt", "../pack/part-018.txt", "../pack/part-019.txt",
  "../pack/part-020.txt", "../pack/part-021.txt", "../pack/part-022.txt", "../pack/part-023.txt",
  "../pack/part-024.txt", "../pack/part-025.txt", "../pack/part-026.txt", "../pack/part-027.txt",
  "../pack/part-028.txt", "../pack/part-029.txt", "../pack/part-030.txt", "../pack/part-031.txt",
  "../pack/part-032.txt", "../pack/part-033.txt", "../pack/part-034.txt", "../pack/part-035.txt",
  "../pack/part-036.txt"
];

let ACTIVE_CACHE = null;
let ACTIVE_PREFIX = null;
let PARENT_ASSETS = false;
let CONFIG_OK = false;

async function readConfig() {
  try {
    const res = await fetch(new URL('white-label.config.json', self.location.href), { cache: 'no-store' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const cfg = await res.json();
    const cacheName = cfg.serviceWorker?.cacheName;
    const cachePrefix = cfg.serviceWorker?.cachePrefix;
    if (!cacheName || !cachePrefix || !String(cachePrefix).endsWith('-')) {
      // Invalid settings must never be interpreted as "delete everything with
      // the default prefix" during activation.
      throw new Error('invalid service-worker cache settings');
    }
    return { ok: true, cacheName, cachePrefix, parentAssets: Boolean(cfg.serviceWorker?.parentAssets) };
  } catch (_) {
    return { cacheName: null, cachePrefix: null, parentAssets: false, ok: false };
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cfg = await readConfig();
    // Never install into the default cache or another institution's cache
    // when settings are incomplete/invalid: fail installation instead of
    // activating a worker that could read, write, or purge shared caches.
    if (!cfg.ok) throw new Error('invalid service-worker cache settings');
    CONFIG_OK = true;
    ACTIVE_CACHE = cfg.cacheName;
    ACTIVE_PREFIX = cfg.cachePrefix;
    PARENT_ASSETS = cfg.parentAssets;
    const cache = await caches.open(ACTIVE_CACHE);
    await cache.addAll(ASSETS);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const cfg = await readConfig();
    if (!cfg.ok) {
      CONFIG_OK = false;
      // Do not purge or claim with unvalidated settings; keep the previous
      // worker/cache state intact instead of touching another institution.
      throw new Error('invalid service-worker cache settings');
    }
    CONFIG_OK = true;
    ACTIVE_CACHE = cfg.cacheName;
    ACTIVE_PREFIX = cfg.cachePrefix;
    PARENT_ASSETS = cfg.parentAssets;
    const keys = await caches.keys();
    // Remove only this app's own cache generations; never touch other apps on the origin.
    await Promise.all(keys.filter((k) => k !== ACTIVE_CACHE && k.startsWith(ACTIVE_PREFIX)).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

async function handleFetch(event, req) {
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return fetch(req);
  // Keep the worker scoped to this app directory even if registration is broad.
  const appScope = new URL("./", self.location.href).pathname;
  const parentRoot = new URL("../", self.location.href).pathname;
  const rootCatalog = url.pathname === "/parts.json" || url.pathname.startsWith("/pack/") || url.pathname === "/preview.jpg";
  if (!url.pathname.startsWith(appScope) && !(PARENT_ASSETS && url.pathname.startsWith(parentRoot)) && !rootCatalog) return fetch(req);
  const cache = await caches.open(ACTIVE_CACHE || DEFAULT_CONFIG.serviceWorker.cacheName);
  const hit = await cache.match(req, { ignoreSearch: true });
  if (hit) {
    if (ASSETS.some((a) => a === './' || a === './index.html' || a.includes('part-') || a === '../parts.json')) {
      fetch(req).then((r) => { if (r && r.ok) cache.put(req, r.clone()); }).catch(() => {});
    }
    return hit;
  }
  try {
    const res = await fetch(req);
    if (res && res.ok) cache.put(req, res.clone());
    return res;
  } catch (e) {
    if (req.mode === 'navigate') return cache.match('./index.html');
    return new Response('Offline', { status: 503, statusText: 'Offline' });
  }
}

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  // CONFIG_OK is module state: after a browser restart the worker is reloaded
  // and starts false. Re-read the deployment config before serving anything,
  // and refuse if it is still incomplete/invalid, rather than trusting a stale
  // in-memory flag or touching another institution's cache.
  event.respondWith((async () => {
    if (!CONFIG_OK) {
      const cfg = await readConfig();
      if (!cfg.ok) {
        // No valid deployment config: refuse to answer from any cache, including
        // a default/shared one, rather than leaking another institution's bytes.
        return new Response('Offline', { status: 503, statusText: 'Offline' });
      }
      CONFIG_OK = true;
      ACTIVE_CACHE = cfg.cacheName;
      ACTIVE_PREFIX = cfg.cachePrefix;
      PARENT_ASSETS = cfg.parentAssets;
    }
    return handleFetch(event, req);
  })());
});