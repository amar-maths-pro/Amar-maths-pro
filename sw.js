const STATIC_CACHE = 'amar-maths-pro-static-v2';
const JSON_CACHE = 'amar-maths-pro-json-v2';

const STATIC_ASSETS = [
  './',
  './index.html',
  './manifest.json',
  './icon-192.png',
  './icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => cache.addAll(STATIC_ASSETS))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== STATIC_CACHE && key !== JSON_CACHE)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

function isCloudOrMutatingRequest(request) {
  if (request.method !== 'GET') return true;
  const url = new URL(request.url);
  return (
    url.hostname.includes('firestore.googleapis.com') ||
    url.hostname.includes('firebaseio.com') ||
    url.hostname.includes('jsonbin.io') ||
    url.hostname.includes('script.google.com')
  );
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (isCloudOrMutatingRequest(request)) return;

  const url = new URL(request.url);
  const isSameOrigin = url.origin === self.location.origin;
  const isJson = url.pathname.endsWith('.json') || request.headers.get('accept')?.includes('application/json');

  // 1) JSON: Network First + fallback to cache
  if (isJson) {
    event.respondWith(
      fetch(request)
        .then((response) => {
          if (response && response.ok) {
            const copy = response.clone();
            caches.open(JSON_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        })
        .catch(async () => {
          const cached = await caches.match(request);
          return (
            cached ||
            new Response(JSON.stringify({ offline: true, items: [] }), {
              status: 200,
              headers: { 'Content-Type': 'application/json; charset=utf-8' }
            })
          );
        })
    );
    return;
  }

  // 2) Static assets & navigation: Cache First + background update
  if (isSameOrigin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const networkFetch = fetch(request)
          .then((response) => {
            if (response && response.ok) {
              const copy = response.clone();
              caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          })
          .catch(() => cached);

        if (cached) return cached;
        return (
          networkFetch ||
          caches.match('./index.html')
        );
      })
    );
  }
});
