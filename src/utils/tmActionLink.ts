import { DateTime } from 'luxon'
import { clockLabel } from '@/utils/clock'
import {
  CIRIUM_FLIGHT_NOTICE,
  type TmLinkCloseReason,
  type TmLinkView,
} from '@/composables/useTmActions'

/**
 * Helpers puros de la vista pública del enlace de acción del TM (`TmActionLinkView`, spec
 * 2026-12-19-conector-acciones-tm-whatsapp §7.4).
 */

/**
 * Hora «HH:mmH» de un instante en la zona dada (`actionZone`, UTC si falta o no es válida).
 * Los instantes se comparan en UTC; esto solo es texto (§6.3).
 */
export function actionClock(iso: string | null | undefined, zone: string | null | undefined) {
  if (!iso) return ''
  const dt = DateTime.fromISO(iso, { setZone: true })
  if (!dt.isValid) return ''
  const inZone = dt.setZone(zone || 'UTC')
  return clockLabel((inZone.isValid ? inZone : dt.toUTC()).toISO())
}

/**
 * Zona en la que se pintan las horas de la acción: `timezone` (en «faltan por confirmar», la de la
 * actividad) o, si el backend no la manda, la de la gira.
 */
export function actionZone(view: Pick<TmLinkView, 'timezone' | 'tour_timezone'>): string {
  return view.timezone || view.tour_timezone
}

/**
 * Ruta interna de «Revisar en Giras»: `review_path` del backend si es una ruta de la app (empieza
 * por `/`, no por `//` ni `/` + barra invertida, sin espacios); si no, Mi Gira → Avisos con la
 * acción. Nunca navega fuera de la app (sin open redirect).
 */
export function reviewPath(view: Pick<TmLinkView, 'review_path' | 'action_uuid'>): string {
  const path = view.review_path
  if (typeof path === 'string' && /^\/(?![/\\])/.test(path) && !/[\s]/.test(path)) return path
  return `/tour?tab=notices&approval=${encodeURIComponent(view.action_uuid)}`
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

const CIRIUM_KEYS = 'tmActions.link.cirium'

const CIRIUM_COPY: LinkCopy = {
  approveTitle: `${CIRIUM_KEYS}.approveTitle`,
  deadline: `${CIRIUM_KEYS}.deadline`,
  approving: `${CIRIUM_KEYS}.approving`,
  done: `${CIRIUM_KEYS}.done`,
  alreadyDone: `${CIRIUM_KEYS}.alreadyDone`,
}

/** Textos de la tarjeta para el tipo de la acción; los genéricos (lote de cambios) si no lo hay. */
export function linkCopy(view: Pick<TmLinkView, 'type'>): LinkCopy {
  if (view.type === RESEND_UNCONFIRMED) return RESEND_COPY
  if (view.type === CIRIUM_FLIGHT_NOTICE) return CIRIUM_COPY
  return GENERIC_COPY
}

const RESEND_KEYS = 'tmActions.link.resendUnconfirmed'

/** Texto de cada motivo de cierre de «faltan por confirmar» (§5.11, C5). */
export const RESEND_CLOSE_REASON_KEYS: Record<TmLinkCloseReason, string> = {
  all_confirmed: `${RESEND_KEYS}.allConfirmed`,
  deadline_passed: `${RESEND_KEYS}.started`,
  activity_gone: `${RESEND_KEYS}.activityGone`,
  plan_limit_reached: `${RESEND_KEYS}.noQuota`,
  tour_notifications_blocked: `${RESEND_KEYS}.notificationsPaused`,
  stale: `${RESEND_KEYS}.activityChanged`,
  nothing_held: `${RESEND_KEYS}.notPending`,
  mode_changed: `${RESEND_KEYS}.notPending`,
  connector_disabled: `${RESEND_KEYS}.connectorDisabled`,
  no_recipient: `${RESEND_KEYS}.noRecipient`,
  approver_lost: `${RESEND_KEYS}.approverLost`,
  // Motivos de C4: no se dan en «faltan por confirmar».
  notice_sent: `${RESEND_KEYS}.notPending`,
  notice_discarded: `${RESEND_KEYS}.notPending`,
  notice_expired: `${RESEND_KEYS}.notPending`,
  notice_gone: `${RESEND_KEYS}.notPending`,
  flight_departed: `${RESEND_KEYS}.notPending`,
  no_longer_applies: `${RESEND_KEYS}.notPending`,
  no_recipients: `${RESEND_KEYS}.notPending`,
}

/** Motivos de cierre de C3 (lote de cambios), con texto propio en cualquier tipo de acción. */
export const BATCH_CLOSE_REASON_KEYS: Partial<Record<TmLinkCloseReason, string>> = {
  nothing_held: 'tmActions.closeReason.nothingHeld',
  mode_changed: 'tmActions.closeReason.modeChanged',
  connector_disabled: 'tmActions.closeReason.connectorDisabled',
  no_recipient: 'tmActions.closeReason.noRecipient',
  approver_lost: 'tmActions.closeReason.approverLost',
}

/**
 * Texto de cada motivo de cierre del aviso de vuelo de Cirium (C4, plan §3.3). Los comunes del
 * modo aprobación (`mode_changed`, `approver_lost`…) reutilizan los de C3.
 */
export const CIRIUM_CLOSE_REASON_KEYS: Record<TmLinkCloseReason, string> = {
  all_confirmed: 'tmActions.link.stale',
  nothing_held: `${CIRIUM_KEYS}.noticeExpired`,
  mode_changed: 'tmActions.closeReason.modeChanged',
  connector_disabled: 'tmActions.closeReason.connectorDisabled',
  no_recipient: 'tmActions.closeReason.noRecipient',
  approver_lost: 'tmActions.closeReason.approverLost',
  activity_gone: `${CIRIUM_KEYS}.activityGone`,
  deadline_passed: `${CIRIUM_KEYS}.noticeExpired`,
  plan_limit_reached: 'tmActions.closeReason.noQuota',
  tour_notifications_blocked: `${CIRIUM_KEYS}.notificationsPaused`,
  stale: 'tmActions.link.stale',
  notice_sent: `${CIRIUM_KEYS}.noticeSent`,
  notice_discarded: `${CIRIUM_KEYS}.noticeDiscarded`,
  notice_expired: `${CIRIUM_KEYS}.noticeExpired`,
  notice_gone: `${CIRIUM_KEYS}.noticeExpired`,
  flight_departed: `${CIRIUM_KEYS}.flightDeparted`,
  no_longer_applies: `${CIRIUM_KEYS}.noLongerApplies`,
  no_recipients: `${CIRIUM_KEYS}.noRecipients`,
}

/** Texto del `close_reason` de una «faltan por confirmar» ya cerrada; `null` si no hay. */
function resendCloseReasonMessage(view: TmLinkView): LinkMessage | null {
  if (view.type !== RESEND_UNCONFIRMED || view.status === 'pending' || !view.close_reason) {
    return null
  }
  const key = RESEND_CLOSE_REASON_KEYS[view.close_reason]
  return key ? { key } : null
}

/**
 * Texto de una acción cerrada sin ejecutar (`dismissed`, `expired`…). En «faltan por confirmar»
 * manda el `close_reason`; sin él, un texto neutro: el `status` solo no dice el motivo.
 */
function closedMessage(view: TmLinkView): LinkMessage {
  if (view.type === RESEND_UNCONFIRMED) {
    return resendCloseReasonMessage(view) ?? { key: `${RESEND_KEYS}.notPending` }
  }
  if (view.type === CIRIUM_FLIGHT_NOTICE) {
    const key = view.close_reason ? CIRIUM_CLOSE_REASON_KEYS[view.close_reason] : undefined
    return { key: key ?? 'tmActions.link.stale' }
  }
  const key = view.close_reason ? BATCH_CLOSE_REASON_KEYS[view.close_reason] : undefined
  return { key: key ?? 'tmActions.link.stale' }
}

/** Texto de `result.reminders_reason` (sin cupo o avisos en pausa); `null` si no hay. */
export const REMINDERS_REASON_KEYS: Record<string, string> = {
  plan_limit_reached: `${RESEND_KEYS}.noQuota`,
  plan_limit_unavailable: `${RESEND_KEYS}.noQuota`,
  tour_notifications_blocked: `${RESEND_KEYS}.notificationsPaused`,
}

/** «Faltan por confirmar» ejecutada sin reenviar a nadie (`result.reminders_sent === 0`). */
function resentToNobody(view: TmLinkView): boolean {
  return view.type === RESEND_UNCONFIRMED && view.result?.reminders_sent === 0
}

/** Texto de una «faltan por confirmar» que no reenvió a nadie: el motivo si lo hay. */
function nobodyMessage(view: TmLinkView): LinkMessage {
  const reason = view.result?.reminders_reason
  const key = reason ? REMINDERS_REASON_KEYS[reason] : undefined
  return { key: key ?? `${RESEND_KEYS}.nobodyResent` }
}

/**
 * Texto del resultado de una acción vista por el enlace: el `outcome` de `approve/` (como las
 * respuestas de §6.5) o, sin él, el `status` con que llegó la acción. `null` si sigue pendiente.
 */
export function linkResultMessage(view: TmLinkView): LinkMessage | null {
  const copy = linkCopy(view)
  const time = actionClock(view.resolved_at, actionZone(view))
  const withTime = (key: string): LinkMessage =>
    time ? { key, params: { time } } : { key: copy.done }
  const nobody = nobodyMessage(view)

  // Un OK sin cupo o con los avisos en pausa se cierra con su motivo, sea cual sea el `status`.
  const reason = resendCloseReasonMessage(view)
  if (reason) return reason

  switch (view.outcome) {
    case 'executed':
      return resentToNobody(view) ? nobody : { key: copy.done }
    case 'already_executed':
      return resentToNobody(view) ? nobody : withTime(copy.alreadyDone)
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
      return resentToNobody(view) ? nobody : withTime(copy.alreadyDone)
    case 'auto_executed':
      return withTime('tmActions.link.alreadyAuto')
    default:
      // superseded, rejected_stale, expired, dismissed (o un estado nuevo del backend)
      return closedMessage(view)
  }
}
