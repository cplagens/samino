// Samino service worker – makes the app work offline. Generated into dist/sw.js at build time
// (see vite.config.ts), which fills in the version and the file list. It only caches the app's own files;
// journal entries live in IndexedDB and are never touched or sent anywhere.

const VERSION = '__VERSION__';
const CACHE = `samino-${VERSION}`;
const FILES = __FILES__;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE)
      // cache: 'reload' bypasses the browser's HTTP cache (GitHub Pages sends max-age=600), so a
      // fresh install never stores a stale index.html that points to old, deleted asset files.
      .then((cache) => cache.addAll(FILES.map((file) => new Request(file, { cache: 'reload' }))))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => key.startsWith('samino-') && key !== CACHE).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  if (request.method !== 'GET') return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // App start (and any in-app navigation): always the cached index.html – works offline.
  if (request.mode === 'navigate') {
    event.respondWith(caches.match('./', { cacheName: CACHE, ignoreVary: true }).then((cached) => cached || fetch(request)));
    return;
  }

  event.respondWith(
    caches.match(request, { cacheName: CACHE, ignoreSearch: true, ignoreVary: true }).then((cached) => cached || fetch(request)),
  );
});
