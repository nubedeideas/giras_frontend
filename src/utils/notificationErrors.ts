/**
 * Códigos de error de las APIs de notificaciones (`details.code`).
 *
 * El backend los manda en dos formas:
 * - envuelta: `{success: false, error: {details: {code: [...]}}}` → `fieldErrors.code`;
 * - 403 heredado de `send` y `remind-unconfirmed`: `{error, detail, usage, details: {code: [...]}}`
 *   en plano → `fieldErrors.details.code`.
 */
import { ApiError } from '@/utils/apiClient'

export const PLAN_LIMIT_REACHED = 'plan_limit_reached'
/** 503 de `send` síncrono y `metadata.quota_error` de una notificación: el limitador no respondió. */
export const PLAN_LIMIT_UNAVAILABLE = 'plan_limit_unavailable'
export const SCHEDULED_AFTER_ACTIVITY = 'scheduled_after_activity'
/** 400 de editar o programar una notificación con una hora de envío ya pasada. */
export const SCHEDULED_IN_PAST = 'scheduled_in_past'
/** 403 al borrar, renombrar o mover de gira el Equipo de la gira (`system_key='tour_team'`). */
export const SYSTEM_GROUP_LOCKED = 'system_group_locked'
/** 409 de `resume-notifications/`: la pausa la puso el equipo de Giras (Panel Admin). */
export const PAUSED_BY_ADMIN = 'paused_by_admin'

function asStrings(v: unknown): string[] {
  if (typeof v === 'string') return [v]
  if (Array.isArray(v)) return v.filter((x): x is string => typeof x === 'string')
  return []
}

export function apiErrorCodes(e: unknown): string[] {
  if (!(e instanceof ApiError) || !e.fieldErrors) return []
  const fe = e.fieldErrors as Record<string, unknown>
  const nested = fe.details
  const nestedCode =
    nested && typeof nested === 'object' && !Array.isArray(nested)
      ? (nested as Record<string, unknown>).code
      : undefined
  return [...asStrings(fe.code), ...asStrings(nestedCode)]
}

export function hasApiErrorCode(e: unknown, code: string): boolean {
  return apiErrorCodes(e).includes(code)
}

/** Cupo de WhatsApp agotado (403 de envíos manuales, 409 de avisos). */
export function isPlanLimitError(e: unknown): boolean {
  return hasApiErrorCode(e, PLAN_LIMIT_REACHED)
}

/** No se ha podido comprobar el cupo (503 del limitador caído): se puede reintentar. */
export function isQuotaUnavailableError(e: unknown): boolean {
  return hasApiErrorCode(e, PLAN_LIMIT_UNAVAILABLE)
}

/**
 * Notificación retenida porque el limitador de cupo no respondió (`metadata.quota_error`):
 * `scheduled` mientras se reintenta, `failed` al agotar los reintentos (la recoge la tarea de
 * fallidas). En los demás estados la marca ya no aplica.
 */
export function isQuotaRetryPending(n: {
  status: string
  metadata?: Record<string, unknown> | null
}): boolean {
  return (
    (n.status === 'failed' || n.status === 'scheduled') &&
    n.metadata?.quota_error === PLAN_LIMIT_UNAVAILABLE
  )
}

/** El TM intenta reanudar una gira que pausó el equipo de Giras: no puede (409). */
export function isPausedByAdminError(e: unknown): boolean {
  return hasApiErrorCode(e, PAUSED_BY_ADMIN)
}

/** 409 de `send-whatsapp/<contact>`: ese número ya recibió la notificación (spec 2026-12-06). */
export const DUPLICATE_PHONE = 'duplicate_phone'

/**
 * Sin consumidor todavía a propósito: espera al envío directo a un contacto
 * (`send-whatsapp/<contact>`), que hoy no tiene botón en el front. Cuando lo tenga, su error se
 * pinta con `notif.errors.duplicate_phone` (ya en ES y EN). No borrar.
 *
 * El contrato lo da en plano (`{error, code: "duplicate_phone"}`, `code` como texto, que
 * `fieldErrors` no recoge); también se acepta envuelto en `details.code`.
 */
export function isDuplicatePhoneError(e: unknown): boolean {
  if (hasApiErrorCode(e, DUPLICATE_PHONE)) return true
  if (!(e instanceof ApiError)) return false
  const data = e.data as Record<string, unknown> | null
  return !!data && typeof data === 'object' && data.code === DUPLICATE_PHONE
}

/** 409 de `send-whatsapp/<contact>` (y acciones de envío): el masivo está en marcha. */
export const NOTIFICATION_SENDING = 'notification_sending'

/** 400 de crear o de añadir destinatarios con algo que no es de la gira (`details.code` lista). */
export const NOT_IN_TOUR_CODES = [
  'contact_not_in_tour',
  'activity_not_in_tour',
  'event_not_in_tour',
] as const

/** 400 de `send` sin ningún destinatario pendiente de envío. */
export const NO_PENDING_RECIPIENTS = 'no_pending_recipients'
/** 400 de borrar una notificación que hay que cancelar antes. */
export const CANCEL_BEFORE_DELETE = 'cancel_before_delete'

/**
 * Uuids de contactos rechazados por un 400 `contact_not_in_tour`: el backend los manda en
 * `details.contacts` (→ `fieldErrors.contacts`, o `fieldErrors.details.contacts` en plano).
 * Lista vacía si el error es otro.
 */
export function rejectedContactUuids(e: unknown): string[] {
  if (!(e instanceof ApiError) || !e.fieldErrors) return []
  if (!apiErrorCodes(e).includes('contact_not_in_tour')) return []
  const fe = e.fieldErrors as Record<string, unknown>
  const nested = fe.details
  const nestedContacts =
    nested && typeof nested === 'object' && !Array.isArray(nested)
      ? (nested as Record<string, unknown>).contacts
      : undefined
  return [...new Set([...asStrings(fe.contacts), ...asStrings(nestedContacts)])]
}

/**
 * 400 de `PATCH /notifications/{uuid}/` al cambiar de plantilla (spec 2026-12-07 T), más los dos
 * de edición que ya existían: notificación enviada/cancelada y campo no editable en `scheduled`.
 */
export const TEMPLATE_CHANGE_CODES = [
  'template_required',
  'template_invalid',
  'template_channel_mismatch',
  'template_not_approved',
  'template_not_editable',
  'notification_locked',
  'field_not_editable',
  'invalid_timezone',
] as const

/** Códigos en cualquiera de las formas: `details.code` (lista) o `code` plano como texto. */
function anyErrorCodes(e: ApiError): string[] {
  const codes = apiErrorCodes(e)
  const data = e.data as Record<string, unknown> | null
  if (data && typeof data === 'object' && typeof data.code === 'string') codes.push(data.code)
  return codes
}

/**
 * Clave i18n del error de una acción de gestión de notificaciones (crear, editar, enviar,
 * cancelar, borrar, destinatarios, recordatorio, marcar como leída), o `null` si no hay una
 * específica y el llamante debe pintar su texto genérico. Nunca devuelve el código crudo.
 *
 * - Cupo (`plan_limit_reached`, `plan_limit_unavailable`), `scheduled_after_activity` y
 *   `scheduled_in_past` primero:
 *   el cupo agotado también llega como 403.
 * - `notification_sending` (409), `*_not_in_tour`, `no_pending_recipients`,
 *   `cancel_before_delete` y los de editar/cambiar de plantilla (`TEMPLATE_CHANGE_CODES`) (400).
 * - Cualquier otro 403: solo el TM gestiona (regla de Oscar, 2026-12-06).
 * - 404: la notificación ya no existe o no la ve (p. ej. `mark_as_read` sin ninguna visible).
 */
export function notificationManageErrorKey(e: unknown): string | null {
  if (!(e instanceof ApiError)) return null
  const codes = anyErrorCodes(e)
  if (codes.includes(PLAN_LIMIT_REACHED)) return 'notif.planLimitReached'
  if (codes.includes(PLAN_LIMIT_UNAVAILABLE)) return 'notif.quotaUnavailable'
  if (codes.includes(SCHEDULED_AFTER_ACTIVITY)) return 'notif.scheduledAfterActivity'
  if (codes.includes(SCHEDULED_IN_PAST)) return `notif.errors.${SCHEDULED_IN_PAST}`
  if (codes.includes(NOTIFICATION_SENDING)) return `notif.errors.${NOTIFICATION_SENDING}`
  const notInTour = NOT_IN_TOUR_CODES.find((code) => codes.includes(code))
  if (notInTour) return `notif.errors.${notInTour}`
  if (codes.includes(NO_PENDING_RECIPIENTS)) return `notif.errors.${NO_PENDING_RECIPIENTS}`
  if (codes.includes(CANCEL_BEFORE_DELETE)) return `notif.errors.${CANCEL_BEFORE_DELETE}`
  const templateChange = TEMPLATE_CHANGE_CODES.find((code) => codes.includes(code))
  if (templateChange) return `notif.errors.${templateChange}`
  if (e.status === 403) return 'notif.errors.notTourManager'
  if (e.status === 404) return 'notif.errors.notFound'
  return null
}

// ─── Acceso solo para el TM (spec 2026-12-06-acceso-solo-tm) ────────────────────

/** 403 de cualquier endpoint de gira cuando eres miembro de la gira pero no su TM. */
export const TM_ONLY = 'tm_only'
/** 403 de `POST /tours/`: una cuenta solo de crew no crea giras. */
export const CREW_ONLY_ACCOUNT = 'crew_only_account'

/** Miembro de la gira sin ser su TM: la consulta con su enlace personal. */
export function isTmOnly(e: unknown): boolean {
  return hasApiErrorCode(e, TM_ONLY)
}

/** Cuenta solo de crew que intenta crear una gira. */
export function isCrewOnlyAccount(e: unknown): boolean {
  return hasApiErrorCode(e, CREW_ONLY_ACCOUNT)
}

/**
 * Clave i18n de un error de acceso (`errors.tm_only`, `errors.crew_only_account`) o `null` si
 * no es uno de ellos. El backend trae su propio texto en `details.permission`, pero se pinta el
 * i18n para que salga en el idioma elegido.
 */
export function accessErrorKey(e: unknown): string | null {
  if (isTmOnly(e)) return `errors.${TM_ONLY}`
  if (isCrewOnlyAccount(e)) return `errors.${CREW_ONLY_ACCOUNT}`
  return null
}
