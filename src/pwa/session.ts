// Limpieza del dispositivo al cerrar la sesión (spec 2026-12-21-pwa-spec §4.3, puntos 4 y 5).
// Chunk diferido: `stores/auth` lo carga con import() solo al salir; nunca entra en el entry
// (`test/entryGraph.spec.ts`). Nada de aquí lanza: el logout no se puede bloquear por esto.

import { apiClient } from '@/utils/apiClient'

/** Usuario dueño de la suscripción push de este navegador (la escribe `usePushSubscription`). */
export const PUSH_USER_KEY = 'gs_push_user'

/**
 * Cachés que sobreviven al logout: el precache de Workbox y las de assets y fuentes, que no
 * guardan datos del usuario. Todo lo demás (lo que añada P4) se borra.
 */
const KEPT_CACHES = new Set(['giras-assets', 'giras-fonts', 'giras-fonts-css'])

export function isKeptCache(name: string): boolean {
  return name.startsWith('workbox-precache') || KEPT_CACHES.has(name)
}

async function currentPushSubscription(): Promise<PushSubscription | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null
  const registration = await navigator.serviceWorker.getRegistration()
  return (await registration?.pushManager?.getSubscription()) ?? null
}

async function clearUserCaches(): Promise<void> {
  if (typeof caches === 'undefined') return
  const names = await caches.keys()
  await Promise.all(names.filter((n) => !isKeptCache(n)).map((n) => caches.delete(n)))
}

async function clearBadge(): Promise<void> {
  if (typeof navigator === 'undefined' || typeof navigator.clearAppBadge !== 'function') return
  await navigator.clearAppBadge()
}

function forgetPushUser() {
  try {
    localStorage.removeItem(PUSH_USER_KEY)
  } catch {
    // Modo privado estricto.
  }
}

/** Logout explícito, con la sesión aún válida: baja en la API, baja local, cachés y badge. */
export async function beforeLogout(): Promise<void> {
  await Promise.allSettled([
    (async () => {
      const subscription = await currentPushSubscription()
      if (!subscription) return
      try {
        await apiClient.post('/notifications/push/unsubscribe/', {
          endpoint: subscription.endpoint,
        })
      } finally {
        // Aunque la API falle: el navegador deja de recibir avisos de quien sale.
        await subscription.unsubscribe()
      }
    })(),
    clearUserCaches(),
    clearBadge(),
  ])
  forgetPushUser()
}

/**
 * Sesión cerrada a la fuerza (refresh caducado o revocado): ya no hay token para la API. Baja
 * local; el backend borrará la fila con el 410 del siguiente envío.
 */
export async function onSessionCleared(): Promise<void> {
  await Promise.allSettled([
    (async () => {
      const subscription = await currentPushSubscription()
      await subscription?.unsubscribe()
    })(),
    clearBadge(),
  ])
  forgetPushUser()
}
