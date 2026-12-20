import { defineStore } from 'pinia'
import { ref, computed } from 'vue'
import type { Tour, TourStatus } from '@/types'
import { useTours as useToursApi } from '@/composables/useTours'
import { useAuthStore } from '@/stores/auth'
import { useReminderCatalogStore } from '@/stores/reminderCatalog'
import { isTmOnly, TM_ONLY } from '@/utils/notificationErrors'
import type {
  TourFull,
  TourListItem,
  TourUpdateResponse,
  CreateTourPayload,
  UpdateTourPayload,
  TourPauseResponse,
} from '@/composables/useTours'

// ─── Synthetic ID helpers ─────────────────────────────────────────────────────
// Se mantiene un activeTourId numérico por compatibilidad con la selección por id
// numérico que siguen usando varias vistas. Un mapa UUID → entero estable durante la
// sesión evita que el índice cambie al recargar la lista.

let _nextId = 100
const _uuidToId = new Map<string, number>()

function syntheticId(uuid: string): number {
  if (!_uuidToId.has(uuid)) _uuidToId.set(uuid, _nextId++)
  return _uuidToId.get(uuid)!
}

// ─── Mapper ───────────────────────────────────────────────────────────────────

function mapTour(
  data: TourFull | TourUpdateResponse | TourListItem,
  currentUserEmail?: string | null,
  previous?: Tour
): Tour {
  const full = data as Partial<TourFull>
  // `current_user_is_admin` viene en el listado y en el detalle, no en la respuesta del PATCH:
  // ahí se conserva el valor anterior. Último respaldo: el owner siempre es admin de su gira.
  const fromApi = (data as Partial<TourListItem>).current_user_is_admin
  const isAdmin =
    typeof fromApi === 'boolean'
      ? fromApi
      : (previous?.current_user_is_admin ??
        (!!currentUserEmail && data.owner_email === currentUserEmail))
  // La respuesta del PATCH no trae el estado de la pausa (solo lectura): se conserva el anterior.
  const raw = data as Partial<TourListItem>
  const enableNotifications =
    typeof raw.enable_notifications === 'boolean'
      ? raw.enable_notifications
      : (previous?.enable_notifications ?? true)
  const pausedAt =
    raw.notifications_paused_at !== undefined
      ? raw.notifications_paused_at
      : (previous?.notifications_paused_at ?? null)
  const pausedByAdmin =
    typeof raw.notifications_paused_by_admin === 'boolean'
      ? raw.notifications_paused_by_admin
      : (previous?.notifications_paused_by_admin ?? false)
  return {
    id: syntheticId(data.uuid),
    uuid: data.uuid,
    name: data.name,
    artist_name: data.artist_name,
    description: full.description || undefined,
    genre: full.genre || undefined,
    start_date: data.start_date,
    end_date: data.end_date,
    status: data.status as TourStatus,
    budget: full.budget || undefined,
    currency: full.currency || 'EUR',
    team_size: full.team_size || undefined,
    notes: full.notes || undefined,
    // color is stored in settings JSONField
    color: (full.settings?.color as string) || '#a8d800',
    // El listado no trae las ciudades: se conserva lo último leído (igual con `settings`).
    settings: full.settings ?? previous?.settings,
    start_city: full.start_city ?? previous?.start_city,
    end_city: full.end_city ?? previous?.end_city,
    // `null` es un valor (sin ciudad base): solo se conserva el anterior si no viene.
    base_city: full.base_city !== undefined ? full.base_city : previous?.base_city,
    // El PATCH (TourUpdateSerializer) no trae owner_email, members_count ni el nombre del grupo.
    owner_email: data.owner_email ?? previous?.owner_email ?? '',
    current_user_is_admin: isAdmin,
    timezone: raw.timezone || previous?.timezone || 'Europe/Madrid',
    // F5a: el listado no lo trae; se conserva lo último leído del detalle o del PATCH.
    date_order: full.date_order ?? previous?.date_order,
    enable_notifications: enableNotifications,
    notifications_paused_at: enableNotifications ? null : pausedAt,
    notifications_paused_by_admin: enableNotifications ? false : pausedByAdmin,
    default_calendar_id: full.default_calendar ?? null,
    default_notification_group_id: full.default_notification_group ?? null,
    default_notification_group_name:
      full.default_notification_group_name !== undefined
        ? full.default_notification_group_name
        : (previous?.default_notification_group_name ?? null),
    spotify_artist_id: full.spotify_artist_id || undefined,
    spotify_artist_url: full.spotify_artist_url || undefined,
    spotify_image_url: data.spotify_image_url || undefined,
    spotify_followers: full.spotify_followers || undefined,
    spotify_synced_at: full.spotify_synced_at || undefined,
    owner_name: full.owner?.full_name || previous?.owner_name || undefined,
    members_count: data.members_count ?? previous?.members_count,
    events_count: data.events_count ?? previous?.events_count,
    change_approval_user:
      full.change_approval_user !== undefined
        ? full.change_approval_user
        : previous?.change_approval_user,
  }
}

// ─── Store ────────────────────────────────────────────────────────────────────

export const useToursStore = defineStore('tours', () => {
  const api = useToursApi()
  const auth = useAuthStore()

  function toTour(data: TourFull | TourUpdateResponse | TourListItem): Tour {
    const previous = tours.value.find((t) => t.uuid === data.uuid)
    const tour = mapTour(data, auth.user?.email, previous)
    // Una gira abierta como soporte sigue siéndolo tras un PATCH o una recarga del detalle.
    if (previous?.viaStaff) tour.viaStaff = true
    return tour
  }

  const tours = ref<Tour[]>([])
  const activeTourId = ref<number | null>(null)
  const loading = ref(false)
  const error = ref<string | null>(null)
  /**
   * Clave i18n del último aviso de acceso (`errors.tm_only`): una gira respondió 403 `tm_only` y
   * se quitó del store. La pinta el selector de gira (`TourSelectPrompt`) hasta elegir otra.
   */
  const accessNotice = ref<string | null>(null)
  // Sube en `reset()` (logout): una respuesta en vuelo del usuario anterior no escribe la lista.
  let epoch = 0

  // ── Computed ──────────────────────────────────────────────────────────────

  /** Staff o superusuario: los únicos que pueden tener giras abiertas como soporte (F5-f). */
  const isStaffUser = computed(() => !!(auth.user?.is_staff || auth.user?.is_superuser))

  /** Gira abierta como soporte y el usuario actual es staff: banner, badge y «Cerrar». */
  function isSupportTour(tour: Tour | null | undefined): boolean {
    return !!tour?.viaStaff && isStaffUser.value
  }

  const activeTours = computed(() => tours.value)

  const activeTour = computed(() =>
    activeTourId.value
      ? activeTours.value.find((t) => t.id === activeTourId.value) ?? null
      : null,
  )

  const tourOptions = computed(() => [
    { id: null, label: 'Todas las Giras' },
    ...activeTours.value.map((t) => ({
      id: t.id,
      label: `${t.artist_name} — ${t.name}`,
    })),
  ])

  // ── Load ──────────────────────────────────────────────────────────────────

  async function loadTours() {
    const current = epoch
    loading.value = true
    error.value = null
    try {
      const items = await api.listTours()
      if (current !== epoch) return
      // Solo giras donde eres TM: el backend ya solo manda esas (spec 2026-12-06-acceso-solo-tm);
      // el filtro es defensivo. Sin el campo (backend anterior) la gira se queda. El staff es TM
      // de cualquier gira (`current_user_is_admin: true`), pero el listado no se le amplía.
      const listed = items
        .filter((t) => t.current_user_is_admin !== false)
        .map((t) => mapTour(t, auth.user?.email, tours.value.find((x) => x.uuid === t.uuid)))
      // Las giras abiertas como soporte (F5-f) no vienen en el listado: se conservan al final
      // mientras dure la sesión. Si una ya llega en el listado, queda como gira propia. Solo para
      // staff: otra sesión en la misma pestaña nunca hereda la gira de soporte.
      const staffTours = isStaffUser.value
        ? tours.value.filter((t) => t.viaStaff && !listed.some((x) => x.uuid === t.uuid))
        : []
      tours.value = [...listed, ...staffTours]
    } catch (e) {
      if (current !== epoch) return
      error.value = e instanceof Error ? e.message : 'Error al cargar giras'
    } finally {
      if (current === epoch) loading.value = false
    }
  }

  /** Logout (`auth.clearSession`): la lista y la gira activa son del usuario que sale. */
  function reset() {
    epoch++
    tours.value = []
    activeTourId.value = null
    loading.value = false
    error.value = null
    accessNotice.value = null
  }

  // ── Selection ─────────────────────────────────────────────────────────────

  function setActiveTour(id: number | null) {
    activeTourId.value = id
    if (id !== null) accessNotice.value = null
  }

  /**
   * 403 `tm_only` al pedir una gira: ya no eres su TM. Se quita del store (y de la selección) y
   * queda el aviso `errors.tm_only` para el selector de gira.
   */
  function forgetTour(uuid: string) {
    const idx = tours.value.findIndex((t) => t.uuid === uuid)
    if (idx >= 0) {
      if (activeTour.value?.uuid === uuid) activeTourId.value = null
      tours.value.splice(idx, 1)
    }
    accessNotice.value = `errors.${TM_ONLY}`
  }

  /** Si `e` es un 403 `tm_only` de la gira `uuid`, la olvida. Devuelve si lo era. */
  function handleTourAccessError(uuid: string, e: unknown): boolean {
    if (!isTmOnly(e)) return false
    forgetTour(uuid)
    return true
  }

  /** Activa la gira por uuid (deep links del inbox). `false` si no está en la lista. */
  function setActiveTourByUuid(uuid: string): boolean {
    const tour = tours.value.find((t) => t.uuid === uuid)
    if (!tour) return false
    setActiveTour(tour.id)
    return true
  }

  // ── Soporte (staff) ───────────────────────────────────────────────────────

  /**
   * F5-f del panel admin: el staff abre la gira de un cliente desde Giras activas. Si ya está en
   * la lista solo la activa; si no, carga el detalle (`GET /tours/{uuid}/`, 200 para el staff) y la
   * añade solo en memoria con `viaStaff`. Con error (403, 404...) relanza sin tocar la lista ni la
   * gira activa: el aviso lo pinta quien llama.
   */
  async function openTourAsStaff(uuid: string): Promise<Tour> {
    const existing = tours.value.find((t) => t.uuid === uuid)
    if (existing) {
      setActiveTour(existing.id)
      return existing
    }
    const current = epoch
    const full = await api.getTour(uuid)
    // La sesión cambió mientras cargaba: no se añade a la lista del siguiente usuario.
    if (current !== epoch) throw new Error('session_changed')
    // Puede haber llegado mientras tanto (p. ej. un `loadTours()` en paralelo).
    const already = tours.value.find((t) => t.uuid === uuid)
    if (already) {
      setActiveTour(already.id)
      return already
    }
    const tour: Tour = { ...toTour(full), viaStaff: true }
    tours.value.push(tour)
    setActiveTour(tour.id)
    return tour
  }

  /** «Cerrar» en el selector: quita la gira abierta como soporte (y la deselecciona). */
  function closeStaffTour(uuid: string) {
    const idx = tours.value.findIndex((t) => t.uuid === uuid && t.viaStaff)
    if (idx < 0) return
    if (activeTour.value?.uuid === uuid) activeTourId.value = null
    tours.value.splice(idx, 1)
  }

  // ── Create ────────────────────────────────────────────────────────────────

  async function createTour(payload: CreateTourPayload, color = '#a8d800'): Promise<Tour> {
    const full = await api.createTour({
      ...payload,
      settings: { ...(payload.settings ?? {}), color },
    })
    // `TourCreateSerializer` no devuelve `owner_email` ni `current_user_is_admin`, pero el
    // backend hace propietario (y admin) al creador: sin esto la gira nueva no sería elegible
    // para el modal de planes (F7) ni para nada que mire esos campos.
    const tour: Tour = {
      ...toTour(full),
      current_user_is_admin: true,
      owner_email: full.owner_email || auth.user?.email || '',
    }
    tours.value.push(tour)
    return tour
  }

  // ── Update ────────────────────────────────────────────────────────────────

  /**
   * PATCH de la gira. El backend sustituye `settings` entero: se fusionan las claves que ya
   * tenía la gira con las del payload y el color, para no borrar `start_city`, etc.
   */
  async function updateTour(
    uuid: string,
    payload: UpdateTourPayload,
    color?: string,
  ): Promise<Tour> {
    const patchPayload: UpdateTourPayload = { ...payload }
    if (color !== undefined || payload.settings) {
      const existing = tours.value.find((t) => t.uuid === uuid)
      patchPayload.settings = {
        ...(existing?.settings ?? {}),
        ...(payload.settings ?? {}),
        ...(color !== undefined ? { color } : {}),
      }
    }
    const full = await api.updateTour(uuid, patchPayload)
    return applyTourResponse(full)
  }

  /** Sustituye la gira del store por la respuesta de un PATCH (p. ej. tras subir el cartel). */
  function applyTourResponse(res: TourUpdateResponse): Tour {
    const updated = toTour(res)
    const idx = tours.value.findIndex((t) => t.uuid === res.uuid)
    if (idx >= 0) tours.value[idx] = updated
    return updated
  }

  // ── Delete ────────────────────────────────────────────────────────────────

  async function deleteTour(uuid: string): Promise<void> {
    await api.deleteTour(uuid)
    const idx = tours.value.findIndex((t) => t.uuid === uuid)
    if (idx >= 0) {
      if (activeTour.value?.uuid === uuid) activeTourId.value = null
      tours.value.splice(idx, 1)
    }
  }

  // ── Pausar / reanudar avisos ─────────────────────────────────────────────

  function applyPause(uuid: string, res: TourPauseResponse) {
    const tour = tours.value.find((t) => t.uuid === uuid)
    if (!tour) return
    tour.enable_notifications = res.enable_notifications
    tour.notifications_paused_at = res.enable_notifications
      ? null
      : (res.notifications_paused_at ?? null)
    // Reanudar solo funciona sin pausa de admin; pausar desde la gira no la cambia.
    if (res.enable_notifications) tour.notifications_paused_by_admin = false
  }

  /** POST pause-notifications/: actualiza la gira en `tours` (y `activeTour`). */
  async function pauseNotifications(uuid: string): Promise<TourPauseResponse> {
    const res = await api.pauseNotifications(uuid)
    applyPause(uuid, res)
    return res
  }

  /**
   * POST resume-notifications/. Reanudar cancela lo vencido y reconcilia los recordatorios: el
   * catálogo de la gira queda obsoleto.
   */
  async function resumeNotifications(uuid: string): Promise<TourPauseResponse> {
    const res = await api.resumeNotifications(uuid)
    applyPause(uuid, res)
    void useReminderCatalogStore().invalidate(uuid)
    return res
  }

  /**
   * Sube el cartel de una gira ya creada (PATCH multipart) y actualiza la gira en el store. Lo
   * usa el alta, que guarda el archivo en local hasta tener el uuid.
   */
  async function uploadPoster(uuid: string, file: File): Promise<Tour> {
    const res = await api.updateTourPoster(uuid, file)
    return applyTourResponse(res)
  }

  // ── Recarga de una gira ────────────────────────────────────────────────────

  /**
   * GET /tours/{uuid}/ y sustituye la gira en `tours`. F5b-1 (D-F5b-5): tras crear o quitar una
   * vinculación de Google Calendar, el backend puede haber cambiado `default_calendar` (el
   * indicador "Cal ●"); el front ya no lo manda en el PATCH.
   */
  async function refreshTour(uuid: string): Promise<Tour> {
    let full: TourFull
    try {
      full = await api.getTour(uuid)
    } catch (e) {
      handleTourAccessError(uuid, e)
      throw e
    }
    const idx = tours.value.findIndex((t) => t.uuid === uuid)
    // Se conserva el id de la sesión: `activeTourId` y las vistas seleccionan por él.
    const updated = idx >= 0 ? { ...toTour(full), id: tours.value[idx].id } : toTour(full)
    if (idx >= 0) tours.value[idx] = updated
    return updated
  }

  return {
    tours,
    activeTours,
    activeTourId,
    activeTour,
    tourOptions,
    loading,
    error,
    accessNotice,
    isStaffUser,
    isSupportTour,
    loadTours,
    reset,
    setActiveTour,
    forgetTour,
    handleTourAccessError,
    setActiveTourByUuid,
    openTourAsStaff,
    closeStaffTour,
    createTour,
    updateTour,
    applyTourResponse,
    uploadPoster,
    deleteTour,
    refreshTour,
    pauseNotifications,
    resumeNotifications,
  }
})
