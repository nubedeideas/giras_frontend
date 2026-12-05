/**
 * Funciones puras de Logs de uso del Panel Admin (spec 2026-12-04 panel admin v2, §3.6 y §4.6):
 * rango de días UTC, lectura de los filtros de la query y orden de la tabla de usuarios.
 */
import { DateTime } from 'luxon'
import {
  ADMIN_USAGE_CHANNELS,
  ADMIN_USAGE_ORIGINS,
  type AdminUsageChannel,
  type AdminUsageOrigin,
  type AdminUsageUserRow,
} from '@/composables/useAdminUsage'

const DAY_FORMAT = 'yyyy-MM-dd'
/** Días del rango por defecto (hoy incluido). */
export const USAGE_DEFAULT_DAYS = 30
/** Máximo de días del rango (ambos extremos incluidos). */
export const USAGE_MAX_DAYS = 366

/** Últimos 30 días UTC, hoy incluido: `{from: hoy − 29, to: hoy}`. */
export function defaultUsageRange(now: DateTime = DateTime.utc()): { from: string; to: string } {
  const today = now.toUTC().startOf('day')
  return {
    from: today.minus({ days: USAGE_DEFAULT_DAYS - 1 }).toFormat(DAY_FORMAT),
    to: today.toFormat(DAY_FORMAT),
  }
}

/** `AAAA-MM-DD` válido. */
export function isUsageDay(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    DateTime.fromFormat(value, DAY_FORMAT, { zone: 'utc' }).isValid
  )
}

/**
 * Error del rango antes de pedir nada: `inverted` si `from > to`, `tooLong` si pasa de 366 días
 * (contando los dos extremos). `null` si es válido.
 */
export function usageRangeError(from: string, to: string): 'inverted' | 'tooLong' | null {
  const a = DateTime.fromFormat(from, DAY_FORMAT, { zone: 'utc' })
  const b = DateTime.fromFormat(to, DAY_FORMAT, { zone: 'utc' })
  if (!a.isValid || !b.isValid) return null
  if (a > b) return 'inverted'
  const days = Math.round(b.diff(a, 'days').days) + 1
  return days > USAGE_MAX_DAYS ? 'tooLong' : null
}

export interface UsageQueryFilters {
  from: string
  to: string
  channel: AdminUsageChannel | ''
  origin: AdminUsageOrigin | ''
  search: string
  user: string
  tour: string
}

function single(value: unknown): string {
  if (Array.isArray(value)) value = value[0]
  return typeof value === 'string' ? value : ''
}

/**
 * Filtros de la URL (`?from&to&channel&origin&search&user&tour`). Valores no válidos se
 * ignoran: sin `to` válido, hoy; sin `from` válido, los 30 días que acaban en `to` (como
 * `parse_range` del backend); canal u origen desconocidos, «Todos».
 */
export function parseUsageQuery(
  query: Record<string, unknown>,
  defaults: { from: string; to: string }
): UsageQueryFilters {
  const from = single(query.from)
  const to = single(query.to)
  const channel = single(query.channel)
  const origin = single(query.origin)
  const end = isUsageDay(to) ? to : defaults.to
  const start = isUsageDay(from)
    ? from
    : isUsageDay(to)
      ? DateTime.fromFormat(to, DAY_FORMAT, { zone: 'utc' })
          .minus({ days: USAGE_DEFAULT_DAYS - 1 })
          .toFormat(DAY_FORMAT)
      : defaults.from
  return {
    from: start,
    to: end,
    channel: (ADMIN_USAGE_CHANNELS as string[]).includes(channel)
      ? (channel as AdminUsageChannel)
      : '',
    origin: (ADMIN_USAGE_ORIGINS as string[]).includes(origin) ? (origin as AdminUsageOrigin) : '',
    search: single(query.search),
    user: single(query.user),
    tour: single(query.tour),
  }
}

export type UsageUserSortKey =
  | 'user'
  | 'tours'
  | 'whatsapp'
  | 'email'
  | 'in_app'
  | 'failed'
  | 'quota_used'
  | 'twilio'
  | 'ai'

export function totalFailed(row: { failed: Record<AdminUsageChannel, number> }): number {
  return ADMIN_USAGE_CHANNELS.reduce((sum, c) => sum + (row.failed[c] ?? 0), 0)
}

function sortValue(row: AdminUsageUserRow, key: UsageUserSortKey): string | number | null {
  switch (key) {
    case 'user':
      return (row.user.full_name || row.user.email).toLocaleLowerCase()
    case 'tours':
      return row.tours_total
    case 'whatsapp':
    case 'email':
    case 'in_app':
      return row.sent[key] ?? 0
    case 'failed':
      return totalFailed(row)
    case 'quota_used':
      return row.quota_used
    case 'twilio':
      return Number(row.twilio_cost_usd)
    case 'ai':
      return row.ai_cost_usd === null ? null : Number(row.ai_cost_usd)
  }
}

/** Orden en cliente de la tabla de usuarios; los `null` (IA sin registro) siempre al final. */
export function sortUsageUsers(
  rows: AdminUsageUserRow[],
  key: UsageUserSortKey,
  dir: 'asc' | 'desc'
): AdminUsageUserRow[] {
  const sign = dir === 'asc' ? 1 : -1
  return [...rows].sort((a, b) => {
    const av = sortValue(a, key)
    const bv = sortValue(b, key)
    if (av === null && bv === null) return 0
    if (av === null) return 1
    if (bv === null) return -1
    if (typeof av === 'string' && typeof bv === 'string') return sign * av.localeCompare(bv)
    return sign * (Number(av) - Number(bv))
  })
}
