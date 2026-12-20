import { DateTime } from 'luxon'
import { clockLabel } from '@/utils/clock'
import type { TmLinkView } from '@/composables/useTmActions'

/**
 * Helpers puros de la vista pública del enlace de acción del TM (`TmActionLinkView`, spec
 * 2026-12-19-conector-acciones-tm-whatsapp §7.4).
 */

/**
 * Hora «HH:mmH» de un instante en la zona de la gira (`tour_timezone`, UTC si falta o no es
 * válida). Los instantes se comparan en UTC; esto solo es texto (§6.3).
 */
export function actionClock(iso: string | null | undefined, zone: string | null | undefined) {
  if (!iso) return ''
  const dt = DateTime.fromISO(iso, { setZone: true })
  if (!dt.isValid) return ''
  const inZone = dt.setZone(zone || 'UTC')
  return clockLabel((inZone.isValid ? inZone : dt.toUTC()).toISO())
}

export interface LinkMessage {
  key: string
  params?: Record<string, string>
}

/**
 * Texto del resultado de una acción vista por el enlace: el `outcome` de `approve/` (como las
 * respuestas de §6.5) o, sin él, el `status` con que llegó la acción. `null` si sigue pendiente.
 */
export function linkResultMessage(view: TmLinkView): LinkMessage | null {
  const time = actionClock(view.resolved_at, view.tour_timezone)
  const withTime = (key: string): LinkMessage =>
    time ? { key, params: { time } } : { key: 'tmActions.link.done' }

  switch (view.outcome) {
    case 'executed':
      return { key: 'tmActions.link.done' }
    case 'already_executed':
      return withTime('tmActions.link.alreadyDone')
    case 'auto_executed':
      return withTime('tmActions.link.alreadyAuto')
    case 'stale':
    case 'superseded':
      return { key: 'tmActions.link.stale' }
    default:
      break
  }
  switch (view.status) {
    case 'pending':
      return null
    case 'executed':
      return withTime('tmActions.link.alreadyDone')
    case 'auto_executed':
      return withTime('tmActions.link.alreadyAuto')
    default:
      // superseded, rejected_stale, expired, dismissed (o un estado nuevo del backend)
      return { key: 'tmActions.link.stale' }
  }
}
