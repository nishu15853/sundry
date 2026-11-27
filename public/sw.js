/**
 * SunDry PWA Service Worker
 * Caches static application shell for offline installability.
 *
 * CRITICAL ARCHITECTURAL CONSTRAINT:
 * Live Firebase Realtime Database telemetry and Open-Meteo live forecasts are NEVER cached.
 * Live sensor and device status must strictly reflect real-time hardware status.
 */

const CACHE_NAME = 'sundry-shell-v2';

const STATIC_SHELL_ASSETS = [
  '/',
  '/index.html',
  '/manifest.webmanifest',
  '/sundry-logo.png',
  '/sundry-logo-dark.png',
  '/sundry-symbol.png',
  '/favicon.ico',
  '/favicon-16x16.png',
  '/favicon-32x32.png',
  '/apple-touch-icon.png',
  '/icons/icon-192x192.png',
  '/icons/icon-512x512.png',
  '/icons/maskable-icon-512x512.png',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/icon-maskable-512.png',
  '/icons/icon.svg',
];

// URLs that must NEVER be cached (live telemetry, authentication, live weather APIs)
function isLiveEndpoint(url) {
  return (
    url.includes('firebasedatabase.app') ||
    url.includes('googleapis.com') ||
    url.includes('identitytoolkit') ||
    url.includes('open-meteo.com') ||
    url.includes('.json?ns=') ||
    url.includes('/.settings/') ||
    url.includes('/.info/')
  );
}

// 1. Install Event: Precache static App Shell
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_SHELL_ASSETS))
      .then(() => self.skipWaiting())
      .catch((err) => {
        console.warn('[SunDry PWA SW] Precache warning:', err);
      })
  );
});

// 2. Activate Event: Clean up stale caches and claim clients immediately
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys.map((key) => {
            if (key !== CACHE_NAME) {
              return caches.delete(key);
            }
          })
        )
      )
      .then(() => self.clients.claim())
  );
});

// 3. Fetch Event: Network-only for live telemetry; Cache-First for static assets
self.addEventListener('fetch', (event) => {
  const { request } = event;

  // Non-GET requests (PUT, POST, PATCH, DELETE) bypass cache
  if (request.method !== 'GET') {
    return;
  }

  const url = request.url;

  // Never cache Firebase telemetry, Auth, or live Open-Meteo forecasts
  if (isLiveEndpoint(url)) {
    return; // Handled directly by network
  }

  // Handle SPA navigation requests
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => {
        return caches.match('/index.html') || caches.match('/');
      })
    );
    return;
  }

  // Static assets (scripts, stylesheets, images, fonts): Cache-first with network fallback
  event.respondWith(
    caches.match(request).then((cachedResponse) => {
      if (cachedResponse) {
        // Return cached asset and update in background if on same origin
        if (url.startsWith(self.location.origin)) {
          fetch(request)
            .then((networkResponse) => {
              if (networkResponse && networkResponse.status === 200) {
                caches.open(CACHE_NAME).then((cache) => cache.put(request, networkResponse));
              }
            })
            .catch(() => {});
        }
        return cachedResponse;
      }

      return fetch(request).then((networkResponse) => {
        // Cache same-origin successful GET responses
        if (
          networkResponse &&
          networkResponse.status === 200 &&
          url.startsWith(self.location.origin) &&
          (url.includes('/assets/') || url.includes('/icons/'))
        ) {
          const responseToCache = networkResponse.clone();
          caches.open(CACHE_NAME).then((cache) => {
            cache.put(request, responseToCache);
          });
        }
        return networkResponse;
      });
    })
  );
});
