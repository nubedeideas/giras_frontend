import { DateTime } from 'luxon'

/**
 * Hora de reloj «09:30H» en el offset del propio ISO (no en la zona del navegador). '' si el ISO
 * falta o no es válido. Es la única función que añade la «H» (spec day sheet y login, D7): day
 * sheet, portal del crew, bloque enriquecido y cabecera del detalle de una actividad.
 */
export function clockLabel(iso: string | null | undefined): string {
  if (!iso) return ''
  const dt = DateTime.fromISO(iso, { setZone: true })
  if (!dt.isValid) return ''
  return `${dt.toFormat('HH:mm')}H`
}
