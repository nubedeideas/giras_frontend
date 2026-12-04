import { DateTime } from 'luxon'
import type {
  ActivityEnrichment,
  FlightEnrichment,
  HotelEnrichment,
  TransferEnrichment,
  VenueEnrichment,
} from '@/types/enrichment'
import { clockLabel } from '@/utils/clock'

/** Utilidades puras del bloque enriquecido (spec actividades-detalle-enriquecido §5.2). */

/** Solo enlaces http(s): un `javascript:` o un texto suelto no llega a un `href`. */
export function safeHref(url: string | null | undefined): string | null {
  const value = (url ?? '').trim()
  return /^https?:\/\//i.test(value) ? value : null
}

/** `tel:` con dígitos y `+`; `null` si no queda ningún dígito. */
export function telHref(phone: string | null | undefined): string | null {
  const digits = (phone ?? '').replace(/[^\d+]/g, '')
  return /\d/.test(digits) ? `tel:${digits}` : null
}

/** «example.com» a partir de una web (sin protocolo ni `www.`). */
export function websiteLabel(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '')
  } catch {
    return url
  }
}

/** «15:00H» si el check-in es «HH:MM»; si no, el texto tal cual. */
export function checkInLabel(value: string | null | undefined): string {
  const raw = (value ?? '').trim()
  const m = /^(\d{1,2}):(\d{2})$/.exec(raw)
  if (!m) return raw
  const label = clockLabel(`2000-01-01T${m[1].padStart(2, '0')}:${m[2]}:00Z`)
  return label || raw
}

/** Fecha corta «vie 5 dic» de un ISO en su propio offset. */
export function shortDayLabel(iso: string, locale: string): string {
  const dt = DateTime.fromISO(iso, { setZone: true })
  return dt.isValid ? dt.setLocale(locale).toFormat('ccc d LLL') : ''
}

/** La llegada cae en otro día local que la salida (cada una en su zona). */
export function arrivesOtherDay(departure: string, arrival: string | null): boolean {
  if (!arrival) return false
  const d = DateTime.fromISO(departure, { setZone: true })
  const a = DateTime.fromISO(arrival, { setZone: true })
  if (!d.isValid || !a.isValid) return false
  return d.toISODate() !== a.toISODate()
}

function flightHasContent(f: FlightEnrichment): boolean {
  return !!(
    f.flight_number ||
    f.airline ||
    f.departure?.code ||
    f.departure?.city ||
    f.arrival?.code ||
    f.arrival?.city ||
    clockLabel(f.departure?.local)
  )
}

function transferHasContent(t: TransferEnrichment): boolean {
  return !!(
    t.origin?.name ||
    t.origin?.address ||
    t.destination?.name ||
    t.destination?.address ||
    t.distance_km != null ||
    t.duration_minutes != null ||
    t.vehicle_plate ||
    t.driver_name ||
    t.driver_phone ||
    safeHref(t.route_url)
  )
}

function venueHasContent(v: VenueEnrichment): boolean {
  return !!(
    v.name ||
    v.address ||
    v.phone ||
    safeHref(v.website) ||
    v.capacity ||
    safeHref(v.maps_url) ||
    safeHref(v.directions_url) ||
    v.hotel
  )
}

function hotelHasContent(h: HotelEnrichment): boolean {
  return !!(
    h.name ||
    h.address ||
    h.check_in_time ||
    h.confirmation_number ||
    safeHref(h.maps_url) ||
    safeHref(h.directions_url)
  )
}

/** El bloque tiene algo que pintar (si no, no se renderiza). Acepta `enrichment` ausente. */
export function enrichmentHasContent(e: ActivityEnrichment | null | undefined): boolean {
  if (!e) return false
  switch (e.kind) {
    case 'flight':
      return !!e.flight && flightHasContent(e.flight)
    case 'transfer':
      return !!e.transfer && transferHasContent(e.transfer)
    case 'venue':
      return !!e.venue && venueHasContent(e.venue)
    case 'hotel':
      return !!e.hotel && hotelHasContent(e.hotel)
    default:
      return false
  }
}
