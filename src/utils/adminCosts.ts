import { DateTime } from 'luxon'
import { AI_FEATURES, type AiFeature } from '@/composables/useAdminCosts'

/**
 * Helpers puros de la pestaña Costes del Panel Admin (spec panel admin v2, §4.7).
 */

/** Clave i18n de una función de IA; las que no conoce el frontend caen en «Otras». */
export function aiFeatureKey(feature: string): AiFeature {
  return (AI_FEATURES as readonly string[]).includes(feature) ? (feature as AiFeature) : 'other'
}

/** Entero con separador de miles del idioma («12.345»). */
export function formatCount(n: number | null | undefined, locale: string): string {
  if (n === null || n === undefined || !Number.isFinite(n)) return '—'
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(n)
}

/** Diferencia de enteros con signo explícito («+12», «−3», «0»). */
export function formatCountDelta(current: number, previous: number, locale: string): string {
  const diff = current - previous
  const formatted = formatCount(Math.abs(diff), locale)
  if (diff > 0) return `+${formatted}`
  if (diff < 0) return `−${formatted}`
  return formatted
}

/** Porcentaje de `part` sobre `total` con un decimal («12,5 %»); total 0 → «—». */
export function formatShare(part: number, total: number, locale: string): string {
  if (!total) return '—'
  return new Intl.NumberFormat(locale, {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(part / total)
}

/** Precio por millón de tokens en USD, sin ceros de relleno («0,075», «2,5»). */
export function formatPricePerM(price: number, locale: string): string {
  if (!Number.isFinite(price)) return '—'
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 4 }).format(price)
}

export interface DailyBar {
  /** `AAAA-MM-DD` (UTC). */
  date: string
  calls: number
  /** Altura relativa al día con más llamadas, 0-100. */
  pct: number
}

/**
 * Serie diaria completa del mes (UTC): un punto por día, con 0 en los días que el backend no
 * devuelve. En el mes en curso se corta en hoy (UTC) para no pintar días futuros vacíos.
 */
export function dailySeries(
  month: string,
  daily: { date: string; calls: number }[],
  now: DateTime = DateTime.utc()
): DailyBar[] {
  const start = DateTime.fromFormat(month, 'yyyy-MM', { zone: 'utc' })
  if (!start.isValid) return []
  const byDate = new Map<string, number>()
  for (const d of daily) byDate.set(d.date, (byDate.get(d.date) ?? 0) + d.calls)
  const today = now.setZone('utc').startOf('day')
  const monthEnd = start.endOf('month').startOf('day')
  const end = today < monthEnd && today >= start ? today : monthEnd
  const days: { date: string; calls: number }[] = []
  const total = Math.round(end.diff(start, 'days').days) + 1
  for (let i = 0; i < total; i++) {
    const date = start.plus({ days: i }).toFormat('yyyy-MM-dd')
    days.push({ date, calls: byDate.get(date) ?? 0 })
  }
  const max = Math.max(0, ...days.map((d) => d.calls))
  return days.map((d) => ({ ...d, pct: max ? Math.round((d.calls / max) * 100) : 0 }))
}
