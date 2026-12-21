import { getCurrentInstance, onMounted, readonly, ref } from 'vue'

/**
 * Estado de la conexión (spec 2026-12-21-pwa-spec §4.3). Singleton: un par de listeners para toda
 * la app. Se instala en `onMounted` (el prerender de vite-ssg no tiene `window`); hasta entonces
 * se supone conexión, para no pintar el banner ni desactivar botones en el primer render.
 */

const online = ref(true)
let installed = false

function install() {
  if (installed || typeof window === 'undefined') return
  installed = true
  online.value = navigator.onLine !== false
  window.addEventListener('online', () => (online.value = true))
  window.addEventListener('offline', () => (online.value = false))
}

export function useOnlineStatus() {
  if (getCurrentInstance()) onMounted(install)
  else install()
  return { online: readonly(online) }
}

/** Solo para tests. */
export function resetOnlineStatusForTests() {
  installed = false
  online.value = true
}
