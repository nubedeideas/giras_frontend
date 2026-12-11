import i18n from '@/i18n'
import { ApiError, apiClient, buildQuery, type RequestOptions } from '@/utils/apiClient'
import type { Paginated } from '@/types'
import type { PlanCode } from './useAdminSubscriptions'
import type { AdminTourState } from './useAdminTours'

/**
 * Logs de uso del Panel Admin (spec 2026-12-04 panel admin v2, §3.6 y contrato §5). Solo
 * `IsSuperUser`: aquí llegan costes en USD. Rango `from`–`to` en días UTC (ambos incluidos,
 * máximo 366 días). Sustituye a `GET /api/admin/notification-usage/` (obsoleto).
 */

export type AdminUsageChannel = 'whatsapp' | 'email' | 'in_app'
export type AdminUsageOrigin =
  | 'reminder'
  | 'rule'
  | 'on_demand'
  | 'day_sheet'
  | 'show_day'
  | 'manual'
  // Plantillas v2 F3: el «Recibido, gracias» al pulsar Confirmar (no cuenta en el cupo).
  | 'confirm_ack'

export const ADMIN_USAGE_CHANNELS: AdminUsageChannel[] = ['whatsapp', 'email', 'in_app']
export const ADMIN_USAGE_ORIGINS: AdminUsageOrigin[] = [
  'reminder',
  'rule',
  'on_demand',
  'day_sheet',
  'show_day',
  'manual',
  'confirm_ack',
]

export interface AdminUsageUser {
  uuid: string
  email: string
  full_name: string
}

/** Fila de `GET /api/admin/usage/users/`. */
export interface AdminUsageUserRow {
  user: AdminUsageUser
  tours_total: number
  tours_active: number
  /** Destinatarios enviados (`sent_at` en el rango) por canal. */
  sent: Record<AdminUsageChannel, number>
  /** Destinatarios fallidos (`updated_at` en el rango) por canal. */
  failed: Record<AdminUsageChannel, number>
  /** `Subscription.notifications_used` de sus giras, de por vida (no depende del rango). */
  quota_used: number
  twilio_cost_usd: string
  /** `null` = aún no hay registro de uso de IA (antes de F5). */
  ai_cost_usd: string | null
}

/** `GET /api/admin/usage/users/`. */
export interface AdminUsageUsersResponse {
  from: string
  to: string
  /** La lista se cortó en `ADMIN_USAGE_MAX_USERS`. */
  truncated: boolean
  results: AdminUsageUserRow[]
}

/** Fila de `GET /api/admin/usage/users/{uuid}/tours/`. */
export interface AdminUsageTourRow {
  tour_uuid: string
  tour_name: string
  artist_name: string
  artist_image_url: string | null
  admin_state: AdminTourState
  end_date: string | null
  plan_code: PlanCode | null
  /** `limit` 0 + `remaining` null = ilimitado. */
  quota: { used: number; limit: number; remaining: number | null }
  sent: Record<AdminUsageChannel, number>
  failed: Record<AdminUsageChannel, number>
  whatsapp_scheduled: number
  twilio_cost_usd: string
  ai_cost_usd: string | null
}

/** `GET /api/admin/usage/users/{uuid}/tours/`. */
export interface AdminUsageUserToursResponse {
  user: AdminUsageUser
  from: string
  to: string
  results: AdminUsageTourRow[]
}

/** Fila de `GET /api/admin/usage/sends/` (paginado): una notificación. */
export interface AdminSendRow {
  uuid: string
  title: string
  notification_type: string
  channel: AdminUsageChannel | string
  origin: AdminUsageOrigin
  /** `Notification.status`. */
  status: string
  scheduled_for: string | null
  sent_at: string | null
  /** Alta de la notificación: último recurso para la fecha de la fila. */
  created_at?: string
  tour: { uuid: string; name: string; artist_name: string } | null
  owner_email: string | null
  recipients: { total: number; sent: number; failed: number; pending: number }
  /** Unidades de cupo consumidas; `null` si no aplica. */
  quota_units: number | null
}

/** Filtros comunes (fechas `AAAA-MM-DD`, UTC). */
export interface AdminUsageFilters {
  from?: string
  to?: string
  channel?: AdminUsageChannel
  origin?: AdminUsageOrigin
}

export interface AdminUsageUsersFilters extends AdminUsageFilters {
  search?: string
  plan?: PlanCode
}

export interface AdminUsageSendsFilters extends AdminUsageFilters {
  user?: string
  tour?: string
  status?: string
  page_size?: number
}

export const ADMIN_USAGE_SENDS_PAGE_SIZE = 20

/** Códigos del 400 plano (`{error, code}`) de los endpoints de uso, a clave i18n. */
const ERROR_CODE_KEYS: Record<string, string> = {
  invalid_range: 'admin.usage.errors.invalidRange',
  invalid_date: 'admin.usage.errors.invalidFilters',
  invalid_value: 'admin.usage.errors.invalidFilters',
}

function errorCode(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null
  const d = data as Record<string, unknown>
  if (typeof d.code === 'string') return d.code
  const err = d.error
  if (err && typeof err === 'object') {
    const e = err as Record<string, unknown>
    if (typeof e.code === 'string') return e.code
    const details = e.details
    if (details && typeof details === 'object') {
      const code = (details as Record<string, unknown>).code
      if (typeof code === 'string') return code
    }
  }
  return null
}

/**
 * GET con los 400 traducidos según su `code` (nunca el código crudo ni el texto técnico del
 * backend). El resto de errores, con el mensaje de `ApiError`.
 */
async function getUsage<T>(url: string, options: RequestOptions): Promise<T> {
  try {
    return await apiClient.get<T>(url, options)
  } catch (e) {
    if (e instanceof ApiError && e.status === 400) {
      const key = ERROR_CODE_KEYS[errorCode(e.data) ?? ''] ?? 'admin.usage.errors.invalidFilters'
      throw new ApiError(400, e.data, { statusMessages: { 400: i18n.global.t(key) } })
    }
    throw e
  }
}

function withQuery(path: string, params: Record<string, string | number | undefined>): string {
  const qs = buildQuery(params)
  return qs ? `${path}?${qs}` : path
}

export function usageUsersUrl(filters: AdminUsageUsersFilters = {}): string {
  return withQuery('/admin/usage/users/', { ...filters })
}

export function usageUserToursUrl(userUuid: string, filters: AdminUsageFilters = {}): string {
  return withQuery(`/admin/usage/users/${encodeURIComponent(userUuid)}/tours/`, { ...filters })
}

export function usageSendsUrl(filters: AdminUsageSendsFilters = {}): string {
  return withQuery('/admin/usage/sends/', { page_size: ADMIN_USAGE_SENDS_PAGE_SIZE, ...filters })
}

export function useAdminUsage() {
  function users(filters: AdminUsageUsersFilters = {}): Promise<AdminUsageUsersResponse> {
    return getUsage<AdminUsageUsersResponse>(usageUsersUrl(filters), {
      fallback: i18n.global.t('admin.usage.errors.users'),
    })
  }

  function userTours(
    userUuid: string,
    filters: AdminUsageFilters = {}
  ): Promise<AdminUsageUserToursResponse> {
    return getUsage<AdminUsageUserToursResponse>(usageUserToursUrl(userUuid, filters), {
      fallback: i18n.global.t('admin.usage.errors.tours'),
      statusMessages: { 404: i18n.global.t('admin.usage.errors.userNotFound') },
    })
  }

  /** Primera página con filtros, o una URL absoluta de paginación (`next`/`previous`). */
  function sends(query: string | AdminUsageSendsFilters = {}): Promise<Paginated<AdminSendRow>> {
    const url = typeof query === 'string' ? query : usageSendsUrl(query)
    return getUsage<Paginated<AdminSendRow>>(url, {
      fallback: i18n.global.t('admin.usage.errors.sends'),
    })
  }

  return { users, userTours, sends }
}
