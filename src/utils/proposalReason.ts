/**
 * Motivo legible de una propuesta de actividad (fase 1 en la revisión del importador y fase 2b en
 * el bloque «Propuestas»): clave i18n `importer.proposals.reason.*` y sus parámetros. Sin
 * aeropuerto, los motivos que lo citan usan la variante `…NoAirport`.
 */

export type ProposalReasonCode =
  | 'flight_arrival'
  | 'no_hotel_after_arrival'
  | 'flight_departure'
  | 'before_event'
  | 'after_event'

/** Motivos cuyo texto cita el aeropuerto (tienen variante `…NoAirport`). */
const WITH_AIRPORT: readonly string[] = [
  'flight_arrival',
  'no_hotel_after_arrival',
  'flight_departure',
]

export function proposalReasonKey(
  code: ProposalReasonCode | string | null | undefined,
  params?: { time?: string; airport?: string; title?: string } | null
): { key: string; params: Record<string, string> } | null {
  if (!code) return null
  const out = {
    time: params?.time ?? '',
    airport: params?.airport ?? '',
    title: params?.title ?? '',
  }
  const suffix = WITH_AIRPORT.includes(code) && !out.airport ? 'NoAirport' : ''
  return { key: `importer.proposals.reason.${code}${suffix}`, params: out }
}
