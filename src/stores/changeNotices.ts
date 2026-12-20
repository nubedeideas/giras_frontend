import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import {
  useChangeNotices,
  type ChangeNotice,
  type ChangeNoticeDetail,
  type ChangeNoticeStatus,
} from '@/composables/useChangeNotices'

/** Sondeo mientras haya avisos en espera (`pending`) visibles (spec 2026-12-19, §5.14). */
export const CHANGE_NOTICES_POLL_MS = 60_000

/**
 * Fusiona la página 1 recién pedida con el historial ya cargado: actualiza por uuid, antepone lo
 * nuevo (en el orden del backend) y quita lo que ha pasado a «Por enviar».
 */
export function mergeFirstPage(
  current: ChangeNotice[],
  firstPage: ChangeNotice[],
  held: ChangeNotice[] = []
): ChangeNotice[] {
  const fresh = new Map(firstPage.map((n) => [n.uuid, n]))
  const heldUuids = new Set(held.map((n) => n.uuid))
  const known = new Set(current.map((n) => n.uuid))
  const added = firstPage.filter((n) => !known.has(n.uuid))
  const updated = current
    .filter((n) => !heldUuids.has(n.uuid))
    .map((n) => fresh.get(n.uuid) ?? n)
  return [...added, ...updated]
}

/** Estados del historial de la pestaña Avisos (sin `held`, que va aparte, ni `none`). */
const HISTORY_STATUSES: ChangeNoticeStatus[] = ['pending', 'sent', 'partial', 'day_sheet', 'cancelled']

function toListItem(d: ChangeNoticeDetail): ChangeNotice {
  const item: ChangeNotice & Partial<Pick<ChangeNoticeDetail, 'people' | 'summary' | 'channel_note'>> =
    { ...d }
  delete item.people
  delete item.summary
  delete item.channel_note
  return item
}

/**
 * Avisos de cambios de la gira activa: el listado de la gira (pestaña Avisos), los de cada
 * actividad abierta (banner de la ficha, `?activity=`) y la caché de detalles por uuid del cambio.
 * Las llamadas las hace `useChangeNotices`. Las cargas llevan guardia de respuesta obsoleta: al
 * cambiar de gira a mitad de una petición no se pintan datos de la anterior.
 */
export const useChangeNoticesStore = defineStore('changeNotices', () => {
  const api = useChangeNotices()

  const tourUuid = ref<string | null>(null)
  /** Historial (paginado, sin `held` ni `none`). */
  const items = ref<ChangeNotice[]>([])
  /** «Por enviar»: todos los `held`, pedidos aparte (nunca se quedan fuera de la página). */
  const heldItems = ref<ChangeNotice[]>([])
  const historyNext = ref<string | null>(null)
  const loadingMore = ref(false)
  const loaded = ref(false)
  const loading = ref(false)
  /** Último error de carga del listado (el componente lo traduce); null tras un éxito. */
  const error = ref<unknown>(null)
  const byActivity = ref(new Map<string, ChangeNotice[]>())
  const activityLoading = ref(new Set<string>())
  const activityErrors = ref(new Map<string, unknown>())
  const details = ref(new Map<string, ChangeNoticeDetail>())

  let request = 0
  /** Invalida una página de «Ver más» en vuelo (cambio de gira o carga no silenciosa). */
  let historyEpoch = 0
  /** Páginas del historial cargadas (1 tras `load`, +1 por «Ver más»). */
  let historyPages = 0
  // Sondeo (declarado antes de `reset`, que lo para).
  let subscribers = 0
  let timer: ReturnType<typeof setTimeout> | null = null
  const activityRequests = new Map<string, number>()

  const held = computed(() => heldItems.value.filter((n) => n.status === 'held'))
  /** Historial: todo lo que no espera al TM, salvo los cambios que no avisaban a nadie. */
  const history = computed(() =>
    items.value.filter((n) => n.status !== 'held' && n.status !== 'none')
  )
  const hasMoreHistory = computed(() => !!historyNext.value)
  const hasPending = computed(
    () =>
      items.value.some((n) => n.status === 'pending') ||
      [...byActivity.value.values()].some((list) => list.some((n) => n.status === 'pending'))
  )

  function reset(uuid: string | null) {
    request++
    clearPoll()
    activityRequests.clear()
    tourUuid.value = uuid
    historyEpoch++
    historyPages = 0
    items.value = []
    heldItems.value = []
    historyNext.value = null
    loadingMore.value = false
    loaded.value = false
    loading.value = false
    error.value = null
    byActivity.value = new Map()
    activityLoading.value = new Set()
    activityErrors.value = new Map()
    details.value = new Map()
  }

  function ensureTour(uuid: string) {
    if (tourUuid.value !== uuid) reset(uuid)
  }

  function isLoadingOrLoaded(uuid: string): boolean {
    return tourUuid.value === uuid && (loaded.value || loading.value)
  }

  /**
   * Pestaña Avisos: todos los `held` (todas las páginas, `status=held`) y la primera página del
   * historial (sin `held` ni `none`, que no avisaban a nadie). En `quiet`, un fallo no borra lo
   * que ya se ve.
   */
  async function load(uuid: string, { quiet = false }: { quiet?: boolean } = {}): Promise<void> {
    ensureTour(uuid)
    const req = ++request
    if (!quiet) historyEpoch++
    loading.value = true
    try {
      const [heldList, page] = await Promise.all([
        api.listAll(uuid, { status: ['held'] }),
        api.listPage(uuid, { status: HISTORY_STATUSES }),
      ])
      if (req !== request) return
      heldItems.value = heldList
      if (quiet && loaded.value && historyPages > 1) {
        // Sondeo o recarga tras una acción con páginas de «Ver más» ya cargadas: se fusiona la
        // página 1 (actualiza por uuid, antepone lo nuevo) y se conserva el `next` alcanzado.
        items.value = mergeFirstPage(items.value, page.results, heldList)
      } else {
        items.value = page.results
        historyNext.value = page.next
        historyPages = 1
      }
      loaded.value = true
      error.value = null
    } catch (e) {
      if (req !== request) return
      error.value = e
      if (!quiet) {
        items.value = []
        heldItems.value = []
        historyNext.value = null
      }
      throw e
    } finally {
      if (req === request) loading.value = false
      schedulePoll()
    }
  }

  /** «Ver más» del historial: añade la página siguiente (sin duplicar). */
  async function loadMoreHistory(): Promise<void> {
    const next = historyNext.value
    if (!next || loadingMore.value) return
    // Solo un cambio de gira (o una carga no silenciosa) invalida la página pedida; las recargas
    // silenciosas fusionan y no la pisan.
    const epoch = historyEpoch
    loadingMore.value = true
    try {
      const page = await api.listNext(next)
      if (epoch !== historyEpoch) return
      const seen = new Set(items.value.map((n) => n.uuid))
      items.value = [...items.value, ...page.results.filter((n) => !seen.has(n.uuid))]
      historyNext.value = page.next
      historyPages++
    } finally {
      // Siempre: una carga que empiece entretanto no puede dejar «Ver más» bloqueado.
      loadingMore.value = false
    }
  }

  /** Cambios de una actividad (banner y «Avisar a alguien más»). */
  async function loadActivity(
    uuid: string,
    activityUuid: string,
    { quiet = false }: { quiet?: boolean } = {}
  ): Promise<void> {
    ensureTour(uuid)
    const tourReq = request
    const req = (activityRequests.get(activityUuid) ?? 0) + 1
    activityRequests.set(activityUuid, req)
    const fresh = () => tourReq === request && activityRequests.get(activityUuid) === req
    activityLoading.value = new Set(activityLoading.value).add(activityUuid)
    try {
      const list = await api.list(uuid, { activity: activityUuid })
      if (!fresh()) return
      byActivity.value = new Map(byActivity.value).set(activityUuid, list)
      const errors = new Map(activityErrors.value)
      errors.delete(activityUuid)
      activityErrors.value = errors
    } catch (e) {
      if (!fresh()) return
      activityErrors.value = new Map(activityErrors.value).set(activityUuid, e)
      if (!quiet) {
        const next = new Map(byActivity.value)
        next.delete(activityUuid)
        byActivity.value = next
      }
      throw e
    } finally {
      if (fresh()) {
        const next = new Set(activityLoading.value)
        next.delete(activityUuid)
        activityLoading.value = next
      }
      schedulePoll()
    }
  }

  function activityLoaded(activityUuid: string): boolean {
    return byActivity.value.has(activityUuid)
  }

  function forActivity(activityUuid: string): ChangeNotice[] {
    return byActivity.value.get(activityUuid) ?? []
  }

  /** Detalle recibido (GET o acción): se guarda y se refleja en los listados. */
  function setDetail(d: ChangeNoticeDetail) {
    details.value = new Map(details.value).set(d.uuid, d)
    const item = toListItem(d)
    const i = items.value.findIndex((n) => n.uuid === d.uuid)
    if (i >= 0) items.value.splice(i, 1, item)
    else if (d.status !== 'held' && d.status !== 'none' && loaded.value) {
      items.value = [item, ...items.value]
    }
    // «Por enviar»: sale al dejar de estar preparado; entra si pasa a preparado.
    const h = heldItems.value.findIndex((n) => n.uuid === d.uuid)
    if (d.status === 'held') {
      if (h >= 0) heldItems.value.splice(h, 1, item)
      else if (loaded.value) heldItems.value = [item, ...heldItems.value]
    } else if (h >= 0) {
      heldItems.value = heldItems.value.filter((n) => n.uuid !== d.uuid)
    }
    const activityUuid = d.activity?.uuid
    if (activityUuid && byActivity.value.has(activityUuid)) {
      const list = [...(byActivity.value.get(activityUuid) ?? [])]
      const j = list.findIndex((n) => n.uuid === d.uuid)
      if (j >= 0) list.splice(j, 1, item)
      else list.unshift(item)
      byActivity.value = new Map(byActivity.value).set(activityUuid, list)
    }
    schedulePoll()
  }

  /** Detalle del cambio (siempre del servidor con `force`). Lanza el error para la hoja. */
  async function fetchDetail(
    uuid: string,
    { force = false }: { force?: boolean } = {}
  ): Promise<ChangeNoticeDetail> {
    const cached = details.value.get(uuid)
    if (cached && !force) return cached
    const tour = tourUuid.value
    const d = await api.get(uuid)
    if (tourUuid.value === tour) setDetail(d)
    return d
  }

  /**
   * Tras guardar, cancelar o cambiar el estado de una actividad (o tras enviar un aviso): recarga
   * sus cambios y, si está cargado, el listado de la gira. Sin lanzar.
   */
  function refreshAfterChange(uuid: string, activityUuid?: string | null) {
    if (tourUuid.value !== uuid) return
    if (activityUuid && byActivity.value.has(activityUuid)) {
      void loadActivity(uuid, activityUuid, { quiet: true }).catch(() => undefined)
    }
    if (loaded.value) void load(uuid, { quiet: true }).catch(() => undefined)
  }

  // ─── Sondeo ───────────────────────────────────────────────────────────────

  function clearPoll() {
    if (timer !== null) clearTimeout(timer)
    timer = null
  }

  function schedulePoll() {
    clearPoll()
    if (subscribers === 0 || !hasPending.value || !tourUuid.value) return
    timer = setTimeout(poll, CHANGE_NOTICES_POLL_MS)
  }

  function poll() {
    timer = null
    const uuid = tourUuid.value
    if (!uuid) return
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
      schedulePoll()
      return
    }
    if (loaded.value) void load(uuid, { quiet: true }).catch(() => undefined)
    for (const [activityUuid, list] of byActivity.value) {
      if (list.some((n) => n.status === 'pending')) {
        void loadActivity(uuid, activityUuid, { quiet: true }).catch(() => undefined)
      }
    }
  }

  /** Un componente visible pide el sondeo; devuelve la función para soltarlo (en el unmount). */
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
    heldItems,
    held,
    historyNext,
    hasMoreHistory,
    loadingMore,
    loadMoreHistory,
    history,
    hasPending,
    loaded,
    loading,
    error,
    byActivity,
    activityLoading,
    activityErrors,
    details,
    reset,
    isLoadingOrLoaded,
    load,
    loadActivity,
    activityLoaded,
    forActivity,
    setDetail,
    fetchDetail,
    refreshAfterChange,
    subscribePolling,
  }
})
