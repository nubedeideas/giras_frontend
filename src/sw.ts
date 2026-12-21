/// <reference lib="webworker" />
// Service worker de la PWA del TM (spec 2026-12-21-pwa-spec §4.2). vite-plugin-pwa lo compila en
// modo `injectManifest` a `dist/sw.js` e inyecta la lista de precache en `self.__WB_MANIFEST`.
//
// - Precache: el index.html y los chunks de arranque de la app (globPatterns de vite.config.ts).
// - Navegaciones: solo las rutas de la SPA del TM (src/pwa/spaRoutes.ts) se responden con el
//   index.html del precache. La landing, el blog y las legales van a nginx (HTML prerenderizado
//   fresco); /crew/*, /w/* y /tours/acciones/* nunca pasan por aquí.
// - /assets/* del mismo origen (con hash): CacheFirst. Google Fonts: CSS con SWR y fuentes con
//   CacheFirst.
// - Ninguna ruta para app.giras.pro ni otros orígenes: la API, avatares y S3 van a la red.
// - Sin skipWaiting automático: el registro es `prompt` y la app manda SKIP_WAITING.
import {
  cleanupOutdatedCaches,
  createHandlerBoundToURL,
  precacheAndRoute,
} from 'workbox-precaching'
import type { PrecacheEntry } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { CacheFirst, StaleWhileRevalidate } from 'workbox-strategies'
import { CacheableResponsePlugin } from 'workbox-cacheable-response'
import { ExpirationPlugin } from 'workbox-expiration'
import { PRECACHE_ROUTE_OPTIONS, SW_NAV_ALLOW, SW_NAV_DENY } from './pwa/spaRoutes'
import {
  notificationOptions,
  openFromNotification,
  parsePushData,
  safeClickUrl,
} from './pwa/swHandlers'

declare let self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<PrecacheEntry | string>
}

const DAY = 24 * 60 * 60

// 1. Precache y limpieza de precaches de versiones anteriores. Sin directoryIndex, cleanURLs ni
// parámetros ignorados: `/` (la landing prerenderizada) nunca se resuelve a `/index.html` del
// precache (ver PRECACHE_ROUTE_OPTIONS).
precacheAndRoute(self.__WB_MANIFEST, PRECACHE_ROUTE_OPTIONS)
cleanupOutdatedCaches()

// 2. Navegaciones de la SPA del TM → index.html del precache.
registerRoute(
  new NavigationRoute(createHandlerBoundToURL('/index.html'), {
    allowlist: [SW_NAV_ALLOW],
    denylist: SW_NAV_DENY,
  })
)

// 3. Bundles con hash del mismo origen.
registerRoute(
  ({ url, request }) =>
    url.origin === self.location.origin &&
    url.pathname.startsWith('/assets/') &&
    request.mode !== 'navigate',
  new CacheFirst({
    cacheName: 'giras-assets',
    plugins: [
      new CacheableResponsePlugin({ statuses: [200] }),
      new ExpirationPlugin({ maxEntries: 150, maxAgeSeconds: 30 * DAY }),
    ],
  })
)

// 4. Google Fonts (index.html): la hoja de estilos se revalida; los archivos de fuente no cambian.
registerRoute(
  ({ url }) => url.origin === 'https://fonts.googleapis.com',
  new StaleWhileRevalidate({ cacheName: 'giras-fonts-css' })
)
registerRoute(
  ({ url }) => url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'giras-fonts',
    plugins: [
      new CacheableResponsePlugin({ statuses: [0, 200] }),
      new ExpirationPlugin({ maxEntries: 30, maxAgeSeconds: 365 * DAY }),
    ],
  })
)

// 5. Nada más: la API (app.giras.pro), los avatares y S3 no tienen ruta y van directos a la red.

// 6. El TM pulsa «Actualizar» (usePwaUpdate.applyUpdate) o la app recarga tras un chunk viejo.
self.addEventListener('message', (event) => {
  if ((event.data as { type?: string } | null)?.type === 'SKIP_WAITING') void self.skipWaiting()
})

// 7. Web Push (pieza G4, spec §4.5). La lógica pura vive en src/pwa/swHandlers.ts.
// - push: siempre se muestra una notificación (iOS revoca el permiso si no) y se pone el número
//   de avisos sin leer en el icono.
// - notificationclick: enfoca una ventana de la app y le pide navegar (pwa/register.ts escucha
//   NAVIGATE); si solo hay otras páginas del mismo origen (landing, blog, /crew, /login), navega
//   una con client.navigate(); si no, abre una nueva. Solo rutas internas.
self.addEventListener('push', (event) => {
  const payload = parsePushData(() => event.data?.json())
  const nav = self.navigator as WorkerNavigator & { setAppBadge?: (n?: number) => Promise<void> }
  const tasks: Promise<unknown>[] = [
    self.registration.showNotification(payload.title, notificationOptions(payload)),
  ]
  if (payload.badge !== undefined && typeof nav.setAppBadge === 'function')
    tasks.push(nav.setAppBadge(payload.badge).catch(() => {}))
  event.waitUntil(Promise.all(tasks))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const url = safeClickUrl((event.notification.data as { url?: unknown } | null)?.url)
  event.waitUntil(openFromNotification(url, self.clients, self.location.origin))
})
