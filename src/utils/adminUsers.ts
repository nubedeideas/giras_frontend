/**
 * Funciones puras de la pestaña Usuarios del Panel Admin (spec 2026-12-06 panel admin ajustes,
 * §4.3): filtros en la query y fechas de la facturación.
 */
import { DateTime } from 'luxon'
import type { LocationQuery } from 'vue-router'
import type { PlanCode } from '@/composables/useAdminSubscriptions'
import {
  ADMIN_USER_ORDERINGS,
  ADMIN_USER_SCOPES,
  type AdminUserOrdering,
  type AdminUserScope,
} from '@/composables/useAdminUsers'

const PLAN_CODES: PlanCode[] = ['free', 'starter', 'premium', 'custom']

export interface AdminUsersQuery {
  search: string
  scope: AdminUserScope
  plan: PlanCode | ''
  ordering: AdminUserOrdering
  hasPayments: boolean
  /** Usuario abierto en el detalle (`?user=`). */
  user: string
}

function single(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

/**
 * Lee los filtros de `?search&scope&plan&ordering&has_payments&user`. Un valor desconocido cae en
 * el valor por defecto (clientes, sin plan, por email) en vez de llegar al backend como 400.
 */
export function parseUsersQuery(query: LocationQuery): AdminUsersQuery {
  const scope = single(query.scope)
  const plan = single(query.plan)
  const ordering = single(query.ordering)
  return {
    search: single(query.search).trim(),
    scope: (ADMIN_USER_SCOPES as string[]).includes(scope) ? (scope as AdminUserScope) : 'clients',
    plan: (PLAN_CODES as string[]).includes(plan) ? (plan as PlanCode) : '',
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
