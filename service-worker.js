// Offline cache for the app shell. Bump CACHE whenever any listed asset changes, so clients pick up the new version.
const CACHE = 'bena-ak-v1';

const ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './css/styles.css',
  './icons/icon.svg',
  './js/main.js',
  './js/core/assistant.js',
  './js/core/calc.js',
  './js/core/calculators.js',
  './js/core/db.js',
  './js/core/domain.js',
  './js/core/expr.js',
  './js/core/settings.js',
  './js/core/ui.js',
  './js/views/assistant.js',
  './js/views/boq.js',
  './js/views/calculators.js',
  './js/views/home.js',
  './js/views/materials.js',
  './js/views/measure.js',
  './js/views/money.js',
  './js/views/notes.js',
  './js/views/photos.js',
  './js/views/projects.js',
  './js/views/reports.js',
  './js/views/settings.js',
  './js/views/site.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE).then((cache) => cache.addAll(ASSETS)).then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

// Cache first for same-origin GET requests; successful network responses are stored for next time.
self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  event.respondWith(
    caches.match(req).then((hit) => hit || fetch(req).then((res) => {
      if (res.ok) {
        const copy = res.clone();
        caches.open(CACHE).then((cache) => cache.put(req, copy));
      }
      return res;
    }).catch(() => (req.mode === 'navigate' ? caches.match('./index.html') : Response.error()))),
  );
});
