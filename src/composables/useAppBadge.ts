import { watch } from 'vue'
import { useInboxStore } from '@/stores/inbox'

/**
 * Número del icono de la app (spec 2026-12-21-pwa-spec §4.4) = avisos sin leer del inbox. Lo monta
 * `AppLayout`. iOS solo lo pinta con la app instalada y el permiso de notificaciones; Chrome de
 * Android no tiene la API: se detecta y se omite sin error.
 */
export function applyAppBadge(count: number, nav: Navigator = navigator) {
  try {
    if (count > 0) {
      if (typeof nav.setAppBadge === 'function') void nav.setAppBadge(count).catch(() => {})
    } else if (typeof nav.clearAppBadge === 'function') {
      void nav.clearAppBadge().catch(() => {})
    }
  } catch {
    // Navegador sin permiso o sin soporte: el badge es un extra.
  }
}

export function useAppBadge() {
  const inbox = useInboxStore()
  watch(
    () => inbox.unreadCount,
    (n) => {
      if (typeof navigator !== 'undefined') applyAppBadge(n)
    },
    { immediate: true }
  )
}
