import { apiClient, buildQuery } from '@/utils/apiClient'
import type { Paginated } from '@/types'
import type { PlanCode } from './useAdminSubscriptions'
import type { AdminTourState, TourBillingStatus } from './useAdminTours'

/** UserSerializer shape (subset) — GET /api/users/?search= only returns other users for staff/superuser */
export interface UserSearchResult {
  uuid: string
  email: string
  first_name: string
  last_name: string
  full_name: string
  is_superuser: boolean
  is_staff: boolean
}

/**
 * Pestaña Usuarios del Panel Admin (spec 2026-12-06 panel admin ajustes, §3.5 y contrato §5).
 * Todo es `IsSuperUser`. Facturación de por vida: pagado neto en EUR (sin pagos de prueba ni otras
 * monedas) y costes reales en USD (Twilio + IA, sin cuotas fijas). Giras = solo como dueño (P5).
 */

/** `clients` = dueños de alguna gira, pagadores o titulares de un pool Custom (P4). */
export type AdminUserScope = 'clients' | 'all'
export type AdminUserOrdering = 'email' | '-paid' | '-last_payment' | '-tours'

export const ADMIN_USER_SCOPES: AdminUserScope[] = ['clients', 'all']
export const ADMIN_USER_ORDERINGS: AdminUserOrdering[] = [
  'email',
  '-paid',
  '-last_payment',
  '-tours',
]
export const ADMIN_USERS_PAGE_SIZE = 20

export interface AdminUserBillingSummary {
  net_eur: string
  refunded_eur: string
  payments: number
  test_payments_excluded: number
  /** Algún pago contado en moneda distinta de EUR (fuera de `net_eur`). */
  has_other_currency: boolean
  last_payment_at: string | null
}

/** Fila de `GET /api/admin/users/` (paginado). */
export interface AdminUserListItem {
  uuid: string
  email: string
  full_name: string
  is_superuser: boolean
  date_joined: string
  last_login: string | null
  tours: { total: number; active: number }
  /** Planes distintos de sus giras con suscripción viva. */
  plans: PlanCode[]
  billing: AdminUserBillingSummary
  /** Pool vigente, o el último si no hay vigente. */
  custom_pool: { uuid: string; state: string; valid_until: string | null } | null
  costs: { twilio_usd: string; ai_usd: string; total_usd: string }
}

export interface AdminUserTour {
  uuid: string
  name: string
  artist_name: string
  artist_image_url: string | null
  admin_state: AdminTourState
  start_date: string | null
  end_date: string | null
  plan: { code: PlanCode; name: string } | null
  subscription_status: 'pending' | 'active' | 'cancelled' | null
  billing_status: TourBillingStatus
  paid_net_eur: string
  costs_total_usd: string
}

export interface AdminUserCustomPool {
  uuid: string
  state: string
  valid_from: string | null
  valid_until: string | null
  total_notifications: number
  notifications_used: number
  price: string
  currency: string
  paid_net_eur: string
}

/** `GET /api/admin/users/{uuid}/`: la fila más el desglose de facturación, giras y pools. */
export interface AdminUserDetail extends Omit<AdminUserListItem, 'billing'> {
  billing: AdminUserBillingSummary & {
    gross_eur: string
    refunded_payments: number
    by_kind: { tour_plan: string; custom_pool: string }
    unconverted: { currency: string; amount: string }[]
  }
  tours_detail: AdminUserTour[]
  custom_pools: AdminUserCustomPool[]
}

export interface AdminUserFilters {
  search?: string
  scope?: AdminUserScope
  /** Código de plan libre: el backend devuelve lista vacía si no existe. */
  plan?: string
  /** Solo usuarios con algún pago contado (no de prueba). */
  has_payments?: boolean
  ordering?: AdminUserOrdering
  page_size?: number
}

export function useAdminUsers() {
  async function search(query: string): Promise<UserSearchResult[]> {
    if (!query.trim()) return []
    const data = await apiClient.get<Paginated<UserSearchResult>>(
      `/users/?search=${encodeURIComponent(query.trim())}&page_size=10`,
      { fallback: 'Error al buscar usuarios' }
    )
    return data.results
  }

  /** Primera página con filtros, o una URL absoluta de paginación (`next`/`previous`). */
  function list(query: string | AdminUserFilters = {}): Promise<Paginated<AdminUserListItem>> {
    let url: string
    if (typeof query === 'string') {
      url = query
    } else {
      const { has_payments, ...rest } = query
      url = `/admin/users/?${buildQuery({
        page_size: ADMIN_USERS_PAGE_SIZE,
        ...rest,
        has_payments: has_payments ? 'true' : undefined,
      })}`
    }
    return apiClient.get<Paginated<AdminUserListItem>>(url, {
      fallback: 'Error al cargar los usuarios',
    })
  }

  function get(uuid: string): Promise<AdminUserDetail> {
    return apiClient.get<AdminUserDetail>(`/admin/users/${encodeURIComponent(uuid)}/`, {
      fallback: 'Error al cargar el usuario',
    })
  }

  return { search, list, get }
}
