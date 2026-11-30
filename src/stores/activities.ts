import { defineStore } from 'pinia'
import { ref, computed, watch } from 'vue'
import { useToursStore } from '@/stores/tours'
import { useActivityProposalsStore } from '@/stores/activityProposals'
import { useActivities, type ActivityListItem, type Activity } from '@/composables/useActivities'

// ─── Date grouping helper ─────────────────────────────────────────────────────

function getDateGroup(scheduledAt: string): string {
  const now = new Date()
  now.setHours(0, 0, 0, 0)
  const date = new Date(scheduledAt)
  const dateOnly = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const diffMs = dateOnly.getTime() - now.getTime()
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24))

  if (diffDays < 0) return 'Pasadas'
  if (diffDays === 0) {
    const months = ['Ene','Feb','Mar','Abr','May','Jun','Jul','Ago','Sep','Oct','Nov','Dic']
    return `Hoy — ${date.getDate()} ${months[date.getMonth()]}`
  }
  if (diffDays <= 7) return 'Esta Semana'
  return 'Próximamente'
}

const MONTHS = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic']
const WEEKDAYS = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado']

// Calendar-day key (not relative to "today", unlike getDateGroup above) —
// used to group chronologically for the calendar's "Actividades" list view.
function dayKeyOf(scheduledAt: string): string {
  const d = new Date(scheduledAt)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

function dayLabelOf(scheduledAt: string): string {
  const d = new Date(scheduledAt)
  return `${WEEKDAYS[d.getDay()]} ${d.getDate()} de ${MONTHS[d.getMonth()]}`
}

// ─── Store ────────────────────────────────────────────────────────────────────

export const useActivitiesStore = defineStore('activities', () => {
  const api = useActivities()
  const toursStore = useToursStore()

  const activities = ref<ActivityListItem[]>([])
  const selectedUuid = ref<string | null>(null)
  const selectedDetail = ref<Activity | null>(null)
  const loadingDetail = ref(false)

  const filterTab = ref<'all' | 'upcoming' | 'past'>('all')
  const filterCategory = ref<string[]>([])
  const searchQuery = ref('')

  const loading = ref(false)
  const error = ref<string | null>(null)
  /** Gira de la última carga correcta (`null` = todas las giras; `undefined` = nunca cargado). */
  const loadedTourUuid = ref<string | null | undefined>(undefined)

  // ── Load ──────────────────────────────────────────────────────────────────

  // Guard de petición: al cambiar de gira rápido, solo cuenta la última respuesta.
  let request = 0

  async function loadActivities() {
    const tourUuid = toursStore.activeTour?.uuid
    const req = ++request
    loading.value = true
    error.value = null
    try {
      // Omitting `tour` is intentional and backend-supported — it returns
      // activities across every tour the user owns or is an active member
      // of (server-scoped), which is how "Todas las Giras" aggregates.
      const list = await api.listActivities(tourUuid ? { tour: tourUuid } : {})
      if (req !== request) return
      activities.value = list
      loadedTourUuid.value = tourUuid ?? null
    } catch (e) {
      if (req !== request) return
      error.value = e instanceof Error ? e.message : 'Error al cargar actividades'
    } finally {
      if (req === request) loading.value = false
    }
  }

  // Reload when active tour changes
  watch(() => toursStore.activeTourId, () => {
    selectedUuid.value = null
    selectedDetail.value = null
    loadActivities()
  })

  // ── Selection ─────────────────────────────────────────────────────────────

  async function selectActivity(uuid: string) {
    if (selectedUuid.value === uuid) return
    selectedUuid.value = uuid
    selectedDetail.value = null
    loadingDetail.value = true
    try {
      selectedDetail.value = await api.getActivity(uuid)
    } finally {
      loadingDetail.value = false
    }
  }

  /**
   * Respuesta de un guardado de la actividad seleccionada: sustituye el detalle sin pedirlo otra
   * vez. Si es otra actividad, la selecciona (y la carga).
   */
  function applyDetail(updated: Activity) {
    if (selectedUuid.value === updated.uuid) selectedDetail.value = updated
    else void selectActivity(updated.uuid)
  }

  function clearSelection() {
    selectedUuid.value = null
    selectedDetail.value = null
  }

  // ── Mutations ─────────────────────────────────────────────────────────────

  /**
   * Propuestas de la gira activa (fase 2b §4.2.3): el backend las recalcula en la misma petición
   * que crea, edita o borra una actividad; si el store de propuestas ya tiene esta gira, se recarga.
   */
  function refreshProposals() {
    const uuid = toursStore.activeTour?.uuid
    if (!uuid) return
    const proposals = useActivityProposalsStore()
    if (proposals.tourUuid === uuid && proposals.loaded) {
      void proposals.load(uuid, { force: true })
    }
  }

  function addActivity(item: ActivityListItem) {
    activities.value.unshift(item)
    refreshProposals()
  }

  /**
   * Sincroniza la fila (y el detalle seleccionado) con datos frescos del backend, sin recargar
   * las propuestas: para lecturas, como el GET de `EditActivityModal` al abrirse.
   */
  function syncActivity(updated: ActivityListItem) {
    const idx = activities.value.findIndex((a) => a.uuid === updated.uuid)
    if (idx >= 0) activities.value[idx] = updated
    if (selectedDetail.value?.uuid === updated.uuid) {
      // Patch detail fields that are in the list item
      Object.assign(selectedDetail.value, {
        title: updated.title,
        status: updated.status,
        priority: updated.priority,
        scheduled_at: updated.scheduled_at,
        end_at: updated.end_at,
      })
    }
  }

  /** Tras una mutación real (PATCH, cambio de estado): sincroniza y recarga las propuestas. */
  function replaceActivity(updated: ActivityListItem) {
    syncActivity(updated)
    refreshProposals()
  }

  function removeActivity(uuid: string) {
    activities.value = activities.value.filter((a) => a.uuid !== uuid)
    if (selectedUuid.value === uuid) clearSelection()
    refreshProposals()
  }

  // ── Computed ──────────────────────────────────────────────────────────────

  const filtered = computed(() => {
    const today = new Date()
    today.setHours(0, 0, 0, 0)
    const todayMs = today.getTime()

    let list = activities.value

    if (filterTab.value === 'upcoming') {
      list = list.filter((a) => new Date(a.scheduled_at).getTime() >= todayMs)
    } else if (filterTab.value === 'past') {
      list = list.filter((a) => new Date(a.scheduled_at).getTime() < todayMs)
    }

    if (filterCategory.value.length > 0) {
      list = list.filter((a) => filterCategory.value.includes(a.category))
    }

    if (searchQuery.value) {
      const q = searchQuery.value.toLowerCase()
      list = list.filter(
        (a) =>
          a.title.toLowerCase().includes(q) ||
          a.activity_type_name.toLowerCase().includes(q) ||
          a.location_name.toLowerCase().includes(q),
      )
    }

    return [...list].sort(
      (a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime(),
    )
  })

  const groupedActivities = computed(() => {
    const map = new Map<string, ActivityListItem[]>()
    // Preserve display order: Pasadas first (if showing all/past), then chronological
    const ORDER = ['Pasadas', 'Hoy', 'Esta Semana', 'Próximamente']
    filtered.value.forEach((a) => {
      const g = getDateGroup(a.scheduled_at)
      if (!map.has(g)) map.set(g, [])
      map.get(g)!.push(a)
    })
    // Sort groups in display order
    return Array.from(map.entries())
      .sort(([a], [b]) => {
        const ai = ORDER.findIndex((o) => a.startsWith(o.split('—')[0].trim()))
        const bi = ORDER.findIndex((o) => b.startsWith(o.split('—')[0].trim()))
        return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi)
      })
      .map(([label, items]) => ({ label, items }))
  })

  // All of the tour's activities, chronological, separated by calendar day —
  // used by the Calendar view's "Actividades" list mode. Deliberately reads
  // `activities` directly (not `filtered`), which is scoped to /events' own
  // tab/search/category UI state and shouldn't leak into the Calendar view.
  const groupedByDay = computed(() => {
    const sorted = [...activities.value].sort(
      (a, b) => new Date(a.scheduled_at).getTime() - new Date(b.scheduled_at).getTime(),
    )
    const map = new Map<string, ActivityListItem[]>()
    for (const a of sorted) {
      const key = dayKeyOf(a.scheduled_at)
      if (!map.has(key)) map.set(key, [])
      map.get(key)!.push(a)
    }
    return Array.from(map.entries()).map(([iso, items]) => ({
      iso,
      label: dayLabelOf(items[0].scheduled_at),
      items,
    }))
  })

  function toggleCategory(value: string) {
    const idx = filterCategory.value.indexOf(value)
    if (idx >= 0) filterCategory.value.splice(idx, 1)
    else filterCategory.value.push(value)
  }

  return {
    activities,
    selectedUuid,
    selectedDetail,
    loadingDetail,
    filterTab,
    filterCategory,
    toggleCategory,
    searchQuery,
    loading,
    error,
    loadedTourUuid,
    filtered,
    groupedActivities,
    groupedByDay,
    loadActivities,
    selectActivity,
    applyDetail,
    clearSelection,
    addActivity,
    syncActivity,
    replaceActivity,
    removeActivity,
  }
})
