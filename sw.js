const CACHE_NAME = 'g1294-cobalt-capstan-v4';

const CORE_ASSETS = [
  './',
  './index.html',
  './styles.css',
  './manifest.webmanifest',
  './assets/icon.svg',
  './src/main.js',
  './src/audio/SoundEngine.js',
  './src/engine/ParticleSystem.js',
  './src/entities/CapstanManager.js',
  './src/entities/Engineer.js',
  './src/levels/levels.js',
  './src/physics/PhysicsEngine.js',
  './src/physics/Vector2.js',
  './src/render/Renderer.js',
  './src/themes/themes.js',
];

let forceOfflineCache = false;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(CORE_ASSETS)).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener('message', (event) => {
  const data = event.data || {};
  if (data.type === 'SET_OFFLINE_MODE') {
    forceOfflineCache = Boolean(data.enabled);
  } else if (data.type === 'REFRESH_CACHE') {
    event.waitUntil(
      caches
        .open(CACHE_NAME)
        .then((cache) => cache.addAll(CORE_ASSETS))
        .then(() => {
          if (event.source) {
            event.source.postMessage({ type: 'CACHE_READY', count: CORE_ASSETS.length });
          }
        })
    );
  }
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;

  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (forceOfflineCache && cached) {
        return cached;
      }
      if (cached) {
        // Serve cached immediately, refresh quietly when online
        if (!forceOfflineCache && navigator.onLine !== false) {
          fetch(event.request)
            .then((resp) => {
              if (resp && resp.ok) {
                caches.open(CACHE_NAME).then((cache) => cache.put(event.request, resp.clone()));
              }
            })
            .catch(() => {});
        }
        return cached;
      }

      return fetch(event.request)
        .then((resp) => {
          if (resp && resp.ok) {
            const copy = resp.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
          }
          return resp;
        })
        .catch(() => caches.match('./index.html'));
    })
  );
});
