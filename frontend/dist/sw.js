/* InvoIQ Service Worker — Safe App-Shell Caching with Live API Passthrough */
const CACHE_NAME = 'invoiq-shell-v5';
const SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-192-maskable.png',
  '/icons/icon-512-maskable.png',
];

function isAssetMimeValid(urlPath, contentType) {
  const ct = (contentType || '').toLowerCase();
  if (urlPath.endsWith('.js') || urlPath.endsWith('.mjs')) {
    return ct.includes('javascript') || ct.includes('ecmascript');
  }
  if (urlPath.endsWith('.css')) {
    return ct.includes('text/css');
  }
  if (urlPath.endsWith('.png') || urlPath.endsWith('.svg') || urlPath.endsWith('.webp') || urlPath.endsWith('.woff2')) {
    return !ct.includes('text/html');
  }
  return !ct.includes('text/html');
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(SHELL_ASSETS.map((url) => cache.add(url)))
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;

  const url = new URL(req.url);

  // Never cache live API responses
  if (url.pathname.startsWith('/api/')) {
    return;
  }

  // Navigation requests: network-first, fallback to cached index.html
  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const ct = res.headers.get('content-type') || '';
          if (res.ok && ct.includes('text/html')) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put('/index.html', copy));
          }
          return res;
        })
        .catch(() => caches.match('/index.html'))
    );
    return;
  }

  // Vite content-hashed assets: cache-first, verifying content-type so SPA HTML never poisons JS/CSS cache
  if (url.origin === self.location.origin && url.pathname.startsWith('/assets/')) {
    event.respondWith(
      caches.match(req).then((cached) => {
        if (cached) return cached;
        return fetch(req).then((res) => {
          if (
            res.ok &&
            res.type === 'basic' &&
            isAssetMimeValid(url.pathname, res.headers.get('content-type'))
          ) {
            const copy = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(req, copy));
          }
          return res;
        });
      })
    );
    return;
  }

  // Other same-origin static assets: stale-while-revalidate
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(req).then((cached) => {
        const networkFetch = fetch(req)
          .then((res) => {
            if (res.ok && res.type === 'basic' && isAssetMimeValid(url.pathname, res.headers.get('content-type'))) {
              const copy = res.clone();
              caches.open(CACHE_NAME).then((c) => c.put(req, copy));
            }
            return res;
          })
          .catch(() => cached);
        return cached || networkFetch;
      })
    );
  }
});
