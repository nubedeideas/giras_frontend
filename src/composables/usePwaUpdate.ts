import { readonly, ref } from 'vue'

/**
 * Actualización de la PWA (spec 2026-12-21-pwa-spec §4.2 y §4.3). Estado único para toda la app:
 * `pwa/register.ts` marca `needRefresh` cuando hay un service worker nuevo esperando y guarda la
 * `registration`; `PwaUpdateBanner` llama a `applyUpdate()` cuando el TM pulsa «Actualizar».
 *
 * El registro es `prompt`: el SW nuevo no toma el control solo. `applyUpdate` le manda
 * `SKIP_WAITING` y recarga cuando cambia el controlador, con una recarga de respaldo a los 3 s
 * por si el evento no llega (Safari a veces no lo emite).
 */

export const SW_ACTIVATE_TIMEOUT_MS = 3000

const needRefresh = ref(false)
let registration: ServiceWorkerRegistration | null = null
let reloading = false
/** Una navegación propia (recarga tras chunk viejo) ya va a cargar la página: sin otra recarga. */
let navigating = false

export function setPwaRegistration(r: ServiceWorkerRegistration | null) {
  registration = r
}

export function getPwaRegistration(): ServiceWorkerRegistration | null {
  return registration
}

export function markNeedRefresh() {
  needRefresh.value = true
}

/** Recarga una sola vez (el `controlling` de workbox-window y el nuestro llegan juntos). */
export function reloadForUpdate() {
  if (reloading || navigating) return
  reloading = true
  window.location.reload()
}

/** La recarga la hace quien llama (`location.assign`): las recargas automáticas se ignoran. */
export function setNavigatingForUpdate(value: boolean) {
  navigating = value
}

/** Espera a `controllerchange` como mucho `timeoutMs`. Devuelve si llegó. */
export function waitForControllerChange(timeoutMs = SW_ACTIVATE_TIMEOUT_MS): Promise<boolean> {
  const sw = typeof navigator !== 'undefined' ? navigator.serviceWorker : undefined
  if (!sw) return Promise.resolve(false)
  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      sw.removeEventListener('controllerchange', onChange)
      resolve(false)
    }, timeoutMs)
    function onChange() {
      clearTimeout(timer)
      resolve(true)
    }
    sw.addEventListener('controllerchange', onChange, { once: true })
  })
}

/** Manda `SKIP_WAITING` al SW en espera, si lo hay. Devuelve si había uno. */
export function skipWaiting(): boolean {
  const waiting = registration?.waiting
  if (!waiting) return false
  waiting.postMessage({ type: 'SKIP_WAITING' })
  return true
}

export function usePwaUpdate() {
  function applyUpdate() {
    if (reloading) return
    if (!registration?.waiting) {
      reloadForUpdate()
      return
    }
    void waitForControllerChange(SW_ACTIVATE_TIMEOUT_MS).then(() => reloadForUpdate())
    skipWaiting()
  }

  return { needRefresh: readonly(needRefresh), applyUpdate }
}

/** Solo para tests: estado de módulo limpio. */
export function resetPwaUpdateForTests() {
  needRefresh.value = false
  registration = null
  reloading = false
  navigating = false
}
