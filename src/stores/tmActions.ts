import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { useTmActions, type TmAction, type TmActionDetail } from '@/composables/useTmActions'

/** Sondeo mientras haya una acción `pending` visible (spec 2026-12-19-conector §7.3). */
export const TM_ACTIONS_POLL_MS = 30_000

function toListItem(d: TmActionDetail): TmAction {
  const item: TmAction & Partial<TmActionDetail> = { ...d }
  delete item.version
  delete item.summary
  delete item.change_notice_uuids
  delete item.events
  delete item.heartbeat_seconds
  return item
}

/**
 * Acciones del TM de la gira activa (historial de Mi Gira → Avisos y hoja del lote, fase C3). Las
 * llamadas las hace `useTmActions`. Las cargas llevan guardia de respuesta obsoleta: al cambiar de
 * gira a mitad de una petición no se pintan datos de la anterior. Como mucho hay una `pending` por
 * gira y tipo; la sección la destaca arriba.
 */
export const useTmActionsStore = defineStore('tmActions', () => {
  const api = useTmActions()

  const tourUuid = ref<string | null>(null)
  /** Historial (`created_at` desc), páginas acumuladas con «Ver más». */
  const items = ref<TmAction[]>([])
  const count = ref(0)
  const hasMore = ref(false)
  const loadingMore = ref(false)
  const loaded = ref(false)
  const loading = ref(false)
  /** Último error de carga (el componente lo traduce); `null` tras un éxito. */
  const error = ref<unknown>(null)
  const details = ref(new Map<string, TmActionDetail>())

  let request = 0
  let pages = 0
  let subscribers = 0
  let timer: ReturnType<typeof setTimeout> | null = null

  const pending = computed(() => items.value.filter((a) => a.status === 'pending'))
  const history = computed(() => items.value.filter((a) => a.status !== 'pending'))

  function reset(uuid: string | null) {
    request++
    clearPoll()
    tourUuid.value = uuid
    items.value = []
    count.value = 0
    hasMore.value = false
    loadingMore.value = false
    loaded.value = false
    loading.value = false
    error.value = null
    details.value = new Map()
    pages = 0
  }

  function ensureTour(uuid: string) {
    if (tourUuid.value !== uuid) reset(uuid)
  }

  /** Primera página. En `quiet` (sondeo, tras aprobar) un fallo no borra lo que ya se ve. */
  async function load(uuid: string, { quiet = false }: { quiet?: boolean } = {}): Promise<void> {
    ensureTour(uuid)
    const req = ++request
    loading.value = true
    try {
      const page = await api.listActions(uuid)
      if (req !== request) return
      const results = Array.isArray(page?.results) ? page.results : []
      if (quiet && loaded.value && pages > 1) {
        // Conserva las páginas de «Ver más»: actualiza por uuid y antepone lo nuevo.
        const fresh = new Map(results.map((a) => [a.uuid, a]))
        const known = new Set(items.value.map((a) => a.uuid))
        const added = results.filter((a) => !known.has(a.uuid))
        items.value = [...added, ...items.value.map((a) => fresh.get(a.uuid) ?? a)]
      } else {
        items.value = results
        hasMore.value = !!page?.next
        pages = 1
      }
      count.value = page?.count ?? results.length
      loaded.value = true
      error.value = null
    } catch (e) {
      if (req !== request) return
      error.value = e
      if (!quiet) items.value = []
      throw e
    } finally {
      if (req === request) loading.value = false
      schedulePoll()
    }
  }

  /** «Ver más»: añade la página siguiente sin duplicar. */
  async function loadMore(): Promise<void> {
    const uuid = tourUuid.value
    if (!uuid || !hasMore.value || loadingMore.value) return
    const req = request
    loadingMore.value = true
    try {
      const page = await api.listActions(uuid, { page: pages + 1 })
      if (req !== request) return
      const results = Array.isArray(page?.results) ? page.results : []
      const seen = new Set(items.value.map((a) => a.uuid))
      items.value = [...items.value, ...results.filter((a) => !seen.has(a.uuid))]
      hasMore.value = !!page?.next
      pages++
    } finally {
      loadingMore.value = false
    }
  }

  /**
   * Detalle recibido (GET, `approve/`): se guarda y se refleja en el historial. Con `tour`, solo si
   * el store sigue en esa gira: una respuesta que llega tras cambiar de gira no se mete en la nueva.
   */
  function setDetail(d: TmActionDetail, tour?: string | null) {
    if (tour !== undefined && tourUuid.value !== tour) return
    details.value = new Map(details.value).set(d.uuid, d)
    const item = toListItem(d)
    const i = items.value.findIndex((a) => a.uuid === d.uuid)
    if (i >= 0) items.value.splice(i, 1, item)
    else if (loaded.value) items.value = [item, ...items.value]
    schedulePoll()
  }

  /** Detalle del servidor (la hoja siempre lo pide fresco). Solo se guarda si la gira no cambió. */
  async function fetchDetail(uuid: string): Promise<TmActionDetail> {
    const tour = tourUuid.value
    const req = request
    const d = await api.getAction(uuid)
    if (tourUuid.value === tour && req === request) setDetail(d)
    return d
  }

  /** Tras aprobar o tras un cambio de estado visto en la hoja: recarga en silencio. */
  function invalidate(uuid?: string | null) {
    const tour = uuid ?? tourUuid.value
    if (!tour || tourUuid.value !== tour || !loaded.value) return
    void load(tour, { quiet: true }).catch(() => undefined)
  }

  // ─── Sondeo ─────────────────────────────────────────────────────────────

  function clearPoll() {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  function schedulePoll() {
    clearPoll()
    if (subscribers === 0 || pending.value.length === 0 || !tourUuid.value) return
    timer = setTimeout(poll, TM_ACTIONS_POLL_MS)
  }

  function poll() {
    timer = null
    const uuid = tourUuid.value
    if (!uuid) return
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      schedulePoll()
      return
    }
    void load(uuid, { quiet: true }).catch(() => undefined)
  }

  /** Un componente visible pide el sondeo; devuelve la función para soltarlo. */
  function subscribePolling(): () => void {
    subscribers++
    schedulePoll()
    let released = false
    return () => {
      if (released) return
      released = true
      subscribers = Math.max(0, subscribers - 1)
      if (subscribers === 0) clearPoll()
    }
  }

  return {
    tourUuid,
    items,
    count,
    pending,
    history,
    hasMore,
    loadingMore,
    loaded,
    loading,
    error,
    details,
    reset,
    load,
    loadMore,
    setDetail,
    fetchDetail,
    invalidate,
    subscribePolling,
  }
})
