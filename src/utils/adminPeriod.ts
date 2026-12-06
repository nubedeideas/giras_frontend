/**
 * Periodo de Costes del Panel Admin (spec 2026-12-06 panel admin ajustes, §4.1): mes natural o
 * rango de días UTC (extremos incluidos, máximo 366 días). Funciones puras: los atajos se calculan
 * a partir del día del servidor (`period.today` de la respuesta), nunca con el reloj del navegador.
 */
import { DateTime } from 'luxon'

const DAY_FORMAT = 'yyyy-MM-dd'
const MONTH_FORMAT = 'yyyy-MM'
/** Máximo de días de un rango (ambos extremos incluidos), como `parse_period` del backend. */
export const PERIOD_MAX_DAYS = 366

/** Bloque `period` de `costs/ai/`, `costs/chartmetric/` y `twilio-costs/summary/`. */
export interface AdminPeriod {
  kind: 'month' | 'range'
  /** `AAAA-MM` en modo mes, `null` en rango. */
  month: string | null
  /** `AAAA-MM-DD`, días UTC incluidos. */
  from: string
  to: string
  days: number
  /** Día UTC del servidor: base de los atajos del frontend. */
  today: string
  previous: { from: string; to: string }
}

export type CostsPeriod =
  | { kind: 'month'; month: string }
  | { kind: 'range'; from: string; to: string }

/** Query de los endpoints de Costes: `{month}` o `{from, to}`. */
export type CostsPeriodQuery = { month: string } | { from: string; to: string }

export type PeriodPreset = 'month' | 'last30' | 'last90' | 'ytd' | 'custom'
export type RangePreset = 'last30' | 'last90' | 'ytd'
export const RANGE_PRESETS: RangePreset[] = ['last30', 'last90', 'ytd']

export type RangeError = 'inverted' | 'tooLong' | 'future'

function day(value: string): DateTime {
  return DateTime.fromFormat(value, DAY_FORMAT, { zone: 'utc' })
}

/** `AAAA-MM-DD` válido (año ≥ 2000, como el backend). */
export function isPeriodDay(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const d = day(value)
  return d.isValid && d.year >= 2000
}

/** `AAAA-MM` válido (año ≥ 2000). */
export function isPeriodMonth(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}$/.test(value)) return false
  const d = DateTime.fromFormat(value, MONTH_FORMAT, { zone: 'utc' })
  return d.isValid && d.year >= 2000
}

/** Días del rango contando los dos extremos. */
export function rangeDays(from: string, to: string): number {
  return Math.round(day(to).diff(day(from), 'days').days) + 1
}

/** Rango de un atajo que acaba en `today` (incluido). «Este año» = 1 de enero..hoy. */
export function presetRange(preset: RangePreset, today: string): { from: string; to: string } {
  const end = day(today)
  const from =
    preset === 'ytd'
      ? end.startOf('year')
      : end.minus({ days: (preset === 'last30' ? 30 : 90) - 1 })
  return { from: from.toFormat(DAY_FORMAT), to: end.toFormat(DAY_FORMAT) }
}

/** Atajo que coincide con `from`/`to` (para que un enlace se muestre como tal); si no, `custom`. */
export function detectPreset(from: string, to: string, today: string | null): PeriodPreset {
  if (!today) return 'custom'
  for (const preset of RANGE_PRESETS) {
    const r = presetRange(preset, today)
    if (r.from === from && r.to === to) return preset
  }
  return 'custom'
}

/** Atajo que corresponde a un periodo. */
export function periodPreset(period: CostsPeriod, today: string | null): PeriodPreset {
  return period.kind === 'month' ? 'month' : detectPreset(period.from, period.to, today)
}

/** Query de la API y de la URL de un periodo. */
export function periodQuery(period: CostsPeriod): CostsPeriodQuery {
  return period.kind === 'month' ? { month: period.month } : { from: period.from, to: period.to }
}

/** Clave estable de un periodo (`''` = sin periodo: el backend usa el mes en curso). */
export function periodKey(period: CostsPeriod | null | undefined): string {
  if (!period) return ''
  return period.kind === 'month' ? `m:${period.month}` : `r:${period.from}:${period.to}`
}

/**
 * Error del rango antes de pedir nada: `inverted` si `from > to`, `tooLong` si pasa de 366 días
 * (contando los dos extremos) y, con `today`, `future` si `to` es posterior. `null` si es válido
 * (o si alguna fecha no se puede leer: de eso se ocupa quien llama).
 */
export function rangeError(from: string, to: string, today?: string | null): RangeError | null {
  const a = day(from)
  const b = day(to)
  if (!a.isValid || !b.isValid) return null
  if (a > b) return 'inverted'
  if (rangeDays(from, to) > PERIOD_MAX_DAYS) return 'tooLong'
  if (today && to > today) return 'future'
  return null
}

function single(value: unknown): string {
  if (Array.isArray(value)) value = value[0]
  return typeof value === 'string' ? value : ''
}

/**
 * Periodo de la URL (`?month=` o `?from&to`). Valores no válidos (formato, año < 2000, rango
 * invertido o de más de 366 días, `month` junto con `from`/`to`) se ignoran: `null`.
 */
export function parsePeriodQuery(query: Record<string, unknown>): CostsPeriod | null {
  const month = single(query.month)
  const from = single(query.from)
  const to = single(query.to)
  if (month && (from || to)) return null
  if (month) return isPeriodMonth(month) ? { kind: 'month', month } : null
  if (!isPeriodDay(from) || !isPeriodDay(to)) return null
  return rangeError(from, to) ? null : { kind: 'range', from, to }
}

/** ¿Trae la URL algún parámetro de periodo? */
export function hasPeriodQuery(query: Record<string, unknown>): boolean {
  return ['month', 'from', 'to'].some((k) => query[k] !== undefined)
}

/**
 * Periodo que devolvió el backend. Sin bloque `period` (backend anterior a la spec), el `month`
 * de la respuesta.
 */
export function responsePeriod(res: {
  month: string | null
  period?: AdminPeriod | null
}): CostsPeriod | null {
  const p = res.period
  if (p) {
    if (p.kind === 'month' && p.month) return { kind: 'month', month: p.month }
    return { kind: 'range', from: p.from, to: p.to }
  }
  return res.month ? { kind: 'month', month: res.month } : null
}

export type BucketUnit = 'day' | 'week' | 'month'

export interface PeriodBar {
  /** Primer día (`AAAA-MM-DD`) de la barra dentro del periodo. */
  from: string
  /** Último día de la barra dentro del periodo. */
  to: string
  calls: number
  /** Altura relativa a la barra con más llamadas, 0-100. */
  pct: number
}

/** Hasta 62 días, una barra por día; hasta 186, por semana ISO; el resto, por mes. */
export function bucketUnit(days: number): BucketUnit {
  if (days <= 62) return 'day'
  if (days <= 186) return 'week'
  return 'month'
}

/**
 * Agrupa la serie diaria (`daily`, solo días con llamadas) del periodo `from..to` en barras por
 * día, semana ISO (lunes a domingo) o mes, según el largo. Los huecos sin llamadas cuentan 0; las
 * barras de los extremos se recortan al periodo.
 */
export function bucketDaily(
  daily: { date: string; calls: number }[],
  from: string,
  to: string
): { unit: BucketUnit; bars: PeriodBar[] } {
  const start = day(from)
  const end = day(to)
  if (!start.isValid || !end.isValid || start > end) return { unit: 'day', bars: [] }
  const unit = bucketUnit(rangeDays(from, to))
  const byDate = new Map<string, number>()
  for (const d of daily) byDate.set(d.date, (byDate.get(d.date) ?? 0) + d.calls)

  const bars: Omit<PeriodBar, 'pct'>[] = []
  let cursor = start
  while (cursor <= end) {
    const bucketEnd =
      unit === 'day'
        ? cursor
        : unit === 'week'
          ? cursor.endOf('week').startOf('day')
          : cursor.endOf('month').startOf('day')
    const last = bucketEnd < end ? bucketEnd : end
    let calls = 0
    for (let d = cursor; d <= last; d = d.plus({ days: 1 })) {
      calls += byDate.get(d.toFormat(DAY_FORMAT)) ?? 0
    }
    bars.push({ from: cursor.toFormat(DAY_FORMAT), to: last.toFormat(DAY_FORMAT), calls })
    cursor = last.plus({ days: 1 })
  }
  const max = Math.max(0, ...bars.map((b) => b.calls))
  return {
    unit,
    bars: bars.map((b) => ({ ...b, pct: max ? Math.round((b.calls / max) * 100) : 0 })),
  }
}

/** Primer y último día de un mes `AAAA-MM`. */
export function monthBounds(month: string): { from: string; to: string } | null {
  const d = DateTime.fromFormat(month, MONTH_FORMAT, { zone: 'utc' })
  if (!d.isValid) return null
  return { from: d.toFormat(DAY_FORMAT), to: d.endOf('month').toFormat(DAY_FORMAT) }
}

/** Día `AAAA-MM-DD` legible en el idioma («1 nov 2026»); uno no válido se devuelve tal cual. */
export function formatPeriodDay(date: string, locale: string, format = 'd LLL yyyy'): string {
  const d = day(date)
  return d.isValid ? d.setLocale(locale).toFormat(format) : date
}
