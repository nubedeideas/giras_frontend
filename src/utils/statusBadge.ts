/**
 * Mapeo de estados del dominio a los 5 tonos de `StatusBadge` (Paleta B).
 * Las etiquetas siguen saliendo de STATUS_LABELS / notifStatusLabel / tours.status*.
 */
import type { ActivityStatus } from '@/composables/useActivities'
import type { TourStatus } from '@/types'

export type BadgeStatus = 'sent' | 'pending' | 'scheduled' | 'failed' | 'off'

const ACTIVITY: Record<ActivityStatus, BadgeStatus> = {
  draft: 'pending',
  scheduled: 'scheduled',
  confirmed: 'sent',
  in_progress: 'sent',
  delayed: 'pending',
  completed: 'off',
  cancelled: 'failed',
}

const NOTIFICATION: Record<string, BadgeStatus> = {
  sent: 'sent',
  scheduled: 'scheduled',
  sending: 'scheduled',
  draft: 'pending',
  pending: 'pending',
  failed: 'failed',
  cancelled: 'off',
}

const TOUR: Record<TourStatus, BadgeStatus> = {
  active: 'sent',
  draft: 'off',
  completed: 'scheduled',
  cancelled: 'failed',
}

export function activityBadge(status: ActivityStatus): BadgeStatus {
  return ACTIVITY[status] ?? 'off'
}

/** Acepta cualquier string: un estado desconocido (o futuro) cae en `off`. */
export function notificationBadge(status: string): BadgeStatus {
  return Object.prototype.hasOwnProperty.call(NOTIFICATION, status) ? NOTIFICATION[status] : 'off'
}

export function tourBadge(status: TourStatus): BadgeStatus {
  return TOUR[status] ?? 'off'
}

/**
 * Marca «Cambiado» de una actividad en el Day Sheet (spec 2026-12-19 §7.2): ámbar para cualquier
 * `kind` (hora, lugar, reactivada o uno nuevo). Las canceladas van en su propio bloque.
 */
export function activityChangeBadge(): BadgeStatus {
  return 'pending'
}

const ADMIN_TOUR: Record<string, BadgeStatus> = {
  active: 'sent',
  paused: 'pending',
  ended: 'scheduled',
  draft: 'off',
  cancelled: 'failed',
}

/**
 * `admin_state` de Giras activas del Panel Admin (activa, en pausa, terminada, borrador,
 * cancelada), con los mismos tonos que `tourBadge`. Uno desconocido cae en `off`.
 */
export function adminTourBadge(state: string): BadgeStatus {
  return Object.prototype.hasOwnProperty.call(ADMIN_TOUR, state) ? ADMIN_TOUR[state] : 'off'
}

/** Confianza de una fila del importador: verde ≥ 0,90, ámbar ≥ 0,70, rojo por debajo. */
export function importConfidenceBadge(confidence: number): BadgeStatus {
  if (confidence >= 0.9) return 'sent'
  if (confidence >= 0.7) return 'pending'
  return 'failed'
}

const IMPORT_JOB: Record<string, BadgeStatus> = {
  uploaded: 'scheduled',
  detecting: 'scheduled',
  extracting: 'scheduled',
  normalizing: 'scheduled',
  confirming: 'scheduled',
  ready: 'pending',
  done: 'sent',
  failed: 'failed',
  discarded: 'off',
}

/** Estado de un job de importación; uno desconocido cae en `off`. */
export function importJobBadge(status: string): BadgeStatus {
  return Object.prototype.hasOwnProperty.call(IMPORT_JOB, status) ? IMPORT_JOB[status] : 'off'
}

export interface ImportJobBadge {
  status: BadgeStatus
  /** Clave i18n de la etiqueta. */
  key: string
}

/**
 * Sincronización F3 (spec 2026-12-19, §6.3): un job `done` con `result.auto_applied.count` > 0 se
 * presenta como «Aplicado automáticamente» (tono de `done`). `null` en el resto: la etiqueta sigue
 * siendo la de siempre.
 */
export function importJobAutoAppliedBadge(job: {
  status: string
  result?: unknown
}): ImportJobBadge | null {
  if (job.status !== 'done') return null
  const auto = (job.result as { auto_applied?: unknown } | null | undefined)?.auto_applied
  const n = auto && typeof auto === 'object' ? (auto as { count?: unknown }).count : undefined
  if (typeof n !== 'number' || n <= 0) return null
  return { status: importJobBadge('done'), key: 'importer.autoApplied.status' }
}

const IMPORT_ROW: Record<string, BadgeStatus> = {
  new: 'scheduled',
  existing: 'sent',
  adds_info: 'sent',
  already_in_tour: 'sent',
  name_suggestion: 'pending',
  skipped: 'off',
}

/** Estado de una fila del importador (`rowStatus` de `utils/importReview.ts`). */
export function importRowBadge(status: string): BadgeStatus {
  return Object.prototype.hasOwnProperty.call(IMPORT_ROW, status) ? IMPORT_ROW[status] : 'off'
}

const IMPORT_ACTIVITY: Record<string, BadgeStatus> = {
  new: 'scheduled',
  duplicate: 'off',
  possible_duplicate: 'pending',
  duplicate_in_draft: 'off',
  replace: 'pending',
  skipped: 'off',
  duplicate_kept: 'pending',
  duplicate_in_draft_kept: 'pending',
  // F3: filas de calendario
  updated_in_source: 'scheduled',
  updated_conflict: 'pending',
  updated_kept: 'off',
  cancelled_in_source: 'pending',
  cancelled_kept: 'off',
  cancel: 'failed',
  // F4: duplicado de un import manual que se vinculará a la hoja
  duplicate_link: 'sent',
  // F4: fila reescrita en la hoja, pendiente de "Sustituir" o "Mantener la actual"
  updated_weak: 'pending',
}

/** Estado de una fila de actividad del importador (`activityStatus` de `utils/importReview.ts`). */
export function importActivityBadge(status: string): BadgeStatus {
  return Object.prototype.hasOwnProperty.call(IMPORT_ACTIVITY, status)
    ? IMPORT_ACTIVITY[status]
    : 'off'
}

/**
 * Propuestas de actividades (fase 1, §4.2): insignia "Propuesta" de una fila deducida por las reglas
 * de Giras. Se crea al confirmar salvo que se omita: `scheduled`.
 */
export function importProposalBadge(): BadgeStatus {
  return 'scheduled'
}

/**
 * F5a §4.3: estado de un enlace del portal del crew (`CrewLinkRow.state`). Listo → `sent`; sin
 * enlace todavía → `off`; revocado → `failed`; el resto (caducado, portal apagado, no disponible,
 * fuera del crew) → `off`.
 */
export function crewLinkBadge(state: string): BadgeStatus {
  if (state === 'active') return 'sent'
  if (state === 'revoked') return 'failed'
  return 'off'
}

/**
 * Acceso del crew (`GET /tours/crew-access/`, spec 2026-12-06-acceso-solo-tm): enlace listo →
 * `sent`; sin enlace (`no_link`, o cualquier otro) → `off`.
 */
export function crewAccessBadge(state: string): BadgeStatus {
  return state === 'active' ? 'sent' : 'off'
}

/**
 * Plan Custom anual (anexo de pagos 2026-12-02, §4.2): estado del pool del cliente. Activo →
 * `sent`; renovación pagada por adelantado → `scheduled`; pendiente de pago → `pending`; vencido →
 * `failed`; cancelado (o desconocido) → `off`.
 */
export function customPoolBadge(state: string): BadgeStatus {
  switch (state) {
    case 'active':
      return 'sent'
    case 'scheduled':
      return 'scheduled'
    case 'pending_payment':
      return 'pending'
    case 'expired':
      return 'failed'
    default:
      return 'off'
  }
}

export interface FlightBadge {
  status: BadgeStatus
  /** Clave i18n de la etiqueta (`enrichment.flight.status.*`) */
  key: string
  /** Parámetros de la etiqueta (`min` en el retraso) */
  params?: { min: number }
}

/**
 * Estado de un vuelo del bloque enriquecido (spec actividades-detalle-enriquecido §5.2).
 * Programado → `scheduled` (con retraso de salida > 0 → `pending` «Retraso +N min»); en vuelo y
 * aterrizado → `sent`; cancelado y desviado → `failed`; `unknown`/`null` → sin badge.
 */
export function flightBadge(
  status: string | null | undefined,
  delayMinutes?: number | null
): FlightBadge | null {
  switch (status) {
    case 'scheduled':
      if (typeof delayMinutes === 'number' && delayMinutes > 0) {
        return {
          status: 'pending',
          key: 'enrichment.flight.status.delayed',
          params: { min: Math.round(delayMinutes) },
        }
      }
      return { status: 'scheduled', key: 'enrichment.flight.status.scheduled' }
    case 'active':
      return { status: 'sent', key: 'enrichment.flight.status.active' }
    case 'landed':
      return { status: 'sent', key: 'enrichment.flight.status.landed' }
    case 'cancelled':
      return { status: 'failed', key: 'enrichment.flight.status.cancelled' }
    case 'diverted':
      return { status: 'failed', key: 'enrichment.flight.status.diverted' }
    default:
      return null
  }
}

/**
 * Spec 2026-12-06 §4.1: estado de un teléfono para WhatsApp (`phone_options[].status` y
 * `GooglePhone.status`). Móvil válido → `sent`; fijo (WhatsApp no llegará) → `pending`; no
 * válido (o desconocido) → `failed`.
 */
export function phoneStatusBadge(status: string): BadgeStatus {
  if (status === 'valid') return 'sent'
  if (status === 'not_mobile') return 'pending'
  return 'failed'
}

const CHANGE_NOTICE: Record<string, BadgeStatus> = {
  held: 'pending',
  pending: 'scheduled',
  sent: 'sent',
  partial: 'failed',
  day_sheet: 'scheduled',
  cancelled: 'off',
}

/**
 * Estado agregado de un aviso de cambio (spec 2026-12-19, §5.14): preparado (`held`) →
 * `pending`; en espera (`pending`) y en el Day Sheet → `scheduled`; enviado → `sent`; con fallos
 * (`partial`) → `failed`; cancelado, sin destinatarios (`none`) o desconocido → `off`.
 */
export function changeNoticeBadge(status: string): BadgeStatus {
  return Object.prototype.hasOwnProperty.call(CHANGE_NOTICE, status)
    ? CHANGE_NOTICE[status]
    : 'off'
}

const CHANGE_PERSON: Record<string, BadgeStatus> = {
  held: 'pending',
  waiting: 'pending',
  open: 'scheduled',
  sending: 'scheduled',
  day_sheet: 'scheduled',
  merged_reminder: 'scheduled',
  sent: 'sent',
  failed: 'failed',
}

/**
 * Estado de una persona en un aviso de cambio: preparado → `pending`; en espera, enviándose, en el
 * Day Sheet o en el recordatorio → `scheduled`; enviado → `sent`; fallido → `failed`; quitado,
 * cancelado, descartado o sustituido → `off`.
 */
export function changePersonBadge(status: string): BadgeStatus {
  return Object.prototype.hasOwnProperty.call(CHANGE_PERSON, status)
    ? CHANGE_PERSON[status]
    : 'off'
}

/**
 * Spec 2026-12-19 (conector, C1 §7.1): canal de WhatsApp del TM. Activo → `sent`; esperando la
 * pulsación de «Activar» → `pending`; sin canal o revocado → `off`.
 */
export function tmChannelBadge(status: string): BadgeStatus {
  if (status === 'active') return 'sent'
  if (status === 'pending') return 'pending'
  return 'off'
}

/**
 * Spec 2026-12-19 (conector, C2 §7.3): estado de una acción del TM. Esperando el OK → `pending`;
 * ejecutada (por el TM o sola) → `sent`; sustituida, caducada, no vigente o resuelta en la app →
 * `off`. Un estado desconocido (backend más nuevo) → `off`.
 */
export function tmActionBadge(status: string): BadgeStatus {
  if (status === 'pending') return 'pending'
  if (status === 'executed' || status === 'auto_executed') return 'sent'
  return 'off'
}

/**
 * Plan C4 (2026-12-20 §4.2): tipo de cambio de un vuelo de Cirium en la hoja de la acción.
 * Retraso o adelanto → `pending`; cancelado o desviado → `failed`; desconocido → `off`.
 */
export function ciriumKindBadge(kind: string | null | undefined): BadgeStatus {
  if (kind === 'delay' || kind === 'early') return 'pending'
  if (kind === 'cancelled' || kind === 'diverted') return 'failed'
  return 'off'
}

/**
 * PWA (spec 2026-12-21-pwa-spec §4.5): avisos push en este dispositivo. Activados → `sent`;
 * bloqueados por el navegador → `failed`; el resto (apagados, sin soporte) → `off`.
 */
export function pushBadge(status: string): BadgeStatus {
  if (status === 'on') return 'sent'
  if (status === 'denied') return 'failed'
  return 'off'
}

const WALLET_PASS: Record<string, BadgeStatus> = {
  installed: 'sent',
  sent: 'scheduled',
  none: 'off',
  inactive: 'off',
}

/** Estado resumido del pase de Wallet de una persona (`walletSummary`). Uno desconocido → `off`. */
export function walletPassBadge(state: string): BadgeStatus {
  return Object.prototype.hasOwnProperty.call(WALLET_PASS, state) ? WALLET_PASS[state] : 'off'
}
