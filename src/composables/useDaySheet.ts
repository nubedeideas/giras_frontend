import { ref } from 'vue'
import { ApiError, apiClient } from '@/utils/apiClient'
import { crewErrorCode, type CrewActivity, type CrewErrorCode } from '@/composables/useCrewPortal'
import { isTmOnly } from '@/utils/notificationErrors'

// ─── Types ────────────────────────────────────────────────────────────────────
// Shape de GET /api/crew/{token}/day/{YYYY-MM-DD}/ (público, sin `Authorization`) y de
// GET /api/tours/{uuid}/day-sheet/{YYYY-MM-DD}/ (con sesión, `viewer: 'member'`).
// Contrato: specs/2026-11-30-day-sheet-vista-movil.md §5.2 (apps/crew/services/day_sheet.py).

export type DayKind =
  | 'day_off'
  | 'travel_show'
  | 'show'
  | 'travel_rehearsal'
  | 'rehearsal'
  | 'travel'
  | 'promo'
  | 'tour_day'

export interface KeyTime {
  activity_uuid: string
  title: string
  /** ISO con el offset de `timezone` */
  start_local: string
  /** IANA */
  timezone: string
  /** '' si no hay. En castellano: con `route` el frontend pinta la ruta con i18n. */
  subtitle: string
  /**
   * Extremos de la ruta (spec 2026-12-07 §5): solo si la actividad tiene destino y al menos un
   * extremo; en el vuelo, los códigos de aeropuerto si existen. Opcional hasta el deploy.
   */
  route?: { origin: string; destination: string } | null
  /** Número de vuelo en `flight`, '' en el resto. Opcional hasta el deploy. */
  subtitle_prefix?: string
}

export type DayKeyTimeName = 'departure' | 'flight' | 'show'

export type DayKeyTimes = Record<DayKeyTimeName, KeyTime | null>

export type TransportType = 'van' | 'bus' | 'car' | 'train' | 'other'

export interface DayTransfer {
  distance_km: number | null
  duration_minutes: number | null
  transport_type: TransportType | null
}

export interface DayHotelDistance {
  distance_km: number | null
  duration_minutes: number
  hotel_name: string
}

/**
 * Estado de confirmación del contacto que mira (solo `viewer="crew"`, spec plantillas v2 §3.6):
 * `null` si no tiene nada que confirmar en esa actividad. `confirmed_at` en UTC con `Z`.
 */
export interface DayConfirmation {
  status: 'pending' | 'confirmed'
  confirmed_at: string | null
}

/** Recuento por persona para el TM (solo `viewer="member"`); `null` sin confirmables. */
export interface DayConfirmationSummary {
  confirmed: number
  total: number
}

/**
 * Cambio neto de la actividad desde el último Day Sheet (spec 2026-12-19 §7.2, F4;
 * `apps/crew/services/day_sheet_changes.py::serialize_change`). `before_time` es «HH:MM» local
 * (zona de la actividad) y `before_date` su fecha «YYYY-MM-DD»; las dos `null` si antes era de
 * todo el día o solo cambió el lugar. En `cancelled` siempre vienen.
 */
export interface DayActivityChange {
  kind: 'changed' | 'cancelled' | 'reactivated' | (string & {})
  before_time: string | null
  before_date?: string | null
  /** Campos cambiados en neto (`scheduled_at`, `location_name`…); puede venir vacío */
  fields: string[]
}

/**
 * Actividad del día cancelada desde el último Day Sheet (`cancelled_since_last`): las mismas que
 * en `activities[]` llevan `change.kind === 'cancelled'`.
 */
export interface DayCancelledActivity {
  activity_uuid: string
  title: string
  /** «HH:MM» local que tenía; `null` si era de todo el día */
  before_time: string | null
  /** «YYYY-MM-DD» local de `before_time`; `null` con ella. Ausente en backends anteriores. */
  before_date?: string | null
}

export interface DayActivity extends CrewActivity {
  /** activity_type.code === 'transport' */
  is_transfer: boolean
  transfer: DayTransfer | null
  /** Solo show/soundcheck sin traslado previo al recinto (D14) */
  hotel_distance: DayHotelDistance | null
  /** Solo hotel_checkin y show (D12) */
  directions_url: string | null
  /** Crew: su estado de confirmación. Ausente en backends anteriores a F5 (= `null`). */
  confirmation?: DayConfirmation | null
  /** TM: «X/Y confirmados». Ausente en backends anteriores a F5 (= `null`). */
  confirmation_summary?: DayConfirmationSummary | null
  /** Cambiada desde el último Day Sheet. Ausente en backends anteriores a F4 (= `null`). */
  change?: DayActivityChange | null
}

export interface DayContact {
  display_name: string
  /** '' si no hay */
  role_label: string
  /** "+34 600 12 34 56" */
  phone_display: string
  /** "https://wa.me/34600123456"; null si no es móvil */
  whatsapp_url: string | null
  /** "tel:+34600123456" */
  tel_url: string
  activity_titles: string[]
}

export interface CrewDaySheet {
  viewer: 'crew' | 'member'
  tour: {
    name: string
    artist_name: string
    /** Foto del artista (`spotify_image_url`, solo https) o null. Ausente en backends viejos. */
    artist_image_url?: string | null
    /** YYYY-MM-DD. Ausente en backends anteriores a la spec day sheet ajustes (AJ16) */
    start_date?: string | null
    /** YYYY-MM-DD. Ídem; `null` si la gira no la tiene */
    end_date?: string | null
  }
  /** null con viewer=member */
  contact: { first_name: string; display_name: string } | null
  /** YYYY-MM-DD */
  date: string
  is_today: boolean
  /**
   * YYYY-MM-DD: el «hoy» con el que se calcula `is_today` (el del portal en modo crew, el de la
   * zona del día en modo tour). Ausente en backends anteriores (AJ16)
   */
  today?: string | null
  /** Zona de la cabecera (D6) */
  timezone: string
  day_kind: DayKind
  key_times: DayKeyTimes
  /** Orden cronológico real, sin draft */
  activities: DayActivity[]
  contacts: DayContact[]
  /** Canceladas desde el último Day Sheet. Ausente en backends anteriores a F4 (= `[]`). */
  cancelled_since_last?: DayCancelledActivity[]
  /** null con viewer=member */
  portal_range: { from: string; to: string } | null
  /** ISO UTC con Z */
  generated_at: string
}

// ─── Errores ──────────────────────────────────────────────────────────────────

/** `tm_only`: 403 del modo tour para un miembro que no es TM (spec 2026-12-06-acceso-solo-tm). */
export type DaySheetErrorCode = CrewErrorCode | 'day_not_available' | 'invalid_date' | 'tm_only'

export type DaySheetMode = 'crew' | 'tour'

export class DaySheetError extends Error {
  readonly code: DaySheetErrorCode

  constructor(code: DaySheetErrorCode) {
    super(code)
    this.name = 'DaySheetError'
    this.code = code
  }
}

/** `code` del cuerpo de error: plano (`{code}`) o envuelto por el handler (`error.details`). */
function bodyCode(data: unknown): string | null {
  if (typeof data !== 'object' || data === null) return null
  const d = data as { code?: unknown; error?: { details?: { code?: unknown } } }
  if (typeof d.code === 'string') return d.code
  const nested = d.error?.details?.code
  if (typeof nested === 'string') return nested
  if (Array.isArray(nested) && typeof nested[0] === 'string') return nested[0]
  return null
}

/**
 * 404 con `day_not_available` o `invalid_date` da ese código; 403 con `tm_only`, `tm_only`; el
 * resto, el del portal (`crewErrorCode`: 404 → invalid, 410 → su código, 429 → rate_limited,
 * otro → network).
 */
export function daySheetErrorCode(e: unknown): DaySheetErrorCode {
  if (e instanceof ApiError && e.status === 403 && isTmOnly(e)) return 'tm_only'
  if (e instanceof ApiError && e.status === 404) {
    const code = bodyCode(e.data)
    if (code === 'day_not_available' || code === 'invalid_date') return code
  }
  return crewErrorCode(e)
}

// ─── API ──────────────────────────────────────────────────────────────────────

/** GET /api/crew/{token}/day/{date}/ sin auth. Lanza `DaySheetError`. */
export async function getCrewDay(token: string, date: string): Promise<CrewDaySheet> {
  try {
    return await apiClient.get<CrewDaySheet>(
      `/crew/${encodeURIComponent(token)}/day/${encodeURIComponent(date)}/`,
      { auth: false }
    )
  } catch (e) {
    throw new DaySheetError(daySheetErrorCode(e))
  }
}

/** GET /api/tours/{uuid}/day-sheet/{date}/ con sesión. Lanza `DaySheetError`. */
export async function getTourDay(tourUuid: string, date: string): Promise<CrewDaySheet> {
  try {
    return await apiClient.get<CrewDaySheet>(
      `/tours/${encodeURIComponent(tourUuid)}/day-sheet/${encodeURIComponent(date)}/`
    )
  } catch (e) {
    throw new DaySheetError(daySheetErrorCode(e))
  }
}

/** 200 de POST /api/crew/{token}/activities/{uuid}/confirm/ (idempotente). */
export interface CrewConfirmResult {
  activity_uuid: string
  status: 'confirmed'
  /** ISO UTC con `Z`; `null` si el backend no la tiene */
  confirmed_at: string | null
  already_confirmed: boolean
  /** Filas confirmadas en esta llamada */
  confirmed: number
}

/**
 * Error al confirmar desde el enlace: 409 `nothing_to_confirm`, 404 `not_found` (actividad ajena,
 * borrada o en borrador), y los del portal (404 `invalid`, 410, 429 `rate_limited`, `network`).
 */
export type CrewConfirmErrorCode = CrewErrorCode | 'nothing_to_confirm' | 'not_found'

export class CrewConfirmError extends Error {
  readonly code: CrewConfirmErrorCode

  constructor(code: CrewConfirmErrorCode) {
    super(code)
    this.name = 'CrewConfirmError'
    this.code = code
  }
}

export function crewConfirmErrorCode(e: unknown): CrewConfirmErrorCode {
  if (e instanceof ApiError) {
    const code = bodyCode(e.data)
    if (e.status === 409) return code === 'nothing_to_confirm' ? 'nothing_to_confirm' : 'network'
    if (e.status === 404 && code === 'not_found') return 'not_found'
  }
  return crewErrorCode(e)
}

/** POST /api/crew/{token}/activities/{uuid}/confirm/ sin auth ni body. Lanza `CrewConfirmError`. */
export async function confirmCrewActivity(
  token: string,
  activityUuid: string
): Promise<CrewConfirmResult> {
  try {
    return await apiClient.post<CrewConfirmResult>(
      `/crew/${encodeURIComponent(token)}/activities/${encodeURIComponent(activityUuid)}/confirm/`,
      undefined,
      { auth: false }
    )
  } catch (e) {
    throw new CrewConfirmError(crewConfirmErrorCode(e))
  }
}

/** Estado de la confirmación en la tarjeta del crew mientras se pide o tras un fallo. */
export type ConfirmUiState = 'idle' | 'sending' | 'nothing' | 'gone' | 'error' | 'rate_limited'

export interface DaySheetIds {
  /** Modo crew */
  token?: string
  /** Modo tour */
  tourUuid?: string
  date: string
}

export function useDaySheet() {
  const sheet = ref<CrewDaySheet | null>(null)
  const loading = ref(false)
  const error = ref<DaySheetErrorCode | null>(null)

  // Guard de respuesta vieja: si cambian los parámetros de la ruta a media carga, solo pinta
  // la última petición.
  let request = 0

  /** Carga (o recarga) el día. Si falla una recarga por red, se conserva lo último cargado. */
  async function load(mode: DaySheetMode, ids: DaySheetIds): Promise<void> {
    const req = ++request
    loading.value = true
    error.value = null
    try {
      const data =
        mode === 'crew'
          ? await getCrewDay(ids.token ?? '', ids.date)
          : await getTourDay(ids.tourUuid ?? '', ids.date)
      if (req !== request) return
      sheet.value = data
    } catch (e) {
      if (req !== request) return
      const code = e instanceof DaySheetError ? e.code : 'network'
      error.value = code
      if (code !== 'network' && code !== 'rate_limited') sheet.value = null
    } finally {
      if (req === request) loading.value = false
    }
  }

  /** Descarta lo cargado (p. ej. al cambiar de día) para no pintar el día anterior. */
  function reset() {
    request++
    sheet.value = null
    error.value = null
    loading.value = false
  }

  /**
   * Confirma una actividad desde el enlace del crew y actualiza solo esa actividad (sin recargar
   * el día). Un enlace que deja de valer (404 `invalid`, 410) pasa la vista a su pantalla de error,
   * como el portal. Lanza `CrewConfirmError` para que la tarjeta pinte su estado.
   */
  async function confirm(token: string, activityUuid: string): Promise<CrewConfirmResult> {
    const req = request
    try {
      const result = await confirmCrewActivity(token, activityUuid)
      if (req === request) {
        setConfirmation(activityUuid, { status: 'confirmed', confirmed_at: result.confirmed_at })
      }
      return result
    } catch (e) {
      const code = e instanceof CrewConfirmError ? e.code : 'network'
      // Enlace revocado, caducado o inválido: la pantalla de error del día (como el portal).
      if (
        req === request &&
        code !== 'nothing_to_confirm' &&
        code !== 'not_found' &&
        code !== 'network' &&
        code !== 'rate_limited'
      ) {
        error.value = code
        sheet.value = null
      }
      throw e instanceof CrewConfirmError ? e : new CrewConfirmError(code)
    }
  }

  function setConfirmation(activityUuid: string, value: DayConfirmation | null) {
    const s = sheet.value
    if (!s) return
    sheet.value = {
      ...s,
      activities: s.activities.map((a) =>
        a.uuid === activityUuid ? { ...a, confirmation: value } : a
      ),
    }
  }

  return { sheet, loading, error, load, reset, confirm }
}
