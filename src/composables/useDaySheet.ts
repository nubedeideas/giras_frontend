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

export interface DayActivity extends CrewActivity {
  /** activity_type.code === 'transport' */
  is_transfer: boolean
  transfer: DayTransfer | null
  /** Solo show/soundcheck sin traslado previo al recinto (D14) */
  hotel_distance: DayHotelDistance | null
  /** Solo hotel_checkin y show (D12) */
  directions_url: string | null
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

  return { sheet, loading, error, load, reset }
}
