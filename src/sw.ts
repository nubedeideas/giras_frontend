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
import { SW_NAV_ALLOW, SW_NAV_DENY } from './pwa/spaRoutes'

declare let self: ServiceWorkerGlobalScope & {
  __WB_MANIFEST: Array<PrecacheEntry | string>
}

const DAY = 24 * 60 * 60

// 1. Precache y limpieza de precaches de versiones anteriores.
precacheAndRoute(self.__WB_MANIFEST)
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

// 7. Web Push (`push` y `notificationclick`): pieza G4 (spec §4.5). Sus handlers se añaden aquí,
// con la lógica pura en src/pwa/swHandlers.ts.
