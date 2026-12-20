import { DateTime } from 'luxon'
import { ApiError } from '@/utils/apiClient'
import { clockLabel } from '@/utils/clock'
import { apiErrorCodes, isTmOnly } from '@/utils/notificationErrors'
import type { Translate } from '@/utils/reminders'
import type {
  ChangeNotice,
  ChangeNoticeChannels,
  ChangeNoticeDetail,
} from '@/composables/useChangeNotices'

/**
 * Utilidades puras de los avisos de cambios (spec 2026-12-19-sync-y-avisos-momento-justo.md,
 * §5.14-§5.16): qué aviso enseña el banner, textos, horas en la zona de la actividad y errores.
 */

type Plural = (key: string, named: Record<string, unknown>, plural: number) => string

/** Tipos de cambio que «Avisar a alguien más» puede contar (§5.16). */
const NOTIFIABLE_KINDS: ReadonlySet<string> = new Set(['changed', 'cancelled', 'reactivated'])

function byCreatedDesc(a: ChangeNotice, b: ChangeNotice): number {
  return b.created_at.localeCompare(a.created_at)
}

/** El aviso del banner: el más reciente con estado distinto de `none`, o null. */
export function latestBannerNotice(list: ChangeNotice[]): ChangeNotice | null {
  return [...list].sort(byCreatedDesc).find((n) => n.status !== 'none') ?? null
}

/** Último cambio con «antes / ahora» que contar (`changed`, `cancelled`, `reactivated`). */
export function latestNotifiableChange(list: ChangeNotice[]): ChangeNotice | null {
  return [...list].sort(byCreatedDesc).find((n) => NOTIFIABLE_KINDS.has(n.kind)) ?? null
}

/** La actividad aún no ha empezado según el reloj de luxon (`Settings.now` en los tests). */
export function activityNotStarted(
  scheduledAt: string | null | undefined,
  now: DateTime = DateTime.now()
): boolean {
  if (!scheduledAt) return false
  const start = DateTime.fromISO(scheduledAt)
  return start.isValid && start.toMillis() > now.toMillis()
}

/** «16:00H» en la zona de la actividad (si la zona no es válida, en el offset del ISO). */
export function zonedClock(iso: string | null | undefined, zone: string | null | undefined): string {
  if (!iso) return ''
  const base = DateTime.fromISO(iso, { setZone: true })
  if (!base.isValid) return ''
  const zoned = zone ? base.setZone(zone) : base
  return clockLabel((zoned.isValid ? zoned : base).toISO())
}

/** «2 WhatsApp · 1 email»: solo los canales con algún aviso. */
export function channelCountsLabel(
  channels: ChangeNoticeChannels | null | undefined,
  t: Plural
): string {
  if (!channels) return ''
  return (['whatsapp', 'email', 'in_app'] as const)
    .filter((c) => (channels[c] ?? 0) > 0)
    .map((c) => t(`notices.changes.channels.${c}`, { n: channels[c] }, channels[c]))
    .join(' · ')
}

/** Personas afectadas por lo preparado (`held`): las del resumen si hay detalle. */
export function heldCounts(
  n: ChangeNotice,
  detail?: ChangeNoticeDetail | null
): { notices: number; people: number } {
  const summary = detail?.summary
  if (summary) {
    return { notices: summary.notices.count || summary.people.length, people: summary.people.length }
  }
  return { notices: n.counts.held, people: n.counts.held }
}

/** Etiqueta del historial: enviado por Giras, por el TM o, si aún no ha salido, el estado. */
export function historyLabel(n: ChangeNotice, t: Translate): string {
  if ((n.status === 'sent' || n.status === 'partial') && n.released_via === 'app') {
    return t('notices.changes.byYou')
  }
  if ((n.status === 'sent' || n.status === 'partial') && n.released_via === 'auto') {
    return t('notices.changes.auto')
  }
  return changeStatusLabel(n.status, t)
}

export function changeStatusLabel(status: string, t: Translate): string {
  const key = `notices.changes.status.${status}`
  const s = t(key)
  return s === key ? t('notices.changes.status.none') : s
}

/** Etiqueta del estado de una persona del aviso (`ChangeNoticePerson.status`). */
export function personStatusLabel(status: string, t: Translate): string {
  const key = `notices.changes.personStatus.${status}`
  const s = t(key)
  return s === key ? t('notices.changes.personStatus.dropped') : s
}

/** Canal de una persona: «WhatsApp», «Email», «En la app» o «Sin canal». */
export function channelLabel(channel: string | null | undefined, t: Translate): string {
  if (channel === 'whatsapp' || channel === 'email' || channel === 'in_app') {
    return t(`notices.changes.channel.${channel}`)
  }
  return t('notices.changes.channel.none')
}

// ─── Errores ──────────────────────────────────────────────────────────────────

/** `details.code` → clave i18n. Nunca se pinta el código crudo ni el inglés de DRF. */
const ERROR_KEYS: Record<string, string> = {
  nothing_held: 'notices.changes.errors.nothingPending',
  nothing_pending: 'notices.changes.errors.nothingPending',
  notice_already_sent: 'notices.changes.errors.alreadySent',
  notice_not_addable: 'notices.changes.errors.notAddable',
  contact_not_assignable: 'notices.changes.errors.notAssignable',
  contact_already_included: 'notices.changes.errors.alreadyIncluded',
  contact_unreachable: 'notices.changes.errors.unreachable',
  item_not_in_notice: 'notices.changes.errors.itemNotInNotice',
  no_change_recorded: 'activities.notifyExtra.errors.noChange',
  activity_started: 'activities.notifyExtra.errors.started',
  tour_notifications_blocked: 'notices.errors.tour_notifications_blocked',
  tour_required: 'notices.errors.tour_required',
  plan_limit_reached: 'notices.errors.plan_limit_reached',
}

/** Primer código conocido del error, o null. */
export function changeNoticeErrorCode(e: unknown): string | null {
  return apiErrorCodes(e).find((c) => c in ERROR_KEYS) ?? null
}

/**
 * Mensaje para un error de la API de avisos de cambios: 429, 403 (`tm_only` o sin permiso), 404,
 * los códigos de §5.12/§5.15/§5.16 o el texto i18n de respaldo (nunca `e.message`: un 400 sin
 * código puede traer el inglés de DRF).
 */
export function changeNoticeErrorMessage(e: unknown, t: Translate, fallbackKey: string): string {
  if (e instanceof ApiError) {
    if (e.status === 429) return t('common.tooManyRequests')
    if (isTmOnly(e)) return t('errors.tm_only')
    if (e.status === 403) return t('notices.errors.notAdmin')
    if (e.status === 404) return t('notices.errors.notFound')
    const code = changeNoticeErrorCode(e)
    if (code) return t(ERROR_KEYS[code])
  }
  return t(fallbackKey)
}

/** Tras un 409 hay que recargar el aviso para ver su estado real. */
export function isStaleChangeNotice(e: unknown): boolean {
  return e instanceof ApiError && e.status === 409
}

/** «Antes: … · Ahora: …», «Cancelada. Estaba prevista: …» o lo que haya (textos del backend). */
export function changeNoticeLine(
  n: Pick<ChangeNotice, 'kind' | 'before_line' | 'after_line'>,
  t: Translate
): string {
  const before = (n.before_line ?? '').trim()
  const after = (n.after_line ?? '').trim()
  if (n.kind === 'cancelled') {
    return before
      ? t('notices.summary.cancelledActivity', { when: before })
      : t('notices.summary.cancelledActivityNoLine')
  }
  if (before && after && before !== after) return t('notices.summary.changed', { before, after })
  return after || before
}

/** «sáb 12 dic · 18:04H» en la zona de la actividad. */
export function zonedDateClock(
  iso: string | null | undefined,
  zone: string | null | undefined,
  locale: string
): string {
  if (!iso) return ''
  const base = DateTime.fromISO(iso, { setZone: true })
  if (!base.isValid) return ''
  const zonedRaw = zone ? base.setZone(zone) : base
  const zoned = zonedRaw.isValid ? zonedRaw : base
  return `${zoned.setLocale(locale).toFormat('ccc d LLL')} · ${clockLabel(zoned.toISO())}`
}
