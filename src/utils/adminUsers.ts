/**
 * Funciones puras de la pestaña Usuarios del Panel Admin (spec 2026-12-06 panel admin ajustes,
 * §4.3): filtros en la query y fechas de la facturación.
 */
import { DateTime } from 'luxon'
import type { LocationQuery } from 'vue-router'
import {
  ADMIN_USER_ORDERINGS,
  ADMIN_USER_SCOPES,
  type AdminUserOrdering,
  type AdminUserScope,
} from '@/composables/useAdminUsers'

export interface AdminUsersQuery {
  search: string
  scope: AdminUserScope
  /**
   * Código de plan tal cual: no se valida contra una lista fija para no descartar planes nuevos
   * (un código que no existe devuelve una lista vacía, no un 400).
   */
  plan: string
  ordering: AdminUserOrdering
  hasPayments: boolean
  /** Usuario abierto en el detalle (`?user=`). */
  user: string
}

function single(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/**
 * Lee los filtros de `?search&scope&plan&ordering&has_payments&user`. Un `scope` u `ordering`
 * desconocido cae en el valor por defecto (clientes, por email) en vez de llegar al backend como
 * 400; el `plan` se pasa tal cual.
 */
export function parseUsersQuery(query: LocationQuery): AdminUsersQuery {
  const scope = single(query.scope)
  const plan = single(query.plan)
  const ordering = single(query.ordering)
  return {
    search: single(query.search).trim(),
    scope: (ADMIN_USER_SCOPES as string[]).includes(scope) ? (scope as AdminUserScope) : 'clients',
    plan: plan.trim(),
    ordering: (ADMIN_USER_ORDERINGS as string[]).includes(ordering)
      ? (ordering as AdminUserOrdering)
      : 'email',
    hasPayments: single(query.has_payments) === 'true',
    user: single(query.user),
  }
}

/** Día de un instante ISO en UTC, corto y con año: «2 dic 2026». Vacío si no es válido. */
export function formatAdminDay(iso: string | null | undefined, locale: string): string {
  if (!iso) return ''
  const d = DateTime.fromISO(iso, { zone: 'utc' })
  if (!d.isValid) return ''
  return d
    .setLocale(locale === 'en' ? 'en-GB' : 'es-ES')
    .toLocaleString({ day: 'numeric', month: 'short', year: 'numeric' })
}
