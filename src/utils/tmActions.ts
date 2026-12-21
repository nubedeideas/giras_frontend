import { ApiError } from '@/utils/apiClient'
import { isTmOnly } from '@/utils/notificationErrors'
import type { Translate } from '@/utils/reminders'
import {
  ACTION_NOT_PENDING,
  ACTION_STALE,
  CIRIUM_FLIGHT_NOTICE,
  notPendingCloseReason,
  tmActionErrorCodes,
  type TmAction,
  type TmActionDetail,
  type CiriumFlightSummary,
  type TmActionResult,
  type TmLinkCloseReason,
} from '@/composables/useTmActions'
import {
  CIRIUM_CLOSE_REASON_KEYS,
  REMINDERS_REASON_KEYS,
  RESEND_CLOSE_REASON_KEYS,
  RESEND_UNCONFIRMED,
  actionClock,
  actionZone,
} from '@/utils/tmActionLink'

/**
 * Helpers puros de la hoja del lote y del historial de acciones del TM en Mi Gira → Avisos (spec
 * 2026-12-19-conector-acciones-tm-whatsapp §7.3, fase C3). Las horas, en la zona de la acción
 * (`actionZone`: `timezone` o, si falta, `tour_timezone`), con el formato «HH:mmH» de la app.
 */

type Plural = (key: string, named: Record<string, unknown>, plural: number) => string

type ZonedAction = Pick<TmAction, 'timezone' | 'tour_timezone'>

/** «14:45H» de un instante de la acción, en su zona. */
export function tmActionClock(action: ZonedAction, iso: string | null | undefined): string {
  return actionClock(iso, actionZone(action))
}

// ─── Motivos de cierre ───────────────────────────────────────────────────────

/** Motivos de cierre de las acciones que no son «faltan por confirmar» (lote de cambios…). */
const GENERIC_CLOSE_REASON_KEYS: Record<TmLinkCloseReason, string> = {
  plan_limit_reached: 'tmActions.closeReason.noQuota',
  tour_notifications_blocked: 'tmActions.closeReason.notificationsPaused',
  deadline_passed: 'tmActions.status.expired',
  stale: 'tmActions.status.stale',
  all_confirmed: RESEND_CLOSE_REASON_KEYS.all_confirmed,
  activity_gone: RESEND_CLOSE_REASON_KEYS.activity_gone,
  nothing_held: 'tmActions.closeReason.nothingHeld',
  mode_changed: 'tmActions.closeReason.modeChanged',
  connector_disabled: 'tmActions.closeReason.connectorDisabled',
  no_recipient: 'tmActions.closeReason.noRecipient',
  approver_lost: 'tmActions.closeReason.approverLost',
  // Motivos de C4: solo los da `cirium_flight_notice` (mapa propio); aquí, el texto neutro.
  notice_sent: 'tmActions.status.stale',
  notice_discarded: 'tmActions.status.stale',
  notice_expired: 'tmActions.status.stale',
  notice_gone: 'tmActions.status.stale',
  flight_departed: 'tmActions.status.stale',
  no_longer_applies: 'tmActions.status.stale',
  no_recipients: 'tmActions.status.stale',
}

/**
 * Clave i18n del `close_reason` público de una acción cerrada sin efecto (o del 409
 * `action_not_pending`). Reutiliza los textos del enlace para «faltan por confirmar». `null` si
 * no hay motivo o es uno que esta versión no conoce.
 */
export function closeReasonKey(
  type: string | null | undefined,
  reason: string | null | undefined
): string | null {
  if (!reason) return null
  const map: Record<string, string> =
    type === RESEND_UNCONFIRMED
      ? RESEND_CLOSE_REASON_KEYS
      : type === CIRIUM_FLIGHT_NOTICE
        ? CIRIUM_CLOSE_REASON_KEYS
        : GENERIC_CLOSE_REASON_KEYS
  return map[reason] ?? null
}

// ─── Estado ──────────────────────────────────────────────────────────────────

/** Etiqueta corta del `StatusBadge` (los colores salen de `tmActionBadge`). */
export function tmActionBadgeLabel(status: string, t: Translate): string {
  const key = `tmActions.badge.${status}`
  const s = t(key)
  return s === key ? t('tmActions.badge.dismissed') : s
}

const EXECUTED_VIA_KEYS: Record<string, string> = {
  whatsapp: 'tmActions.status.executedWhatsapp',
  email_link: 'tmActions.status.executedEmail',
  app: 'tmActions.status.executedApp',
  auto: 'tmActions.status.autoExecuted',
}

const CLOSED_KEYS: Record<string, string> = {
  superseded: 'tmActions.status.superseded',
  rejected_stale: 'tmActions.status.stale',
  expired: 'tmActions.status.expired',
  dismissed: 'tmActions.status.dismissed',
}

/**
 * Cómo se resolvió la acción: «Aprobado por WhatsApp a las 14:12H», «Enviado solo a la hora límite
 * (14:45H)», «Enviado al momento: no había margen…», el motivo del cierre o «Ya no vigente». Vacío
 * si sigue pendiente.
 */
export function tmActionStatusLine(
  action: Pick<
    TmAction,
    | 'type'
    | 'status'
    | 'delivery'
    | 'resolved_at'
    | 'resolved_via'
    | 'close_reason'
    | 'timezone'
    | 'tour_timezone'
  >,
  t: Translate
): string {
  if (action.status === 'pending') return ''
  const time = tmActionClock(action, action.resolved_at)
  const timed = (key: string) => (time ? t(key, { time }) : t('tmActions.status.executedPlain'))

  if (action.status === 'executed' || action.status === 'auto_executed') {
    // Sin margen para esperar: se ejecutó al momento y el mensaje al TM fue informativo.
    if (action.delivery === 'whatsapp_info') return t('tmActions.status.info')
    if (action.status === 'auto_executed') return timed('tmActions.status.autoExecuted')
    // `resolved_via` nunca es null con `executed` (la automática es `auto_executed`).
    return timed(EXECUTED_VIA_KEYS[action.resolved_via ?? 'app'] ?? EXECUTED_VIA_KEYS.app)
  }
  const reason = closeReasonKey(action.type, action.close_reason)
  if (reason) return t(reason)
  return t(CLOSED_KEYS[action.status] ?? 'tmActions.status.stale')
}

/** Vía de la resolución para el historial («Por WhatsApp», «En la app»…); vacío si no hay. */
export function tmActionViaLabel(via: string | null | undefined, t: Translate): string {
  if (!via) return ''
  const key = `tmActions.via.${via}`
  const s = t(key)
  return s === key ? '' : s
}

// ─── Resultado (solo cantidades, nunca importes) ─────────────────────────────

const RESULT_PARTS: [Exclude<keyof TmActionResult, 'reminders_reason'>, string][] = [
  ['notices_sent', 'tmActions.resultParts.noticesSent'],
  ['notices_failed', 'tmActions.resultParts.noticesFailed'],
  ['email_fallback', 'tmActions.resultParts.emailFallback'],
  ['notices_merged', 'tmActions.resultParts.noticesMerged'],
  ['reminders_sent', 'tmActions.resultParts.remindersSent'],
  ['reminders_rescheduled', 'tmActions.resultParts.remindersRescheduled'],
  ['reminders_skipped_at_cap', 'tmActions.resultParts.skippedAtCap'],
]

/**
 * «6 avisos enviados · 1 sin entregar · 2 por email»: las cantidades de `result` mayores que 0,
 * más el motivo si un reenvío no salió (sin cupo, avisos en pausa). Vacío si no hay nada.
 */
export function tmActionResultLine(
  action: Pick<TmAction, 'type' | 'result'>,
  t: Plural & Translate
): string {
  const result = action.result ?? {}
  const parts: string[] = []
  for (const [field, key] of RESULT_PARTS) {
    const n = result[field]
    if (typeof n !== 'number' || n <= 0) continue
    const k =
      field === 'reminders_sent' && action.type === RESEND_UNCONFIRMED
        ? 'tmActions.resultParts.resent'
        : field === 'notices_sent' && action.type === CIRIUM_FLIGHT_NOTICE
          ? 'tmActions.resultParts.ciriumSent'
          : key
    parts.push(t(k, { n }, n))
  }
  const reason = result.reminders_reason
  const reasonKey = typeof reason === 'string' ? REMINDERS_REASON_KEYS[reason] : undefined
  if (reasonKey) parts.push(t(reasonKey))
  return parts.join(' · ')
}

// ─── Avisos del lote (una sola unidad) ───────────────────────────────────────

const MESSAGE_CHANNELS = ['whatsapp', 'email', 'in_app'] as const

/**
 * «7 avisos de cambio · se enviarán en 4 WhatsApp y 1 email» (pendiente; ya resuelta, en pasado solo
 * con cifras reales en `result`, si no en tiempo neutro). El número principal es
 * `counts.notices` (avisos, ítems por persona: la misma unidad que el WhatsApp al TM y la respuesta);
 * `summary.notices.by_channel` cuenta mensajes (un WhatsApp por persona agrupada) y se dice como
 * tales. Vacío si no hay ninguna de las dos cosas.
 */
export function tmActionNoticesLine(
  action: Pick<TmActionDetail, 'status' | 'counts' | 'summary' | 'result'>,
  t: Plural & Translate
): string {
  const parts: string[] = []
  const n = action.counts?.notices
  if (typeof n === 'number' && n > 0) parts.push(t('tmActions.noticesCount', { n }, n))
  const byChannel = action.summary?.notices?.by_channel
  const items = byChannel
    ? MESSAGE_CHANNELS.filter((c) => (byChannel[c] ?? 0) > 0).map((c) =>
        t(`tmActions.messages.${c}`, { n: byChannel[c] }, byChannel[c] ?? 0)
      )
    : []
  if (items.length) {
    const list =
      items.length === 1
        ? items[0]
        : `${items.slice(0, -1).join(', ')}${t('tmActions.messages.and')}${items[items.length - 1]}`
    // El desglose es el previsto en la propuesta: en pasado solo si hay cifras reales de envío; si
    // no, tiempo neutro («en 4 WhatsApp y 1 email»).
    const executed = action.status === 'executed' || action.status === 'auto_executed'
    const sentReal = (action.result?.notices_sent ?? 0) + (action.result?.notices_merged ?? 0)
    const tense = action.status === 'pending' ? 'pending' : executed && sentReal > 0 ? 'sent' : 'other'
    parts.push(t(`tmActions.messages.${tense}`, { list }))
  }
  return parts.join(' · ')
}

// ─── Cuenta atrás ────────────────────────────────────────────────────────────

export interface TmCountdown {
  key: string
  time: string
}

/**
 * Línea de la hora límite de una acción pendiente:
 * - con ejecución automática: «Si no haces nada, se enviará solo a las {time}» o, en pausa, «En
 *   pausa mientras lo revisas · como tarde a las {hardTime}»;
 * - sin ella (faltan por confirmar): «Puedes hacerlo hasta las {time}».
 * `null` si no está pendiente o no hay hora.
 */
export function tmActionCountdown(
  action: Pick<
    TmAction,
    'status' | 'auto_execute' | 'paused' | 'deadline_at' | 'hard_deadline_at' | 'timezone' | 'tour_timezone'
  >
): TmCountdown | null {
  if (action.status !== 'pending') return null
  if (!action.auto_execute) {
    const time = tmActionClock(action, action.deadline_at || action.hard_deadline_at)
    return time ? { key: 'tmActions.until', time } : null
  }
  if (action.paused) {
    const time = tmActionClock(action, action.hard_deadline_at || action.deadline_at)
    return time ? { key: 'tmActions.paused', time } : null
  }
  const time = tmActionClock(action, action.deadline_at)
  return time ? { key: 'tmActions.autoAt', time } : null
}

// ─── Errores ─────────────────────────────────────────────────────────────────

/** 409 de `approve/`: la hoja recarga el detalle para enseñar el estado real. */
export function isTmActionConflict(e: unknown): boolean {
  return e instanceof ApiError && e.status === 409
}

/**
 * Mensaje de un error de las rutas de acciones con sesión (§5.8). Nunca el código crudo ni el
 * inglés de DRF: 429, `tm_only`, 403, 404, `action_stale`, `action_not_pending` (con su
 * `close_reason` si el backend lo manda) o el texto i18n de respaldo.
 */
export function tmActionErrorMessage(
  e: unknown,
  t: Translate,
  fallbackKey: string,
  type?: string | null
): string {
  if (e instanceof ApiError) {
    if (e.status === 429) return t('common.tooManyRequests')
    if (isTmOnly(e)) return t('errors.tm_only')
    if (e.status === 403) return t('notices.errors.notAdmin')
    if (e.status === 404) return t('tmActions.errors.notFound')
    const codes = tmActionErrorCodes(e)
    if (codes.includes(ACTION_STALE)) return t('tmActions.errors.stale')
    if (codes.includes(ACTION_NOT_PENDING)) {
      const reason = closeReasonKey(type, notPendingCloseReason(e))
      return t(reason ?? 'tmActions.errors.notPending')
    }
  }
  return t(fallbackKey)
}

const CIRIUM_HEADLINE_KINDS = ['delay', 'early', 'cancelled', 'diverted'] as const

/**
 * Titular de `cirium_flight_notice` en el idioma de la app desde `summary` («Vuelo IB3456 retrasado
 * 45 min» / «Flight IB3456 delayed 45 min»). El `headline` del backend solo va en español: se usa
 * como fallback si `summary` no trae un `kind` conocido. Acepta también `headline_parts` (lista y
 * enlace público, que no llevan `summary`).
 */
export function ciriumHeadline(
  summary:
    | Pick<CiriumFlightSummary, 'kind' | 'flight_number' | 'delay_minutes' | 'shift_minutes'>
    | null
    | undefined,
  fallback: string,
  t: Translate
): string {
  const kind = summary?.kind
  if (!summary || !CIRIUM_HEADLINE_KINDS.some((k) => k === kind)) return fallback
  const flight = String(summary.flight_number ?? '').trim() || t('tmActions.cirium.noFlightNumber')
  const minutes =
    kind === 'early'
      ? Math.abs(Math.trunc(Number(summary.shift_minutes) || 0))
      : Math.trunc(Number(summary.delay_minutes) || 0)
  return t(`tmActions.cirium.headline.${kind}`, { flight, n: minutes })
}

/**
 * Titular de una acción en el idioma de la app para la lista y el enlace público: compone
 * `headline_parts` (C4) y, si es `null` o de un tipo que no conoce, usa `headline` del backend.
 */
export function actionHeadline(
  item: Pick<TmAction, 'headline' | 'headline_parts'>,
  t: Translate
): string {
  return ciriumHeadline(item.headline_parts, item.headline ?? '', t)
}

/**
 * Canal del aviso de Cirium: el borrador es de un solo canal, así que `by_channel` trae una clave
 * (si llegaran varias, la de más personas). `null` si no hay ninguna con personas.
 */
export function ciriumChannel(
  byChannel: CiriumFlightSummary['by_channel'] | null | undefined
): (typeof MESSAGE_CHANNELS)[number] | null {
  let best: (typeof MESSAGE_CHANNELS)[number] | null = null
  for (const ch of MESSAGE_CHANNELS) {
    if ((byChannel?.[ch] ?? 0) > (best ? byChannel?.[best] ?? 0 : 0)) best = ch
  }
  return best
}
