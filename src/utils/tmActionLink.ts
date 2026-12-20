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

export const RESEND_UNCONFIRMED = 'resend_unconfirmed'

/** Claves i18n que cambian según el tipo de acción (§5.11). */
export interface LinkCopy {
  approveTitle: string
  deadline: string
  approving: string
  done: string
  alreadyDone: string
}

const GENERIC_COPY: LinkCopy = {
  approveTitle: 'tmActions.link.approveTitle',
  deadline: 'tmActions.link.deadline',
  approving: 'tmActions.link.approving',
  done: 'tmActions.link.done',
  alreadyDone: 'tmActions.link.alreadyDone',
}

const RESEND_COPY: LinkCopy = {
  approveTitle: 'tmActions.link.resendUnconfirmed.approveTitle',
  deadline: 'tmActions.link.resendUnconfirmed.deadline',
  approving: 'tmActions.link.resendUnconfirmed.approving',
  done: 'tmActions.link.resendUnconfirmed.done',
  alreadyDone: 'tmActions.link.resendUnconfirmed.alreadyDone',
}

/** Textos de la tarjeta para el tipo de la acción; los genéricos (lote de cambios) si no lo hay. */
export function linkCopy(view: Pick<TmLinkView, 'type'>): LinkCopy {
  return view.type === RESEND_UNCONFIRMED ? RESEND_COPY : GENERIC_COPY
}

/**
 * Texto de una acción cerrada sin ejecutar (`dismissed`, `expired`…). En «faltan por confirmar»,
 * `dismissed` es que ya han confirmado todos y `expired` que la actividad ya empezó (§5.11).
 */
function closedMessage(view: TmLinkView): LinkMessage {
  if (view.type === RESEND_UNCONFIRMED) {
    if (view.status === 'dismissed') return { key: 'tmActions.link.resendUnconfirmed.allConfirmed' }
    if (view.status === 'expired') return { key: 'tmActions.link.resendUnconfirmed.started' }
  }
  return { key: 'tmActions.link.stale' }
}

/**
 * Texto del resultado de una acción vista por el enlace: el `outcome` de `approve/` (como las
 * respuestas de §6.5) o, sin él, el `status` con que llegó la acción. `null` si sigue pendiente.
 */
export function linkResultMessage(view: TmLinkView): LinkMessage | null {
  const copy = linkCopy(view)
  const time = actionClock(view.resolved_at, view.tour_timezone)
  const withTime = (key: string): LinkMessage =>
    time ? { key, params: { time } } : { key: copy.done }

  switch (view.outcome) {
    case 'executed':
      return { key: copy.done }
    case 'already_executed':
      return withTime(copy.alreadyDone)
    case 'auto_executed':
      return withTime('tmActions.link.alreadyAuto')
    case 'superseded':
      return { key: 'tmActions.link.stale' }
    case 'stale':
      // El backend agrupa aquí `dismissed` y `expired`: el `status` dice cuál.
      return closedMessage(view)
    default:
      break
  }
  switch (view.status) {
    case 'pending':
      return null
    case 'executed':
      return withTime(copy.alreadyDone)
    case 'auto_executed':
      return withTime('tmActions.link.alreadyAuto')
    default:
      // superseded, rejected_stale, expired, dismissed (o un estado nuevo del backend)
      return closedMessage(view)
  }
}
