import { ref } from 'vue'
import type { Paginated } from '@/types'
import { ApiError, apiClient, buildQuery } from '@/utils/apiClient'
import { tmChannelErrorCodes } from '@/composables/useTmChannel'
import type {
  ChangeBatchChange,
  ChangeBatchReminder,
  ChangeNoticeChannels,
} from '@/composables/useChangeNotices'
import type { ReminderChannel } from '@/utils/reminders'

// ─── Types ────────────────────────────────────────────────────────────────────
// Spec 2026-12-19-conector-acciones-tm-whatsapp §5.8 (fase C2). Sin importes ni costes: el cupo
// solo aparece como cantidad.

export type TmActionStatus =
  | 'pending'
  | 'executed'
  | 'auto_executed'
  | 'expired'
  | 'superseded'
  | 'rejected_stale'
  | 'dismissed'

export type TmActionDelivery = 'whatsapp_action' | 'whatsapp_info' | 'email' | 'none'

export type TmActionResolvedVia = 'whatsapp' | 'email_link' | 'app' | 'auto'

/** Cantidades del lote al proponer. Cada tipo trae las suyas: todas opcionales. */
export interface TmActionCounts {
  changes?: number
  notices?: number
  reminders_now?: number
  reminders_rescheduled?: number
  [key: string]: number | undefined
}

/** Resultado tras ejecutar (lo rellena la tarea `finish`). Vacío mientras no ha terminado. */
export interface TmActionResult {
  notices_sent?: number
  notices_failed?: number
  reminders_sent?: number
  reminders_rescheduled?: number
  reminders_skipped_at_cap?: number
  email_fallback?: number
  /** C3: avisos que salieron dentro del recordatorio de la misma persona (no aparte). */
  notices_merged?: number
  /** Código (no cantidad) si un reenvío no salió: sin cupo o avisos en pausa (`RESULT_KEYS`). */
  reminders_reason?: 'plan_limit_reached' | 'plan_limit_unavailable' | 'tour_notifications_blocked'
}

/** `TmAction` de GET /api/tm-actions/?tour=<uuid> (paginado, `created_at` desc). */
export interface TmAction {
  uuid: string
  created_at: string
  /** Clave del catálogo (`approve_change_batch`…). La vista no depende de ella. */
  type: string
  status: TmActionStatus
  delivery: TmActionDelivery
  auto_execute: boolean
  sent_at: string | null
  deadline_at: string | null
  hard_deadline_at: string | null
  paused: boolean
  resolved_at: string | null
  resolved_via: TmActionResolvedVia | null
  resolved_by_name: string | null
  /** Nombre del aprobador; `null` (o vacío) si el usuario no tiene nombre. */
  recipient_name: string | null
  /** Titular ya compuesto por el backend («3 cambios · 7 avisos»); solo en español. */
  headline: string
  /** Piezas del titular para componerlo en el idioma de la app (C4); `null` en otros tipos. */
  headline_parts?: TmHeadlineParts | null
  counts: TmActionCounts
  result: TmActionResult
  /** Zona de la gira. */
  tour_timezone: string
  /** Zona en la que se expresan las horas de esta acción; si falta, `tour_timezone`. */
  timezone?: string
  /** Motivo público del cierre sin efecto (`null` o ausente si no aplica). */
  close_reason?: TmLinkCloseReason | null
  /** Acción que sustituyó a esta (`status="superseded"`); `null` si no la hay. */
  superseded_by?: string | null
}

/** Evento de auditoría de GET /api/tm-actions/{uuid}/ (últimos 20, sin `detail`). */
export interface TmActionEventItem {
  kind: string
  at: string
  source: string
  actor_name: string | null
}

/** Recordatorio retenido que tocaba enviar ya (`summary.reminders_now`). */
export interface TmActionReminderNow {
  activity_uuid: string
  title: string
  step_minutes: number
}

/** Persona del lote de `approve_change_batch` (`summary.people[]`). */
export interface TmActionPerson {
  name: string
  channel: ReminderChannel | null
  kind: string
  manual_added: boolean
}

/** Tipo de cambio de vuelo que detecta Cirium (`summary.kind` de `cirium_flight_notice`). */
export type CiriumChangeKind = 'delay' | 'early' | 'cancelled' | 'diverted'

/**
 * `summary` de `cirium_flight_notice` (C4, plan 2026-12-20 §3.3): el cambio del vuelo y a cuántas
 * personas se avisará. Sin nombres ni teléfonos. Horas ISO en UTC; `timezone` es la zona de salida
 * del vuelo (la del aviso al equipo).
 */
/**
 * `headline_parts` de GET /api/tm-actions/ (lista y detalle, `TmActionSerializer`) y de
 * GET/POST /api/tm-links/{token}/… (`TmLinkViewSerializer`). Solo `cirium_flight_notice` (C4):
 * `kind` en `delay|early|cancelled|diverted` (puede llegar vacío), `shift_minutes` negativo si el
 * vuelo se adelanta.
 */
export interface TmHeadlineParts {
  kind: CiriumChangeKind | string
  flight_number: string
  delay_minutes: number
  shift_minutes: number
}

export interface CiriumFlightSummary {
  notice_uuid?: string
  activity_uuid?: string
  kind?: CiriumChangeKind | string
  flight_number?: string | null
  route?: string | null
  /** Ya compuesto en español por el backend; la hoja usa sus propias claves i18n. */
  flight_status_label?: string
  delay_minutes?: number | null
  shift_minutes?: number | null
  scheduled_departure?: string | null
  expected_departure?: string | null
  timezone?: string | null
  /** Personas alcanzables (cantidad). */
  people?: number
  by_channel?: Partial<Record<ReminderChannel, number>>
  /** Sin cupo de WhatsApp: el aviso saldrá por email. */
  email_fallback_expected?: boolean
}

/**
 * `summary`: `batch_summary` en vivo si está `pending`, o la instantánea si ya está resuelta. Su
 * forma depende del tipo de acción; la spec solo fija `reminders_now` (§5.8).
 *
 * `approve_change_batch` (C3) manda el `batch_summary` de la spec previa (§5.7.1, el mismo
 * `ChangeBatchSummary` de `/change-notices/{uuid}/`) más `reminders_now`. Todo opcional: un tipo
 * sin registrar llega como `{}` y la hoja solo pinta lo que haya.
 */
export interface TmActionSummary {
  reminders_now?: TmActionReminderNow[]
  changes?: ChangeBatchChange[]
  reminders_rescheduled?: ChangeBatchReminder[]
  notices?: { count: number; by_channel: ChangeNoticeChannels }
  /** Lista en `approve_change_batch`; cantidad en `cirium_flight_notice` (ver `ciriumSummary`). */
  people?: TmActionPerson[] | number
  excluded?: { name: string }[]
  [key: string]: unknown
}

/** `TmActionDetail` de GET /api/tm-actions/{uuid}/ y POST `approve/`. */
export interface TmActionDetail extends TmAction {
  /** Lo que se manda en `approve/`. */
  version: string
  /** Siempre un objeto (`{}` si el tipo no está registrado). */
  summary: TmActionSummary
  change_notice_uuids: string[]
  events: TmActionEventItem[]
  heartbeat_seconds: number
}

export type TmLinkPurpose = 'review' | 'approve'

/**
 * Motivo de cierre sin efecto que expone `TmLinkView` (C5). `plan_limit_reached` y
 * `tour_notifications_blocked` cierran un OK que no pudo reenviar (sin cupo / avisos en pausa).
 */
export type TmLinkCloseReason =
  | 'all_confirmed'
  | 'activity_gone'
  | 'deadline_passed'
  | 'plan_limit_reached'
  | 'tour_notifications_blocked'
  | 'stale'
  // C3: lote sin nada retenido, salida del modo aprobación y conector apagado (lo retenido se
  // liberó como en automático).
  | 'nothing_held'
  | 'mode_changed'
  | 'connector_disabled'
  // `no_recipient`: el destinatario de la pendiente dejó de ser TM y el lote se vuelve a proponer al
  // aprobador vigente (no se libera nada). `approver_lost`: quien aprobaba dejó de ser TM; según el
  // caso se re-propone a otro aprobador o salen los avisos (o, en modo manual efectivo, solo los
  // recordatorios).
  | 'no_recipient'
  | 'approver_lost'
  // C4 (`cirium_flight_notice`): el borrador se resolvió fuera del WhatsApp o ya no aplica.
  | 'notice_sent'
  | 'notice_discarded'
  | 'notice_expired'
  | 'notice_gone'
  | 'flight_departed'
  | 'no_longer_applies'
  | 'no_recipients'

/** `result` de `TmLinkView`: solo cantidades (nunca importes). */
export interface TmLinkResult {
  reminders_sent?: number
  /** Solo si no se reenvió por cupo o pausa (`plan_limit_unavailable` = sin cupo). */
  reminders_reason?: 'plan_limit_reached' | 'plan_limit_unavailable' | 'tour_notifications_blocked'
  reminders_skipped_at_cap?: number
  /** C4: personas avisadas del vuelo y, de ellas, por email por falta de cupo. */
  notices_sent?: number
  email_fallback?: number
}

export type TmLinkOutcome =
  | 'executed'
  | 'already_executed'
  | 'auto_executed'
  | 'stale'
  | 'superseded'

/**
 * `TmLinkView` de POST /api/tm-actions/links/{token}/open/ y `approve/` (públicos). Mínima: sin
 * nombres de personas, teléfonos ni detalle (eso exige sesión).
 */
export interface TmLinkView {
  purpose: TmLinkPurpose
  /**
   * Clave del catálogo (`approve_change_batch`, `resend_unconfirmed`…), igual que `TmAction.type`.
   * Opcional: la vista usa textos genéricos si falta o es un tipo que no conoce (C5).
   */
  type?: string
  action_uuid: string
  tour_uuid: string
  tour_name: string
  status: TmActionStatus
  deadline_at: string | null
  tour_timezone: string
  /**
   * Zona IANA en la que se expresan las horas de esta acción (en `resend_unconfirmed`, la de la
   * actividad; si no, la de la gira). Si falta, `tour_timezone`.
   */
  timezone?: string
  /** Titular compuesto por el backend, solo en español: respaldo de `headline_parts`. */
  headline: string
  /** Piezas del titular (C4, `cirium_flight_notice`); `null` (o ausente) en otros tipos. */
  headline_parts?: TmHeadlineParts | null
  /**
   * Ruta interna de «Revisar en Giras» (`/events?activity=…` en `resend_unconfirmed`,
   * `/tour?tab=notices&approval=…` en los demás); `null` si el tipo es desconocido.
   */
  review_path?: string | null
  /** Por qué se cerró sin efecto; `null` (o ausente) si no aplica o el backend no lo manda. */
  close_reason?: TmLinkCloseReason | null
  /** Cantidades tras ejecutar; vacío o ausente mientras no ha terminado. */
  result?: TmLinkResult
  /** Solo en la respuesta de `approve/`; `null` (o ausente) en `open/`. */
  outcome?: TmLinkOutcome | null
  resolved_at: string | null
}

export type TmPresenceState = 'open' | 'heartbeat' | 'closed'

/** Respuesta de POST /api/tm-actions/{uuid}/presence/. */
export interface TmPresence {
  status: TmActionStatus
  deadline_at: string | null
  hard_deadline_at: string | null
  paused: boolean
  heartbeat_seconds: number
}

export interface TmActionListFilters {
  status?: TmActionStatus[]
  type?: string
  page?: number
}

// ─── Errores (§5.8) ───────────────────────────────────────────────────────────

export const LINK_INVALID = 'link_invalid'
export const LINK_EXPIRED = 'link_expired'
export const LINK_USED = 'link_used'
export const LINK_PURPOSE = 'link_purpose'
export const ACTION_NOT_PENDING = 'action_not_pending'
export const ACTION_STALE = 'action_stale'
export const TOUR_REQUIRED = 'tour_required'

/** Tipo de la acción 1 (C3): aprobar los cambios y avisos retenidos de un lote. */
export const APPROVE_CHANGE_BATCH = 'approve_change_batch'

/** Tipo de C4: avisar al equipo de un cambio de vuelo detectado por Cirium. */
export const CIRIUM_FLIGHT_NOTICE = 'cirium_flight_notice'

/** `summary` tipado de una acción de Cirium; `null` si es de otro tipo. */
export function ciriumSummary(
  action: Pick<TmActionDetail, 'type' | 'summary'> | null | undefined
): CiriumFlightSummary | null {
  if (!action || action.type !== CIRIUM_FLIGHT_NOTICE) return null
  const s = action.summary ?? {}
  return { ...s, people: typeof s.people === 'number' ? s.people : undefined } as CiriumFlightSummary
}

/**
 * Códigos de un error de las rutas de acciones. El backend (`apps/tm_actions/exceptions.py`) los
 * manda en el envoltorio habitual: `error.details.code` como lista (y `details.message`, que no se
 * pinta). `action_not_pending` añade `details.status` (lista con el estado actual).
 */
export const tmActionErrorCodes = tmChannelErrorCodes

/** Estado actual de un 409 `action_not_pending` (`details.status`, lista), o `null`. */
export function notPendingStatus(e: unknown): TmActionStatus | null {
  if (!(e instanceof ApiError)) return null
  const raw = e.fieldErrors?.status
  const value = Array.isArray(raw) ? raw[0] : raw
  return typeof value === 'string' ? (value as TmActionStatus) : null
}

/**
 * Motivo público del cierre de un 409 `action_not_pending` (`details.close_reason`, lista; `[]` sin
 * motivo), para que la hoja diga «sin cupo» en vez de «ya no está pendiente». `null` si no hay.
 */
export function notPendingCloseReason(e: unknown): TmLinkCloseReason | null {
  if (!(e instanceof ApiError)) return null
  const raw = e.fieldErrors?.close_reason
  const value = Array.isArray(raw) ? raw[0] : raw
  return typeof value === 'string' && value ? (value as TmLinkCloseReason) : null
}

// ─── Composable ───────────────────────────────────────────────────────────────

const enc = encodeURIComponent

/** Acciones del TM (fase C2): enlaces públicos y rutas con sesión. */
export function useTmActions() {
  const loading = ref(false)
  const error = ref<string | null>(null)

  async function tracked<T>(fn: () => Promise<T>): Promise<T> {
    loading.value = true
    error.value = null
    try {
      return await fn()
    } catch (e) {
      error.value = e instanceof Error ? e.message : null
      throw e
    } finally {
      loading.value = false
    }
  }

  /**
   * POST /api/tm-actions/links/{token}/open/ (público) → 200 `TmLinkView`. Abre la pausa si la
   * acción está pendiente con ejecución automática. 404 `link_invalid`, 410 `link_expired`.
   */
  function openLink(token: string): Promise<TmLinkView> {
    return tracked(() =>
      apiClient.post<TmLinkView>(`/tm-actions/links/${enc(token)}/open/`, undefined, {
        auth: false,
      })
    )
  }

  /**
   * POST /api/tm-actions/links/{token}/approve/ (público, un solo uso) → 200 `TmLinkView` con
   * `outcome`. 404 `link_invalid`, 410 `link_expired`, 409 `link_used`, 400 `link_purpose`.
   */
  function approveLink(token: string): Promise<TmLinkView> {
    return tracked(() =>
      apiClient.post<TmLinkView>(`/tm-actions/links/${enc(token)}/approve/`, undefined, {
        auth: false,
      })
    )
  }

  /** GET /api/tm-actions/?tour=<uuid>[&status=a,b][&type=k][&page=n] → página DRF. */
  function listActions(
    tourUuid: string,
    filters: TmActionListFilters = {}
  ): Promise<Paginated<TmAction>> {
    const query = buildQuery({
      tour: tourUuid,
      status: filters.status?.length ? filters.status.join(',') : undefined,
      type: filters.type,
      page: filters.page,
    })
    return tracked(() => apiClient.get<Paginated<TmAction>>(`/tm-actions/?${query}`))
  }

  /** GET /api/tm-actions/{uuid}/ → `TmActionDetail`. */
  function getAction(uuid: string): Promise<TmActionDetail> {
    return tracked(() => apiClient.get<TmActionDetail>(`/tm-actions/${enc(uuid)}/`))
  }

  /**
   * POST /api/tm-actions/{uuid}/approve/ `{version}` → `TmActionDetail` (`executed`, vía `app`).
   * 409 `action_not_pending` / `action_stale`.
   */
  function approveAction(uuid: string, version: string): Promise<TmActionDetail> {
    return tracked(() =>
      apiClient.post<TmActionDetail>(`/tm-actions/${enc(uuid)}/approve/`, { version })
    )
  }

  /**
   * POST /api/tm-actions/{uuid}/presence/ `{state}` → `TmPresence`. Sin `loading` ni `error`: es un
   * latido en segundo plano. `keepalive` para el `closed` de `pagehide` y del desmontaje.
   */
  function presence(
    uuid: string,
    state: TmPresenceState,
    { keepalive = false }: { keepalive?: boolean } = {}
  ): Promise<TmPresence> {
    return apiClient.post<TmPresence>(
      `/tm-actions/${enc(uuid)}/presence/`,
      { state },
      keepalive ? { keepalive: true } : undefined
    )
  }

  return {
    loading,
    error,
    openLink,
    approveLink,
    listActions,
    getAction,
    approveAction,
    presence,
  }
}
