import type { Router } from 'vue-router'
import { registerSW } from 'virtual:pwa-register'
import { setChunkReloadNavigator } from '@/utils/chunkReload'
import {
  markNeedRefresh,
  reloadForUpdate,
  setNavigatingForUpdate,
  setPwaRegistration,
  skipWaiting,
  waitForControllerChange,
} from '@/composables/usePwaUpdate'

/**
 * Registro del service worker (spec 2026-12-21-pwa-spec §4.2). Lo carga `AppLayout` con `import()`
 * en `onMounted`: solo se registra cuando el TM entra en la app con sesión (la PWA es solo del TM;
 * la landing y el crew nunca registran SW). Nunca desde `main.ts`, `App.vue`, `PublicLayout` ni una
 * vista pública (`test/entryGraph.spec.ts`).
 *
 * - `registerType: 'prompt'`: el SW nuevo espera hasta que el TM pulsa «Actualizar»
 *   (`PwaUpdateBanner` → `usePwaUpdate().applyUpdate`).
 * - Busca versión nueva al volver a primer plano (como mucho una vez cada 10 min) y cada 60 min con
 *   la app visible.
 * - Tras un chunk viejo, activa el SW nuevo antes de recargar (`utils/chunkReload`).
 * - Puente SW → app: `{type: 'NAVIGATE', url}` → `router.push(url)` (clic en un push, G4).
 */

export const UPDATE_ON_VISIBLE_MIN_MS = 10 * 60 * 1000
export const UPDATE_INTERVAL_MS = 60 * 60 * 1000

let started = false

/** Solo rutas internas: `/algo`, nunca `//host`, `/\\host` ni URLs absolutas. */
export function isSafeAppPath(url: unknown): url is string {
  return (
    typeof url === 'string' &&
    url.startsWith('/') &&
    !url.startsWith('//') &&
    !url.startsWith('/\\')
  )
}

/** Comprobaciones de versión: al volver a primer plano (con tope) y cada hora con la app visible. */
export function watchForUpdates(
  registration: ServiceWorkerRegistration,
  now: () => number = Date.now
): () => void {
  let lastCheck = now()
  const check = () => {
    lastCheck = now()
    registration.update().catch(() => {
      // Sin red o 404 del sw.js durante un deploy: se reintenta en la siguiente ocasión.
    })
  }
  const onVisibility = () => {
    if (document.visibilityState === 'visible' && now() - lastCheck >= UPDATE_ON_VISIBLE_MIN_MS)
      check()
  }
  document.addEventListener('visibilitychange', onVisibility)
  const timer = setInterval(() => {
    if (document.visibilityState === 'visible') check()
  }, UPDATE_INTERVAL_MS)
  return () => {
    document.removeEventListener('visibilitychange', onVisibility)
    clearInterval(timer)
  }
}

/**
 * Navegador de `chunkReload` con SW: busca la versión nueva, activa el SW en espera (como mucho
 * 3 s) y después carga el destino. Sin esto se volvería a servir el index.html viejo del precache.
 */
export function createChunkReloadNavigator(registration: ServiceWorkerRegistration) {
  return async (target: string) => {
    setNavigatingForUpdate(true)
    try {
      await registration.update()
      if (registration.waiting) {
        const changed = waitForControllerChange()
        skipWaiting()
        await changed
      }
    } catch {
      // Sin red: se navega igual; el flag de una sola recarga evita el bucle.
    }
    window.location.assign(target)
  }
}

export function registerPwa(router: Router) {
  if (started) return
  if (!import.meta.env.PROD || typeof navigator === 'undefined' || !('serviceWorker' in navigator))
    return
  started = true

  navigator.serviceWorker.addEventListener('message', (event: MessageEvent) => {
    const data = event.data as { type?: string; url?: unknown } | null
    if (data?.type === 'NAVIGATE' && isSafeAppPath(data.url)) void router.push(data.url)
  })

  registerSW({
    immediate: true,
    onNeedRefresh: markNeedRefresh,
    // workbox-window recargaría por su cuenta al tomar el control el SW nuevo: una sola recarga.
    onNeedReload: reloadForUpdate,
    onRegisteredSW(_url, registration) {
      if (!registration) return
      setPwaRegistration(registration)
      setChunkReloadNavigator(createChunkReloadNavigator(registration))
      watchForUpdates(registration)
    },
  })
}
