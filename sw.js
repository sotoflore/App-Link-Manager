/**
 * Service Worker de LinkManager.
 *
 * Estrategias:
 *  - App shell (HTML/CSS/JS/iconos): se precachea al instalar y se sirve con
 *    "network-first" (siempre la versión más reciente si hay red; caché si no).
 *  - Favicons externos: "cache-first" con límite de entradas.
 *  - API (script.google.com): NUNCA se cachea; los datos son privados y
 *    las peticiones son POST con la clave de acceso.
 *
 * Sube VERSION cuando cambie la lista de archivos para limpiar cachés antiguas.
 */
const VERSION = 'v3';
const SHELL_CACHE = `lm-shell-${VERSION}`;
const ICON_CACHE = 'lm-favicons';
const MAX_FAVICONS = 300;
const NETWORK_TIMEOUT_MS = 4000;

const APP_SHELL = [
  './',
  './index.html',
  './manifest.webmanifest',
  './assets/favicon.svg',
  './assets/icons/icon.svg',
  './assets/icons/icon-192.png',
  './assets/icons/icon-512.png',
  './assets/icons/apple-touch-icon.png',
  './css/tokens.css',
  './css/base.css',
  './css/layout.css',
  './css/components.css',
  './css/utilities.css',
  './js/main.js',
  './js/config.js',
  './js/pwa.js',
  './js/core/store.js',
  './js/core/router.js',
  './js/core/selectors.js',
  './js/services/api.js',
  './js/services/api-error.js',
  './js/services/auth.js',
  './js/services/data-service.js',
  './js/services/offline-cache.js',
  './js/services/theme.js',
  './js/services/adapters/remote-adapter.js',
  './js/services/import-export.js',
  './js/controllers/actions.js',
  './js/components/icons.js',
  './js/components/modal.js',
  './js/components/sidebar.js',
  './js/components/toast.js',
  './js/components/ui.js',
  './js/components/dnd.js',
  './js/components/pagination.js',
  './js/constants/collection-colors.js',
  './js/constants/resource-types.js',
  './js/forms/form-helpers.js',
  './js/forms/resource-form.js',
  './js/forms/collection-form.js',
  './js/forms/category-form.js',
  './js/forms/move-form.js',
  './js/forms/data-form.js',
  './js/utils/dom.js',
  './js/utils/format.js',
  './js/utils/validators.js',
  './js/utils/url.js',
  './js/views/dashboard.js',
  './js/views/resource-list.js',
  './js/views/collections.js',
  './js/views/collection-detail.js',
  './js/views/trash.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((cache) => cache.addAll(APP_SHELL.map((url) => new Request(url, { cache: 'reload' }))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('lm-shell-') && k !== SHELL_CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);

  if (url.hostname === 'www.google.com' && url.pathname.startsWith('/s2/favicons')) {
    event.respondWith(cacheFirst(request, ICON_CACHE));
    return;
  }

  if (url.origin !== self.location.origin) return; // API y otros orígenes: sin intervención

  if (request.mode === 'navigate') {
    // Cualquier navegación (incluye ?shortcut= y share target) devuelve el shell.
    event.respondWith(networkFirst(request, { fallbackUrl: './index.html' }));
    return;
  }

  event.respondWith(networkFirst(request));
});

/* ---------- Estrategias ---------- */

async function networkFirst(request, { fallbackUrl } = {}) {
  const cache = await caches.open(SHELL_CACHE);
  const network = fetch(request).then((response) => {
    if (response.ok && response.type === 'basic') cache.put(request, response.clone());
    return response;
  });
  try {
    return await withTimeout(network, NETWORK_TIMEOUT_MS);
  } catch {
    // Sin red o red lenta: usa la caché; si no hay copia, espera a la red.
    const cached = (await cache.match(request, { ignoreSearch: true })) || (fallbackUrl && (await cache.match(fallbackUrl)));
    return cached || network.catch(() => Response.error());
  }
}

async function cacheFirst(request, cacheName) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) return cached;
  try {
    const response = await fetch(request);
    if (response.ok || response.type === 'opaque') {
      await cache.put(request, response.clone());
      trimCache(cache, MAX_FAVICONS);
    }
    return response;
  } catch {
    return Response.error();
  }
}

async function trimCache(cache, max) {
  const keys = await cache.keys();
  for (let i = 0; i < keys.length - max; i++) await cache.delete(keys[i]);
}

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const id = setTimeout(() => reject(new Error('timeout')), ms);
    promise.then(
      (value) => (clearTimeout(id), resolve(value)),
      (error) => (clearTimeout(id), reject(error))
    );
  });
}
