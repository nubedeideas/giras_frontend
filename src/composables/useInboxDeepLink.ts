import { watch, type Ref } from 'vue'
import { useRoute, useRouter, type LocationQuery } from 'vue-router'
import { useInboxStore } from '@/stores/inbox'
import { useToursStore } from '@/stores/tours'
import { useAuthStore } from '@/stores/auth'
import { goToInboxTarget, inboxTargetLocation } from '@/utils/inbox'

/**
 * `?inbox=<uuid>` en cualquier ruta de la app (spec 2026-12-21-pwa-spec §4.5): es la URL que abre
 * un push del inbox. Lo monta `AppLayout`, con las giras ya cargadas (el destino del aviso activa
 * su gira).
 *
 * 1. Quita `inbox` de la query con `replace` (volver atrás no reabre el aviso).
 * 2. Abre el panel del inbox y espera la primera página.
 * 3. Si el ítem está: lo marca como leído y, si tiene destino, cierra el panel y navega como el
 *    clic en la fila (`goToInboxTarget`). Si no está en la primera página o no tiene destino, el
 *    panel queda abierto.
 */
export function useInboxDeepLink(toursLoaded: Ref<boolean>) {
  const route = useRoute()
  const router = useRouter()
  const inbox = useInboxStore()
  const tours = useToursStore()
  const auth = useAuthStore()

  // Un segundo push pulsado mientras se resuelve el primero gana.
  let request = 0

  async function handle(uuid: string) {
    const req = ++request
    const query: LocationQuery = { ...route.query }
    delete query.inbox
    await router.replace({ path: route.path, query, hash: route.hash })
    if (req !== request || auth.isDemoMode) return

    if (inbox.isOpen) await inbox.loadFirstPage()
    else await inbox.open()
    if (req !== request) return

    const item = inbox.items.find((i) => i.uuid === uuid)
    if (!item) return
    void inbox.markRead(item)
    if (!inboxTargetLocation(item)) return
    inbox.close()
    await goToInboxTarget(item, router, tours)
  }

  watch(
    () => {
      if (!toursLoaded.value) return null
      const raw = route.query.inbox
      const value = Array.isArray(raw) ? raw[0] : raw
      return typeof value === 'string' && value ? value : null
    },
    (uuid) => {
      if (uuid) void handle(uuid)
    },
    { immediate: true }
  )
}
