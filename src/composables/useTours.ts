import { apiClient } from '@/utils/apiClient'
import type { TourStatus } from '@/types'
import type { DateOrderSetting } from '@/composables/useImportJobs'

/**
 * Modo de los avisos de cambios de la gira. `whatsapp_approval` (spec 2026-12-19-conector-acciones-
 * tm-whatsapp §5.5, fase C3): Giras pide el OK al aprobador por WhatsApp y, si no contesta, avisa
 * sola a la hora límite.
 */
export type ChangeNoticeMode = 'manual' | 'automatic' | 'whatsapp_approval'

/** Aprobador de la gira en modo `whatsapp_approval` (`change_approval_user`, solo lectura). */
export interface ChangeApprovalUser {
  uuid: string
  name: string
}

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
  /**
   * La pausa la puso el equipo de Giras (Panel Admin): `resume-notifications/` responde 409
   * `paused_by_admin`. Listado y detalle; sin el motivo ni la fecha.
   */
  notifications_paused_by_admin?: boolean
  created_at: string
  updated_at: string
}

/**
 * Métricas actuales del artista en Chartmetric (`cm_statistics`): entero ≥ 0 o null. Solo se pintan
 * las cinco primeras; `deezer_fans` y `sp_popularity` se guardan sin enseñar (spec 2026-12-02, D5).
 */
export interface ArtistSnapshotMetrics {
  sp_monthly_listeners: number | null
  sp_followers: number | null
  ins_followers: number | null
  tiktok_followers: number | null
  ycs_subscribers: number | null
  deezer_fans: number | null
  sp_popularity: number | null
}

export type ArtistLinkDomain = 'spotify' | 'instagram' | 'tiktok' | 'youtube' | 'website'

export interface ArtistTopCity {
  name: string
  country_code: string | null
  listeners: number | null
}

export interface ArtistSnapshotData {
  name: string
  image_url: string | null
  country_code: string | null
  hometown_city: string | null
  current_city: string | null
  genres: string[]
  cm_artist_rank: number | null
  metrics: ArtistSnapshotMetrics
  /** `sp_where_people_listen`: máx. 5, por oyentes desc. Puede venir vacío según el plan. */
  top_cities: ArtistTopCity[]
  /** No se pinta; puede venir o faltar. */
  links?: Partial<Record<ArtistLinkDomain, string>>
  /**
   * `career_status.stage` / `.trend` de Chartmetric (anexo 2026-12-02, §3.9). Pueden faltar con un
   * backend anterior al anexo; valores desconocidos no se pintan (`careerLabelKey`).
   */
  career_stage?: string | null
  career_trend?: string | null
  record_label?: string | null
  booking_agent?: string | null
}

/** Momentos de consulta de la gira (anexo 2026-12-02, §3.1): siempre los 3, en este orden. */
export type ArtistMoment = 'created' | 'start' | 'pre_end'

export type ArtistMomentMetrics = Pick<
  ArtistSnapshotMetrics,
  'sp_monthly_listeners' | 'sp_followers' | 'ins_followers' | 'tiktok_followers' | 'ycs_subscribers'
> & { cm_artist_rank: number | null }

/** Punto de `artist_snapshot.moments[]` (`ArtistSnapshotPoint`). */
export interface ArtistMomentPoint {
  moment: ArtistMoment
  /** null = aún no capturado u omitido. */
  captured_at: string | null
  /** Fecha del dato de Chartmetric usado (puede ser anterior a `captured_at`, regla de 24 h). */
  fetched_at: string | null
  /** 'YYYY-MM-DD' local previsto si aún no se ha capturado; null para `created` ausente. */
  expected_on: string | null
  metrics: ArtistMomentMetrics | null
}

export interface TourAudienceCountry {
  /** ISO-2 en mayúsculas. */
  code: string
  shows: number
  /** false → fuera del top 50 de Chartmetric (nunca se pinta como 0). */
  in_top: boolean
  listeners: number | null
  rank: number | null
  listeners_at_created: number | null
}

export interface TourAudienceCity {
  name: string
  country_code: string
  shows: number
  in_top: boolean
  listeners: number | null
  /** Posición de la ciudad entre las del artista. */
  rank: number | null
  /** Artista n.º 1 de la ciudad. */
  top_artist: string | null
}

/** `artist_snapshot.tour_audience`: audiencia en los países y ciudades de los shows de la gira. */
export interface TourAudience {
  status: 'ready' | 'unavailable' | 'no_shows'
  source: 'spotify_wpl' | 'top5' | null
  /** 50 con `where-people-listen`. */
  top_n: number | null
  is_estimate: boolean
  /** Orden: shows desc, luego listeners desc. */
  countries: TourAudienceCountry[]
  cities: TourAudienceCity[]
  shows_without_place: number
}

/**
 * Snapshot compartido del artista (Chartmetric), en `artist_snapshot` de GET /api/tours/{uuid}/
 * y en la respuesta de POST /api/tours/{uuid}/artist/refresh/ (`serialize_snapshot`).
 */
export interface ArtistSnapshot {
  source: 'chartmetric'
  provider_artist_id: string
  /** `ready` con dato; `pending` sin dato ni error; `error` sin dato y con el último intento fallido. */
  status: 'ready' | 'pending' | 'error'
  fetched_at: string | null
  /** ISO a partir del cual se acepta «Actualizar» (24 h tras el dato, 15 min tras un error). */
  next_refresh_at: string | null
  /** Superusuario y `next_refresh_at` nulo o pasado (anexo 2026-12-02: nunca el TM). */
  can_refresh: boolean
  /** Informativo: nunca se enseña crudo. */
  last_error_code: '' | 'auth_failed' | 'not_found' | 'rate_limited' | 'provider_error'
  data: ArtistSnapshotData | null
  /** Anexo 2026-12-02. Ausente con un backend anterior: el bloque no se pinta. */
  moments?: ArtistMomentPoint[]
  /** null si `data` es null; ausente con un backend anterior. */
  tour_audience?: TourAudience | null
}

/** Respuesta 200 de POST /api/tours/{uuid}/artist/refresh/. */
export interface ArtistRefreshResponse {
  /** false si otro proceso lo acababa de refrescar entre la comprobación y el lock. */
  refreshed: boolean
  artist_snapshot: ArtistSnapshot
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
   * W1 §3.3: interruptor «Avisos en Wallet» de la gira (NULL en la DB → false). Opcional hasta
   * que lo despliegue el backend.
   */
  wallet_notices_enabled?: boolean
  /** W1 §3.3: flag global `WALLET_PASSES_ENABLED` (solo lectura). Sin él no hay interruptor. */
  wallet_passes_available?: boolean
  /**
   * F5a: orden de las fechas ambiguas de los documentos importados (`auto` por defecto). En el
   * detalle y en el PATCH, no en el listado. Opcional hasta que lo despliegue el backend.
   */
  date_order?: DateOrderSetting
  /**
   * Solo en GET /api/tours/{uuid}/: datos de Chartmetric del artista. `null` con proveedor Spotify,
   * sin token o con artista manual (el card del artista queda como antes). Opcional hasta que lo
   * despliegue el backend: `undefined` se trata como `null`.
   */
  artist_snapshot?: ArtistSnapshot | null
  /**
   * Avisos de cambios (spec 2026-12-19, §5.1): `automatic` (salen solos) o `manual` (borradores
   * que envía el TM). En GET/POST/PATCH del detalle, no en el listado; `NULL` llega como
   * `manual`. Solo el TM lo cambia (403 `tm_only`). Opcional hasta que lo despliegue el backend.
   */
  change_notice_mode?: ChangeNoticeMode
  /**
   * TM que recibe los mensajes de aprobación (C3, solo lectura; lo fija el PATCH que elige
   * `whatsapp_approval`). `null` fuera de ese modo. Opcional hasta que lo despliegue el backend.
   */
  change_approval_user?: ChangeApprovalUser | null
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
  | 'artist_snapshot'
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
  /** W1: `true` con el flag global apagado da 400 `wallet_notices_enabled=["wallet_passes_disabled"]`. */
  wallet_notices_enabled?: boolean
  /** IANA; una zona no válida da 400 en el campo. */
  timezone?: string
  /** F5a: `auto|dmy|mdy`; otro valor da 400 en el campo. */
  date_order?: DateOrderSetting
  /** Solo si cambia; un valor no válido da 400 en `details.change_notice_mode`. */
  change_notice_mode?: ChangeNoticeMode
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
