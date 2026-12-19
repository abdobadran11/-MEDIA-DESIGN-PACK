/* sw.js — V4 offline shell + catalog precache. Local-first. */
const CACHE = 'media-studio-os-v4.1';
const CACHE_PREFIX = 'media-studio-os-';
const ASSETS = ["./", "./index.html", "./css/studio.css", "js/util.js", "js/zip.js", "js/mediapack.js", "js/storage.js", "js/catalog.js", "js/editor.js", "js/identity.js", "js/image-studio.js", "js/print-studio.js", "js/video-studio.js", "js/app.js", "./manifest.webmanifest", "./icons/icon.svg", "./icons/icon-192.png", "./icons/icon-512.png", "./icons/maskable-512.png", "../parts.json", "../pack/part-000.txt", "../pack/part-001.txt", "../pack/part-002.txt", "../pack/part-003.txt", "../pack/part-004.txt", "../pack/part-005.txt", "../pack/part-006.txt", "../pack/part-007.txt", "../pack/part-008.txt", "../pack/part-009.txt", "../pack/part-010.txt", "../pack/part-011.txt", "../pack/part-012.txt", "../pack/part-013.txt", "../pack/part-014.txt", "../pack/part-015.txt", "../pack/part-016.txt", "../pack/part-017.txt", "../pack/part-018.txt", "../pack/part-019.txt", "../pack/part-020.txt", "../pack/part-021.txt", "../pack/part-022.txt", "../pack/part-023.txt", "../pack/part-024.txt", "../pack/part-025.txt", "../pack/part-026.txt", "../pack/part-027.txt", "../pack/part-028.txt", "../pack/part-029.txt", "../pack/part-030.txt", "../pack/part-031.txt", "../pack/part-032.txt", "../pack/part-033.txt", "../pack/part-034.txt", "../pack/part-035.txt", "../pack/part-036.txt"];

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    await cache.addAll(ASSETS);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    // Remove only this app's own cache generations; never touch other apps on the origin.
    await Promise.all(keys.filter(k => k !== CACHE && k.startsWith(CACHE_PREFIX)).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  // Keep the worker scoped to this app directory even if registration is broad.
  const appScope = new URL("./", self.location.href).pathname;
  if (!url.pathname.startsWith(appScope)) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const hit = await cache.match(req, { ignoreSearch: true });
    if (hit) {
      if (ASSETS.some(a => a === './' || a === './index.html' || a.includes('part-') || a === '../parts.json')) {
        fetch(req).then(r => { if (r && r.ok) cache.put(req, r.clone()); }).catch(() => {});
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
  })());
});
