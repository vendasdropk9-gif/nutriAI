// Import native push and meal/challenge scheduler
try {
  importScripts('/sw-push-scheduler.js');
} catch (e) {
  console.warn('[SW] Could not import /sw-push-scheduler.js:', e);
}

const CACHE_NAME = 'nutriai-cache-v6-darkviewport-20261223';
const ASSETS_TO_CACHE = [
  '/',
  '/index.html',
  '/manifest.json',
  '/icon.png',
  '/icon-192.png',
  '/icon-512.png',
  '/assets/nutriai-logo.png',
  '/assets/nutriai-symbol.png'
];

// Install event - caching static shell assets and activating immediately
self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('[Service Worker] Caching app shell:', CACHE_NAME);
      return cache.addAll(ASSETS_TO_CACHE).catch((err) => {
        console.warn('[Service Worker] Static assets cache notice:', err);
      });
    }).then(() => self.skipWaiting())
  );
});

// Activate event - cleaning up ALL old caches and taking immediate control
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((cacheNames) => {
      return Promise.all(
        cacheNames.map((cache) => {
          if (cache !== CACHE_NAME) {
            console.log('[Service Worker] Clearing old cache:', cache);
            return caches.delete(cache);
          }
          return undefined;
        })
      );
    }).then(() => self.clients.claim())
  );
});

// Fetch event - Network-First for HTML/JS/CSS so updates arrive immediately on reopen
self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') {
    return;
  }

  const url = event.request.url;

  // Never cache backend API calls, OAuth, Supabase, Firebase, Vite dev modules, or cookie checks
  if (
    url.includes('/api/') ||
    url.includes('/sso-api') ||
    url.includes('googleapis.com') ||
    url.includes('firebaseapp.com') ||
    url.includes('supabase.co') ||
    url.includes('/@vite') ||
    url.includes('/@fs') ||
    url.includes('/src/') ||
    url.includes('html-proxy') ||
    url.includes('__cookie_check') ||
    url.includes('node_modules')
  ) {
    return;
  }

  const isNavigate = event.request.mode === 'navigate';
  const dest = event.request.destination || '';
  const isCriticalAppCode =
    isNavigate ||
    dest === 'document' ||
    dest === 'script' ||
    dest === 'style' ||
    url.endsWith('.html') ||
    url.endsWith('.js') ||
    url.endsWith('.css') ||
    url.endsWith('/manifest.json');

  if (isCriticalAppCode) {
    event.respondWith(
      fetch(event.request, { cache: 'no-store' })
        .then((response) => {
          if (response && response.status === 200) {
            const copy = response.clone();
            const cacheKey = isNavigate ? '/index.html' : event.request;
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(cacheKey, copy).catch(() => {});
            });
          }
          return response;
        })
        .catch(() => {
          if (isNavigate) {
            return caches.match('/index.html').then((r) => r || caches.match('/'));
          }
          return caches.match(event.request);
        })
    );
    return;
  }

  // Only handle same-origin requests, OR external GLB/GLTF models
  const isModel = url.endsWith('.glb') || url.endsWith('.gltf');
  if (!url.startsWith(self.location.origin) && !isModel) {
    return;
  }

  // Stale-while-revalidate for static images/models/icons
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const networkFetch = fetch(event.request).then((response) => {
        if (response && response.status === 200) {
          const responseToCache = response.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(event.request, responseToCache).catch(() => {});
          });
        }
        return response;
      }).catch(() => {
        if (cachedResponse) return cachedResponse;
        return new Response('', { status: 404, statusText: 'Resource Unavailable' });
      });

      return cachedResponse || networkFetch;
    })
  );
});
