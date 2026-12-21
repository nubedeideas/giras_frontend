// Kill switch del service worker de la PWA (spec specs/2026-12-21-pwa-spec.md §4.2).
//
// Si una versión del SW rompe la app, se copia este archivo encima de `dist/sw.js` en el VPS (el
// procedimiento lo documenta gvps en ops/vps.md). nginx sirve /sw.js con `Cache-Control: no-cache`,
// así que cada cliente lo descarga en su siguiente comprobación de versión. Al activarse:
// 1. borra todas las cachés del origen (precache de Workbox, assets y fuentes);
// 2. se desregistra;
// 3. recarga las pestañas abiertas, que vuelven a cargar desde nginx sin SW.
// Vive fuera de public/ para que nunca llegue a dist/ por accidente.

self.addEventListener('install', () => {
  self.skipWaiting()
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys()
      await Promise.all(keys.map((key) => caches.delete(key)))
      await self.registration.unregister()
      const clients = await self.clients.matchAll({ type: 'window' })
      for (const client of clients) client.navigate(client.url)
    })()
  )
})
