import { DateTime } from 'luxon'
import type { DayHotelDistance, DayKind, DayTransfer } from '@/composables/useDaySheet'
import type { Translate } from '@/utils/reminders'
import { zoneAbbr } from '@/utils/crewPortal'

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
