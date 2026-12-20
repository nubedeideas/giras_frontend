import { DateTime } from 'luxon'
import type { DayHotelDistance, DayKind, DayTransfer } from '@/composables/useDaySheet'
import type { Translate } from '@/utils/reminders'
import { zoneAbbr } from '@/utils/crewPortal'
import { clockLabel } from '@/utils/clock'

/** Utilidades puras del day sheet (vista del día del crew). */

const VEHICLES: ReadonlySet<string> = new Set(['van', 'bus', 'car', 'train'])

/** Tipo de vehículo con traducción propia (`other` y desconocidos no la tienen). */
export function isKnownVehicle(type: string | null | undefined): boolean {
  return !!type && VEHICLES.has(type)
}

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v)
}

/** "6,4 km" (es) / "6.4 km" (en) por debajo de 10; "120 km" desde 10. '' si no hay. */
export function distanceLabel(km: number | null | undefined, locale: string): string {
  if (!isNum(km) || km < 0) return ''
  if (km >= 10) return `${Math.round(km)} km`
  const value = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 }).format(km)
  return `${value} km`
}

/** "15 min", "1 h 20 min", "1 h". '' si no hay. */
export function durationLabel(min: number | null | undefined): string {
  if (!isNum(min) || min < 0) return ''
  const total = Math.round(min)
  if (total < 60) return `${total} min`
  const h = Math.floor(total / 60)
  const m = total % 60
  return m ? `${h} h ${m} min` : `${h} h`
}

/** Partes del chip de un traslado: distancia · duración · vehículo, sin las vacías. */
export function transferChip(
  transfer: DayTransfer | null | undefined,
  t: Translate,
  locale: string
): string {
  if (!transfer) return ''
  const type = transfer.transport_type
  return [
    distanceLabel(transfer.distance_km, locale),
    durationLabel(transfer.duration_minutes),
    isKnownVehicle(type) ? t(`daySheet.vehicle.${type}`) : '',
  ]
    .filter(Boolean)
    .join(' · ')
}

/** "A 15 min de Hotel Arts" o, sin nombre, "A 15 min del hotel". '' si no hay duración. */
export function hotelDistanceLabel(
  info: DayHotelDistance | null | undefined,
  t: Translate
): string {
  if (!info) return ''
  const min = durationLabel(info.duration_minutes)
  if (!min) return ''
  return info.hotel_name
    ? t('daySheet.hotelDistance', { min, hotel: info.hotel_name })
    : t('daySheet.hotelDistanceNoName', { min })
}

/** "New York": último segmento de la IANA con espacios. */
export function zoneCity(zone: string): string {
  return (zone.split('/').pop() ?? zone).replace(/_/g, ' ')
}

/** "Madrid (CET)": último segmento de la IANA con espacios y su abreviatura en ese instante. */
export function zoneLabel(zone: string, iso: string): string {
  const city = zoneCity(zone)
  const abbr = zoneAbbr(iso, zone)
  return abbr && abbr !== city ? `${city} (${abbr})` : city
}

export function dayKindLabel(kind: DayKind, t: Translate): string {
  return t(`daySheet.kind.${kind}`)
}

/** "jueves, 4 de diciembre" / "Thursday, December 4" (fecha de calendario, sin zona). */
export function fullDayLabel(date: string, locale: string): string {
  const dt = DateTime.fromISO(date, { zone: 'utc' })
  if (!dt.isValid) return date
  return dt.setLocale(locale).toLocaleString({ weekday: 'long', day: 'numeric', month: 'long' })
}

/** Instante de referencia para la abreviatura de la zona: mediodía de la fecha en esa zona. */
export function noonIso(date: string, zone: string): string {
  const dt = DateTime.fromISO(`${date}T12:00:00`, { zone })
  return (dt.isValid ? dt : DateTime.fromISO(`${date}T12:00:00`, { zone: 'utc' })).toISO() ?? date
}

export type DaySectionId = 'horario' | 'contactos'

/**
 * Hora anterior de un cambio del Day Sheet (`before_time`, spec 2026-12-19 §7.2) en «HH:mmH».
 * Llega ya formateada («15:00», «15:00H») o como ISO; el ISO se pasa a `zone` (la de la
 * actividad o la de la cabecera). '' si falta. Un texto que no es ni lo uno ni lo otro, tal cual.
 */
export function beforeTimeLabel(value: string | null | undefined, zone: string): string {
  const raw = (value ?? '').trim()
  if (!raw) return ''
  const clock = /^(\d{1,2}):(\d{2})(?::\d{2})?H?$/i.exec(raw)
  if (clock) return `${clock[1].padStart(2, '0')}:${clock[2]}H`
  if (raw.includes('T')) {
    const dt = DateTime.fromISO(raw, { setZone: true })
    if (!dt.isValid) return raw
    const zoned = zone ? dt.setZone(zone) : dt
    return clockLabel((zoned.isValid ? zoned : dt).toISO())
  }
  return raw
}

/**
 * Día corto de una hora anterior de otro día, como el email del Day Sheet
 * (`day_sheet_marks.py::before_text`): «vie 18/12» (es) / «Fri 12/18» (en). '' si no es válida.
 */
export function beforeDayLabel(date: string, locale: string): string {
  const dt = DateTime.fromISO(date, { zone: 'utc' })
  if (!dt.isValid) return ''
  const pattern = locale.startsWith('en') ? 'ccc LL/dd' : 'ccc dd/LL'
  return dt.setLocale(locale).toFormat(pattern).replace('.', '')
}

/**
 * Día de una hora anterior si difiere del de la vista: «vie 18/12» o ''. Sin `beforeDate` o sin
 * `viewDate` (backend anterior a `before_date`), '' como si fuera el mismo día.
 */
export function beforeDayIfOther(
  beforeDate: string | null | undefined,
  viewDate: string | null | undefined,
  locale: string
): string {
  if (!beforeDate || !viewDate || beforeDate === viewDate) return ''
  return beforeDayLabel(beforeDate, locale)
}

/**
 * «antes 15:00H» o, si la hora anterior (`beforeDate`, «YYYY-MM-DD» local) es de otro día que
 * el de la vista (`viewDate`), «antes vie 18/12 15:00H». '' sin hora anterior.
 */
export function beforeChangeText(
  beforeTime: string | null | undefined,
  beforeDate: string | null | undefined,
  viewDate: string | null | undefined,
  zone: string,
  t: Translate,
  locale: string
): string {
  const time = beforeTimeLabel(beforeTime, zone)
  if (!time) return ''
  const day = beforeDayIfOther(beforeDate, viewDate, locale)
  return day ? t('daySheet.beforeOn', { day, time }) : t('daySheet.before', { time })
}
