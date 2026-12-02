/**
 * Funciones puras del plan Custom anual por cliente (anexo de pagos 2026-12-02, F6b).
 *
 * Las fechas del plan son de la cuenta, no de una gira: se muestran en hora de Madrid, igual que
 * los emails, la factura y los avisos del backend («Vence el 02/12/2027»).
 */
import { DateTime } from 'luxon'
import type { PoolSummary } from '@/composables/useAdminCustomPools'

export const POOL_ZONE = 'Europe/Madrid'

/** Días antes del vencimiento en los que se abre la renovación (`renewal_available`). */
export const RENEWAL_WINDOW_DAYS = 30

function parse(iso: string | null | undefined): DateTime | null {
  if (!iso) return null
  const d = DateTime.fromISO(iso, { zone: 'utc' })
  return d.isValid ? d.setZone(POOL_ZONE) : null
}

/** Fecha larga del plan («2 de diciembre de 2027»); cadena vacía si no hay fecha válida. */
export function formatPoolDate(iso: string | null | undefined, locale: string): string {
  const d = parse(iso)
  if (!d) return ''
  return d
    .setLocale(locale === 'en' ? 'en-GB' : 'es-ES')
    .toLocaleString({ day: 'numeric', month: 'long', year: 'numeric' })
}

/** Fecha `yyyy-MM-dd` en hora de Madrid (valor de un `<input type="date">`). */
export function poolDateInputValue(iso: string | null | undefined): string {
  return parse(iso)?.toISODate() ?? ''
}

/**
 * ISO UTC para el `PATCH` de `valid_until` a partir de un `yyyy-MM-dd`. Conserva la hora del
 * vencimiento anterior (el periodo dura 12 meses exactos desde la activación); sin vencimiento
 * previo, el final de ese día en Madrid. `null` si la fecha no es válida.
 */
export function poolDateFromInput(date: string, previousIso: string | null): string | null {
  const day = DateTime.fromISO(date, { zone: POOL_ZONE })
  if (!date || !day.isValid) return null
  const prev = parse(previousIso)
  const target = prev
    ? prev.set({ year: day.year, month: day.month, day: day.day })
    : day.endOf('day').set({ millisecond: 0 })
  return target.toUTC().toISO({ suppressMilliseconds: true })
}

/**
 * Días naturales (en Madrid) que faltan para `iso`: 0 = vence hoy (o ya ha vencido), 1 = mañana.
 * `null` sin fecha.
 */
export function daysUntil(iso: string | null | undefined, now: DateTime = DateTime.now()): number | null {
  const d = parse(iso)
  if (!d) return null
  const today = now.setZone(POOL_ZONE).startOf('day')
  const days = Math.round(d.startOf('day').diff(today, 'days').days)
  return Math.max(0, days)
}

/** Fin de un periodo de 12 meses que empieza en `iso` (renovación pagada por adelantado). */
export function nextPeriodEnd(iso: string | null | undefined): string | null {
  const d = parse(iso)
  return d ? d.plus({ years: 1 }).toUTC().toISO({ suppressMilliseconds: true }) : null
}

/** El periodo vigente vence dentro de la ventana de renovación (30 días). */
export function isRenewalDue(pool: PoolSummary | null, now: DateTime = DateTime.now()): boolean {
  if (!pool || pool.state !== 'active') return false
  const days = daysUntil(pool.valid_until, now)
  return days !== null && days <= RENEWAL_WINDOW_DAYS
}

/**
 * Motivo por el que una gira Custom no puede enviar WhatsApp aunque su suscripción esté activa:
 * el plan del cliente venció, está pendiente de pago, cancelado o no existe. `null` si no es
 * Custom o si tiene un periodo vigente (agotar el cupo es otro caso: el del 100 %).
 */
export type CustomPoolProblem = 'expired' | 'pending_payment' | 'cancelled' | 'no_pool'

export function customPoolProblem(usage: {
  plan_code: string
  custom_pool?: PoolSummary | null
}): CustomPoolProblem | null {
  if (usage.plan_code !== 'custom') return null
  const pool = usage.custom_pool
  if (!pool) return 'no_pool'
  if (pool.state === 'active') return null
  if (pool.state === 'expired' || pool.state === 'pending_payment' || pool.state === 'cancelled') {
    return pool.state
  }
  // `scheduled` sin vigente (no debería darse: el backend enseña el vigente primero).
  return 'no_pool'
}
