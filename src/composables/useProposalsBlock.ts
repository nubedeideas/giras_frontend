import { computed, watch, type Ref } from 'vue'
import { useActivityProposalsStore } from '@/stores/activityProposals'

/**
 * Estado común del bloque «Propuestas» en «Hoy» y en Mi Gira (fase 2b §4.4): carga la gira al
 * montar y al cambiar de gira o de rol (solo admins, nunca en demo) y decide si se pinta.
 * El bloque no se pinta para no admins, con 403/404 ni sin propuestas; sí mientras carga por
 * primera vez, con error o con un aviso de la última acción.
 */
export function useProposalsBlock(tourUuid: Ref<string | null>, enabled: Ref<boolean>) {
  const store = useActivityProposalsStore()

  watch(
    () => [tourUuid.value, enabled.value] as const,
    ([uuid, on]) => {
      if (!uuid || !on) return
      store.clearMessages()
      // Siempre se pide al montar: una importación confirmada puede haberlas dejado obsoletas.
      void store.load(uuid, { force: true })
    },
    { immediate: true }
  )

  const current = computed(
    () => enabled.value && !!tourUuid.value && store.tourUuid === tourUuid.value
  )
  const showLoading = computed(() => current.value && store.loading && !store.loaded)
  const showError = computed(() => current.value && !store.loading && !!store.error)
  const visible = computed(
    () =>
      current.value &&
      (showLoading.value ||
        showError.value ||
        store.items.length > 0 ||
        !!store.actionError ||
        !!store.lastCreated)
  )

  function retry() {
    if (tourUuid.value) void store.load(tourUuid.value, { force: true })
  }

  return { store, visible, showLoading, showError, retry }
}
