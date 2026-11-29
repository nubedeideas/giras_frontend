import { apiClient } from '@/utils/apiClient'
import type { TourStatus } from '@/types'
import type { DateOrderSetting } from '@/composables/useImportJobs'

// ─── Types ────────────────────────────────────────────────────────────────────

/** Shape from GET /api/tours/ (TourListSerializer) */
export interface TourListItem {
  uuid: string
  name: string
  artist_name: string
  start_date: string
  end_date: string
  status: TourStatus
  status_display: string
  spotify_image_url: string | null
  members_count: number
  events_count: number
  duration_days: number
  owner_email: string
  /**
   * Listado y detalle: el usuario administra la gira (owner, o miembro activo y no borrado con
   * rol admin/tour_manager). Staff **no** cuenta (ver `can_manage_crew`). No viene en el PATCH.
   */
  current_user_is_admin?: boolean
  /** Zona horaria IANA de la gira: por defecto de las actividades nuevas y del day sheet. */
  timezone: string
  /**
   * Avisos de la gira activos. Solo lectura: se cambia con `pause-notifications/` y
   * `resume-notifications/` (el PATCH lo ignora).
   */
  enable_notifications: boolean
  /** ISO desde que los avisos están en pausa, o null si están activos. */
  notifications_paused_at: string | null
  created_at: string
  updated_at: string
}

/** Shape from GET /api/tours/{uuid}/ (TourSerializer) — superset of TourListItem */
export interface TourFull extends TourListItem {
  /** Ciudades de inicio y fin (máx. 100). Las usan el WhatsApp de bienvenida y el portal del crew. */
  start_city: string
  end_city: string
  /**
   * Fase 2a de propuestas: ciudad (o código IATA) desde la que sale y a la que vuelve el equipo.
   * Con ella el motor no propone hotel ni traslados al volver a casa. `null` = sin definir.
   */
  base_city: string | null
  /** Contactos clave en texto libre: WhatsApp de bienvenida y portal del crew. */
  contacts_text: string
  /** URL absoluta del cartel (cabecera del WhatsApp de bienvenida) o null. */
  poster_image: string | null
  /** Solo en GET /api/tours/{uuid}/ (TourMemberUserSerializer). */
  owner?: {
    uuid: string
    email: string
    first_name: string
    last_name: string
    full_name: string
    avatar: string | null
  } | null
  google_sheet_url: string | null
  description: string
  genre: string
  budget: string | null
  currency: string
  team_size: number | null
  notes: string
  tags: string[]
  settings: Record<string, unknown>
  spotify_artist_id: string | null
  spotify_artist_url: string | null
  spotify_followers: number | null
  spotify_synced_at: string | null
  is_active: boolean
  has_spotify_integration: boolean
  default_calendar: number | null
  default_notification_group: string | null
  default_notification_group_name: string | null
  /** Alerta del día de show (bloque 3.2). */
  show_day_alert_enabled: boolean
  /** "HH:MM:SS" o null (= hora por defecto del backend). */
  show_day_alert_time: string | null
  /** "HH:MM", p. ej. "09:00". Solo en GET /api/tours/{uuid}/. */
  show_day_alert_default_time: string
  /** false mientras Meta no apruebe la plantilla (sin SID). Solo en GET /api/tours/{uuid}/. */
  show_day_alert_available: boolean
  /** Portal del crew (bloque 3.4): enlace personal sin cuenta. */
  crew_portal_enabled: boolean
  /** Días de agenda visibles en el portal, hoy incluido (1-31). */
  crew_portal_days: number
  /** Puede gestionar el portal del crew y la visibilidad de documentos: admin de la gira o staff. */
  can_manage_crew?: boolean
  /** Solo en GET /api/tours/{uuid}/: YYYY-MM-DD en que caducan los enlaces del crew, o null. */
  crew_portal_expires_on?: string | null
  /**
   * F5a: orden de las fechas ambiguas de los documentos importados (`auto` por defecto). En el
   * detalle y en el PATCH, no en el listado. Opcional hasta que lo despliegue el backend.
   */
  date_order?: DateOrderSetting
}

/**
 * Respuesta de PATCH /api/tours/{uuid}/ (TourUpdateSerializer): los campos del modelo, sin los
 * calculados del retrieve (`show_day_alert_available`, `show_day_alert_default_time`,
 * `default_notification_group_name`, `current_user_is_admin`).
 */
export type TourUpdateResponse = Omit<
  TourFull,
  | 'show_day_alert_available'
  | 'show_day_alert_default_time'
  | 'default_notification_group_name'
  | 'current_user_is_admin'
>

export interface CreateTourPayload {
  name: string
  artist_name: string
  start_date: string
  end_date: string
  description?: string
  genre?: string
  budget?: string
  currency?: string
  team_size?: number
  notes?: string
  settings?: Record<string, unknown>
  /** Ciudades de primer nivel (máx. 100): las usa el WhatsApp de bienvenida y el portal del crew. */
  start_city?: string
  end_city?: string
  /**
   * Opcional (máx. 100). Ciudad sin aeropuertos → 400 `base_city_unknown` en `base_city`; en
   * varios países, si el backend no la resuelve (zona de la gira, homónimas grandes) → 400
   * `base_city_ambiguous` con `details.countries` y `details.options`. Si la resuelve, se guarda
   * como «Ciudad, CC» y la respuesta la trae así.
   */
  base_city?: string | null
  spotify_artist_url?: string
  spotify_artist_id?: string
  spotify_image_url?: string
  spotify_followers?: number
  /** IANA; si falta, el backend usa la del owner (si no es UTC) o `Europe/Madrid`. */
  timezone?: string
}

export interface UpdateTourPayload {
  name?: string
  artist_name?: string
  start_date?: string
  end_date?: string
  status?: TourStatus
  description?: string
  genre?: string
  budget?: string | null
  currency?: string
  team_size?: number | null
  notes?: string
  settings?: Record<string, unknown>
  spotify_artist_url?: string | null
  spotify_artist_id?: string | null
  spotify_image_url?: string | null
  spotify_followers?: number | null
  start_city?: string
  end_city?: string
  /**
   * `null` (o `""`) la borra. Ciudad sin aeropuertos → 400 `base_city_unknown`; con aeropuertos
   * en varios países sin resolver → 400 `base_city_ambiguous` con `details.countries`
   * (`BaseCityCountry[]`) y `details.options` (`BaseCityOption[]`). Puede volver normalizada
   * («Barcelona» → «Barcelona, ES»).
   */
  base_city?: string | null
  contacts_text?: string
  /** Solo `null` (quitar el cartel); para subirlo, `updateTourPoster` (multipart). */
  poster_image?: null
  // F5b-1 (D-F5b-5): `default_calendar` ya no se manda; lo fija la vinculación de Google.
  default_notification_group?: string | null
  show_day_alert_enabled?: boolean
  /** "HH:MM" en tramos de 15 min; null = hora por defecto. */
  show_day_alert_time?: string | null
  crew_portal_enabled?: boolean
  /** 1-31; fuera de rango da 400 en el campo. */
  crew_portal_days?: number
  /** IANA; una zona no válida da 400 en el campo. */
  timezone?: string
  /** F5a: `auto|dmy|mdy`; otro valor da 400 en el campo. */
  date_order?: DateOrderSetting
}

/**
 * Respuesta de POST /api/tours/{uuid}/pause-notifications/ y resume-notifications/.
 * Pausar trae `held` (programadas futuras retenidas); reanudar, `cancelled` (vencidas durante la
 * pausa, canceladas con `tour_paused`) y `released`. `changed: false` = ya estaba así.
 */
export interface TourPauseResponse {
  enable_notifications: boolean
  notifications_paused_at: string | null
  changed: boolean
  held?: number
  cancelled?: number
  released?: number
}

// ─── Composable ───────────────────────────────────────────────────────────────

export function useTours() {
  function listTours(): Promise<TourListItem[]> {
    return apiClient.getAll<TourListItem>('/tours/?page_size=100', {
      fallback: 'Error al cargar giras',
    })
  }

  function getTour(uuid: string): Promise<TourFull> {
    return apiClient.get<TourFull>(`/tours/${uuid}/`, { fallback: 'Error al cargar gira' })
  }

  function createTour(payload: CreateTourPayload): Promise<TourFull> {
    return apiClient.post<TourFull>('/tours/', payload, { fallback: 'Error al crear gira' })
  }

  function updateTour(uuid: string, payload: UpdateTourPayload): Promise<TourUpdateResponse> {
    return apiClient.patch<TourUpdateResponse>(`/tours/${uuid}/`, payload, {
      fallback: 'Error al actualizar gira',
    })
  }

  /** PATCH multipart con `poster_image`: 400 en el campo si pasa de 5 MB o no es imagen. */
  function updateTourPoster(uuid: string, file: File): Promise<TourUpdateResponse> {
    const body = new FormData()
    body.append('poster_image', file)
    return apiClient.patch<TourUpdateResponse>(`/tours/${uuid}/`, body, {
      fallback: 'No se ha podido subir el cartel',
    })
  }

  function removeTourPoster(uuid: string): Promise<TourUpdateResponse> {
    return apiClient.patch<TourUpdateResponse>(
      `/tours/${uuid}/`,
      { poster_image: null },
      { fallback: 'No se ha podido quitar el cartel' }
    )
  }

  function deleteTour(uuid: string): Promise<void> {
    return apiClient.delete(`/tours/${uuid}/`, { fallback: 'Error al eliminar gira' })
  }

  function pauseNotifications(uuid: string): Promise<TourPauseResponse> {
    return apiClient.post<TourPauseResponse>(`/tours/${uuid}/pause-notifications/`, undefined, {
      fallback: 'Error al pausar los avisos',
    })
  }

  function resumeNotifications(uuid: string): Promise<TourPauseResponse> {
    return apiClient.post<TourPauseResponse>(`/tours/${uuid}/resume-notifications/`, undefined, {
      fallback: 'Error al reanudar los avisos',
    })
  }

  return {
    listTours,
    getTour,
    createTour,
    updateTour,
    updateTourPoster,
    removeTourPoster,
    deleteTour,
    pauseNotifications,
    resumeNotifications,
  }
}
