const CACHE_VERSION = 'v16';
const CACHE_NAME = `bookcollection-${CACHE_VERSION}`;

const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './icons/icon.svg',
  `./css/styles.css?v=${CACHE_VERSION}`,
  `./js/app.js?v=${CACHE_VERSION}`,
  `./js/services/dbService.js?v=${CACHE_VERSION}`,
  `./js/services/aiVisionService.js?v=${CACHE_VERSION}`,
  `./js/services/bookLookupService.js?v=${CACHE_VERSION}`,
  `./js/services/gistSyncService.js?v=${CACHE_VERSION}`,
  `./js/services/excelExportService.js?v=${CACHE_VERSION}`,
  `./js/services/statsService.js?v=${CACHE_VERSION}`,
  `./js/services/bookSortService.js?v=${CACHE_VERSION}`
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(APP_SHELL))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((key) => key.startsWith('bookcollection-') && key !== CACHE_NAME)
            .map((key) => caches.delete(key))
        )
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Network-first for navigation & app assets so updates arrive immediately, with cache fallback offline.
  event.respondWith(
    fetch(request)
      .then((response) => {
        if (response && response.status === 200 && response.type === 'basic') {
          const clone = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(request, clone));
        }
        return response;
      })
      .catch(() => caches.match(request))
  );
});
