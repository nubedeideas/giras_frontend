import { apiClient, buildQuery } from '@/utils/apiClient'
import type { Paginated } from '@/types'
import type { PlanCode, Subscription, SubscriptionStatus } from './useAdminSubscriptions'

/**
 * Giras activas del Panel Admin (spec 2026-12-04 panel admin v2, §3.4 y contrato §5). Todo es
 * `IsSuperUser`: aquí sí llegan importes en USD (estimación y costes de la gira).
 */

/** Estado real de la gira para el admin (`admin_state`), calculado por el backend. */
export type AdminTourState = 'active' | 'paused' | 'ended' | 'draft' | 'cancelled'
export type AdminTourStateFilter = AdminTourState | 'all'
export type AdminTourOrdering = 'owner_email' | 'end_date' | '-end_date' | '-whatsapp_scheduled'

export interface AdminTourOwner {
  uuid: string
  email: string
  full_name: string
}

export interface AdminTourNotifications {
  enabled: boolean
  paused_at: string | null
  /** La pausa la puso el Super Admin: el TM no puede reanudarla. */
  paused_by_admin: boolean
  pause_reason: string | null
}

export interface AdminTourQuota {
  used: number
  /**
   * Límite de WhatsApp. 0 no basta para saber si es ilimitado: un Custom sin cupo llega como
   * `{limit: 0, remaining: 0}` (agotado). Lo que decide es `remaining`.
   */
  limit: number
  /** `null` = ilimitado (y activo). */
  remaining: number | null
  /**
   * La suscripción no está activa (`pending`, `cancelled`…): la gira no puede enviar WhatsApp.
   * Llega con `remaining: 0`; `exceeds_quota` es `true` en cuanto hay algún WhatsApp programado.
   */
  blocked: boolean
}

/** Fila de `GET /api/admin/tours/` (paginado). */
export interface AdminTourListItem {
  uuid: string
  name: string
  artist_name: string
  artist_image_url: string | null
  owner: AdminTourOwner
  start_date: string | null
  end_date: string | null
  timezone: string
  status: 'draft' | 'active' | 'completed' | 'cancelled'
  admin_state: AdminTourState
  notifications: AdminTourNotifications
  plan: { code: PlanCode; name: string } | null
  subscription: { uuid: string; status: SubscriptionStatus } | null
  quota: AdminTourQuota
  /** Destinatarios `pending` de WhatsApp `scheduled` con `scheduled_for` futuro. */
  whatsapp_scheduled: number
  exceeds_quota: boolean
}

export interface AdminTourEstimate {
  scheduled: number
  reminders: {
    activities: number
    whatsapp: number
    email: number
    in_app: number
    first_send_at: string | null
    approximate: true
  }
  day_sheet: {
    runs: boolean
    whatsapp_nights: number
    per_night: number
    total: number
    approximate: true
  }
  whatsapp_total: number
  /** `whatsapp_total × WHATSAPP_ESTIMATED_COST_USD`, en USD. */
  cost_usd: string
}

/** Estado de lo pagado por la gira (`billing.status`, spec 2026-12-06 §3.4). */
export type TourBillingStatus =
  | 'paid'
  | 'free'
  | 'unpaid'
  | 'custom_pool'
  | 'custom_no_pool'
  | 'no_subscription'

/**
 * `billing` del detalle de gira: lo pagado, neto en EUR, sin pagos de prueba. Con `custom_pool`
 * es lo pagado por el periodo Custom vigente, compartido entre `tours_sharing` giras (sin prorrateo).
 */
export interface AdminTourBilling {
  currency: 'EUR'
  status: TourBillingStatus
  paid_net_eur: string
  refunded_eur: string
  payments: number
  test_payments_excluded: number
  /** Neto `completed` en monedas distintas de EUR, sin convertir. */
  unconverted: { currency: string; amount: string }[]
  last_payment_at: string | null
  plan: { code: PlanCode; name: string; price: string; currency: string } | null
  custom_pool: {
    uuid: string
    state: 'pending_payment' | 'scheduled' | 'active' | 'expired' | 'cancelled'
    valid_from: string | null
    valid_until: string | null
    price: string
    currency: string
    tours_sharing: number
  } | null
}

/** `costs` del detalle de gira: gasto real de por vida en USD (Twilio + IA, sin cuotas fijas). */
export interface AdminTourCosts {
  currency: 'USD'
  total_usd: string
  twilio_usd: string
  ai_usd: string
  pending_price_messages: number
  ai_tracking_since: string | null
  excludes: ('chartmetric' | 'infra')[]
}

/** `GET /api/admin/tours/{uuid}/`. */
export interface AdminTourDetail extends Omit<AdminTourListItem, 'subscription'> {
  created_at: string
  members_count: number
  shows_count: number
  activities: { future: number; total: number }
  /** `AdminSubscriptionSerializer` (lo mismo que `/api/admin/subscriptions/{uuid}/`). */
  subscription: Subscription | null
  estimate: AdminTourEstimate
  twilio: { messages_total: number; amount_total_usd: string }
  /** `null` hasta que exista el registro de uso de IA (F5). */
  ai: { calls_total: number; cost_usd: string } | null
  /** Panel admin ajustes F3: opcionales para tolerar un backend anterior (sin cards). */
  billing?: AdminTourBilling | null
  costs?: AdminTourCosts | null
}

/** `GET /api/admin/tours/stats/`. */
export interface AdminTourStats {
  active: number
  paused: number
  ended: number
  draft: number
  cancelled: number
  total: number
  whatsapp_scheduled: number
  exceeding_quota: number
}

/** `POST /api/admin/tours/{uuid}/pause/`. */
export interface AdminTourPauseResponse {
  enable_notifications: false
  notifications_paused_at: string | null
  paused_by_admin: true
  pause_reason: string | null
  changed: boolean
  /** Avisos programados que quedan retenidos. */
  held: number
}

/** `POST /api/admin/tours/{uuid}/resume/`. */
export interface AdminTourResumeResponse {
  enable_notifications: true
  notifications_paused_at: null
  paused_by_admin: false
  changed: boolean
  /** Vencidos hace más de 15 min: se cancelan. */
  cancelled: number
  /** Siguen pendientes y vuelven a salir. */
  released: number
}

export interface AdminTourFilters {
  state?: AdminTourStateFilter
  owner?: string
  plan?: PlanCode
  search?: string
  ordering?: AdminTourOrdering
  page_size?: number
}

export const ADMIN_TOURS_PAGE_SIZE = 20

export function useAdminTours() {
  /** Primera página con filtros, o una URL absoluta de paginación (`next`/`previous`). */
  function list(query: string | AdminTourFilters = {}): Promise<Paginated<AdminTourListItem>> {
    const url =
      typeof query === 'string'
        ? query
        : `/admin/tours/?${buildQuery({ page_size: ADMIN_TOURS_PAGE_SIZE, ...query })}`
    return apiClient.get<Paginated<AdminTourListItem>>(url, {
      fallback: 'Error al cargar las giras',
    })
  }

  function stats(): Promise<AdminTourStats> {
    return apiClient.get<AdminTourStats>('/admin/tours/stats/', {
      fallback: 'Error al cargar las cifras de giras',
    })
  }

  function get(uuid: string): Promise<AdminTourDetail> {
    return apiClient.get<AdminTourDetail>(`/admin/tours/${uuid}/`, {
      fallback: 'Error al cargar la gira',
    })
  }

  function pause(uuid: string, reason = ''): Promise<AdminTourPauseResponse> {
    const trimmed = reason.trim()
    return apiClient.post<AdminTourPauseResponse>(
      `/admin/tours/${uuid}/pause/`,
      trimmed ? { reason: trimmed } : {},
      { fallback: 'No se ha podido pausar la gira' }
    )
  }

  function resume(uuid: string): Promise<AdminTourResumeResponse> {
    return apiClient.post<AdminTourResumeResponse>(`/admin/tours/${uuid}/resume/`, undefined, {
      fallback: 'No se ha podido reanudar la gira',
    })
  }

  return { list, stats, get, pause, resume }
}
