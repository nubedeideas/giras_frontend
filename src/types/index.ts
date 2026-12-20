import type { ActivityListItem } from '@/composables/useActivities'

export type PillVariant = 'g' | 'b' | 'o' | 'n'

/** Raw DRF pagination envelope — used as-is (no fetch-all loop) by the admin panel's list endpoints */
export interface Paginated<T> {
  count: number
  next: string | null
  previous: string | null
  results: T[]
}

// ─── Contact sub-types ────────────────────────────────────────────────────────

export type ContactType = 'person' | 'company'
export type ContactSource = 'manual' | 'google' | 'import'
export type EmailLabel = 'work' | 'personal' | 'booking' | 'press' | 'other'
export type PhoneLabel = 'mobile' | 'work' | 'home' | 'fax' | 'other'
export type SocialPlatform =
  | 'twitter'
  | 'instagram'
  | 'facebook'
  | 'linkedin'
  | 'youtube'
  | 'tiktok'
  | 'spotify'
  | 'website'
  | 'other'

/** ContactRoleListSerializer shape */
export interface ContactRole {
  uuid: string
  name: string
  slug: string
  icon?: string
  color: string
  is_system: boolean
}

/** ContactEmailSerializer shape */
export interface ContactEmail {
  id: number
  email: string
  label: EmailLabel
  is_primary: boolean
}

/** ContactPhoneSerializer shape */
export interface ContactPhone {
  id: number
  phone: string
  label: PhoneLabel
  is_primary: boolean
}

/**
 * `phone_options` del detalle del contacto (`GET /api/contacts/{uuid}/`, spec 2026-12-06 §5):
 * todos sus teléfonos con el principal primero (`label: ''`). `status` es el de WhatsApp.
 */
export interface PhoneOption {
  phone: string
  label: PhoneLabel | ''
  is_primary: boolean
  status: 'valid' | 'not_mobile' | 'invalid'
}

/** ContactSocialMediaSerializer shape */
export interface ContactSocialMedia {
  id: number
  platform: SocialPlatform
  username: string
  url: string
}

/** ContactTourRelationSerializer shape */
export interface ContactTourRelation {
  tour: string          // tour UUID
  tour_name: string
  role: string | null   // role UUID
  role_name: string | null
  notes: string
  is_primary: boolean
}

/**
 * Contact — aligned with ContactSerializer (full) and ContactListSerializer.
 *
 * `uuid` is the canonical identifier (backend UUID).
 * `avatar` is frontend-only (not in backend).
 */
export interface Contact {
  uuid: string
  contact_type: ContactType
  first_name: string
  last_name: string
  company_name?: string
  job_title?: string
  role?: ContactRole
  emails?: ContactEmail[]
  /** Desde F1 (forma A): solo los teléfonos que no son el principal. */
  phones?: ContactPhone[]
  /** Solo en el detalle (`retrieve`, `update`, `set-primary-phone`), nunca en la lista. */
  phone_options?: PhoneOption[]
  social_media?: ContactSocialMedia[]
  tour_relations?: ContactTourRelation[]
  primary_email: string
  primary_phone: string
  website?: string
  address?: string
  city?: string
  state?: string
  country?: string
  postal_code?: string
  notes?: string
  is_favorite: boolean
  is_emergency: boolean
  source?: ContactSource
  /** Foto principal de Google (solo los importados de Google; `''` si no hay). Solo lectura. */
  photo_url?: string
  // Computed by backend (also set in mock)
  full_name: string
  display_name?: string
  full_address?: string
  // Frontend-only
  avatar?: string
}

// ─── Other types ─────────────────────────────────────────────────────────────

export type TourStatus = 'draft' | 'active' | 'completed' | 'cancelled'

export interface Tour {
  id: number            // synthetic frontend key (session-stable)
  uuid: string          // backend UUID — canonical identifier
  name: string
  artist_name: string
  description?: string
  genre?: string
  start_date: string
  end_date: string
  status: TourStatus
  budget?: string
  currency: string
  team_size?: number
  notes?: string
  color: string         // stored in backend settings JSONField
  /** JSON `settings` de la gira (detalle, alta y PATCH; no en el listado). */
  settings?: Record<string, unknown>
  /** Ciudades de inicio y fin (detalle, alta y PATCH; no en el listado). */
  start_city?: string
  end_city?: string
  /** Ciudad base (detalle, alta y PATCH; no en el listado). `null` = sin definir. */
  base_city?: string | null
  owner_email: string
  /**
   * Admin de la gira: owner, o miembro activo y no borrado con rol admin/tour_manager (staff no
   * cuenta), de `current_user_is_admin` del listado. Respaldo: `owner_email` = usuario actual.
   */
  current_user_is_admin?: boolean
  /** Zona IANA de la gira (respaldo `Europe/Madrid` si el backend no la trae). */
  timezone: string
  /**
   * F5a: cómo leer fechas ambiguas como 03/04 en los documentos importados. Solo viene en el
   * detalle y en la respuesta del PATCH (no en el listado): `undefined` = aún no se sabe.
   */
  date_order?: 'auto' | 'dmy' | 'mdy'
  /** Avisos activos; false = en pausa (`pause-notifications/`). Respaldo `true`. */
  enable_notifications: boolean
  /** ISO desde que están en pausa, o null. */
  notifications_paused_at: string | null
  /**
   * La pausa la puso el equipo de Giras desde el Panel Admin: el TM no puede reanudarla (409
   * `paused_by_admin`). Respaldo `false` si el backend aún no lo trae.
   */
  notifications_paused_by_admin?: boolean
  members_count?: number
  events_count?: number
  /**
   * Aprobador del modo `whatsapp_approval` (C3): viene en el detalle y en la respuesta del PATCH,
   * no en el listado (ahí se conserva lo último leído). `null` fuera de ese modo.
   */
  change_approval_user?: { uuid: string; name: string } | null
  /**
   * F5-f del panel admin: gira ajena que el staff abrió desde Giras activas («Abrir en la app»).
   * Solo en memoria: `GET /tours/` no la devuelve y desaparece al recargar.
   */
  viaStaff?: boolean
  /** Nombre del owner (`owner.full_name` del detalle). Solo para el aviso de soporte. */
  owner_name?: string
  // Google Calendar assignment
  default_calendar_id?: number | null
  // Default notification group (fallback recipients when an Activity is created without a rule)
  default_notification_group_id?: string | null
  default_notification_group_name?: string | null
  // Spotify integration
  spotify_artist_id?: string
  spotify_artist_url?: string
  spotify_image_url?: string
  spotify_followers?: number
  spotify_synced_at?: string
}

export interface DayCell {
  isoDate: string
  dayNum: number
  isCurrentMonth: boolean
  isToday: boolean
  activities: ActivityListItem[]
}
