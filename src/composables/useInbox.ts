import i18n from '@/i18n'
import { apiClient, buildQuery } from '@/utils/apiClient'
import type { Paginated } from '@/types'

// ─── Types ────────────────────────────────────────────────────────────────────
// Contrato de la spec 3.3 (§5.2): InboxItemSerializer de `apps/notifications/inbox_serializers.py`.

export type InboxKind =
  | 'message'
  | 'schedule_conflict'
  | 'flight_delay'
  | 'flight_cancelled'
  | 'flight_diverted'
  // Avisos bajo demanda (R2): salida adelantada; params `{ flight_number, minutes, route, notice_uuid }`.
  | 'flight_early'
  | 'plan_limit'
  | 'delivery_failed'
  // Bloque 3.5: solo superusuarios, sin gira; params `{ new_count, date }`.
  | 'billing_discrepancy'
  // F2: importación confirmada (in-app, solo admins); params
  // `{ job_uuid, created, replaced, reminders, first_send_at, paused }`. Enlaza a la revisión.
  // F3: `cancelled` opcional (actividades canceladas desde un borrador de calendario).
  | 'import_done'
  // F3: cambios de un calendario iCal por revisar (in-app, solo admins); params
  // `{ job_uuid, calendar, new, changed, cancelled, source: 'ical' }`. Enlaza a la revisión.
  | 'import_pending'
  // F3: un calendario iCal no se puede leer y se ha pausado; params
  // `{ subscription_uuid, calendar, error_code }`. Enlaza a Ajustes › Calendarios.
  | 'ical_sync_failed'
  // F4: una hoja de Google no se puede leer y se ha pausado; params
  // `{ subscription_uuid, sheet, error_code }`. Enlaza a Ajustes › Calendarios y hojas. Las hojas
  // usan además `import_pending` con `source: 'gsheet'` (`calendar` = nombre de la hoja).
  | 'sheet_sync_failed'
  // Plantillas v2 F3 (solo superusuarios, sin gira): un teléfono manda demasiados mensajes
  // entrantes; params `{ phone (enmascarado), count, window_minutes, contacts[], tours[] }`.
  | 'whatsapp_inbound_abuse'
  // Plantillas v2 F3 (solo superusuarios): Usage Trigger de Twilio; params `{ usage_trigger_sid,
  // category, trigger_by, trigger_value, current_value, currency, recurring, date_fired }`.
  | 'twilio_usage_alert'
  // Plantillas v2 F7 (solo TM, severidad warning): personas clave sin confirmar antes de que
  // empiece una actividad; params `{ activity_uuid, activity_title, start_at (ISO UTC), timezone
  // (IANA), missing, total, names (hasta 5, ", "), more, scope: 'attendees' | 'all' }`. Destino:
  // `target.type="activity"` (o `none` si la actividad está borrada).
  | 'unconfirmed_before_start'
  // Conector C3 (solo TM, severidad warning): la gira está en «Aprobación por WhatsApp» y su
  // aprobador ya no es TM; los avisos salen como en automático. Una vez al día; params
  // `{ tour_uuid }`. Enlaza a la configuración de la gira (Mi Gira › Datos en edición).
  | 'tm_approval_degraded'

export type InboxSeverity = 'info' | 'warning' | 'critical'

export type InboxTargetType =
  | 'activity'
  | 'conflict'
  | 'plan'
  | 'reports'
  // Bloque 3.5: `/admin?tab=costs`.
  | 'admin_costs'
  // Avisos bajo demanda (R2): `/tour?tab=notices&notice=<uuid>`.
  | 'notice'
  | 'none'

export interface InboxTarget {
  type: InboxTargetType
  tour_uuid: string | null
  /** Solo si la actividad existe y no está borrada. */
  activity_uuid: string | null
  /** Solo si el conflicto existe y no está borrado. */
  conflict_uuid: string | null
  /** Solo en `type: 'notice'`. */
  notice_uuid?: string | null
}

// GET /api/notifications/inbox/ (results), `item` de POST /inbox/{uuid}/read/
export interface InboxItem {
  uuid: string
  /** Se toleran kinds futuros: se pintan con `title`/`body`. */
  kind: InboxKind | string
  severity: InboxSeverity
  /** Copia en español; la UI usa i18n salvo en `message` y en kinds desconocidos. */
  title: string
  body: string
  /** `plan_limit` añade `automatic_degraded: boolean` al 100 % (recordatorios por tipo, D7). */
  params: Record<string, string | number | boolean | string[]>
  is_read: boolean
  /** ISO 8601 UTC. */
  read_at: string | null
  /** ISO 8601 UTC; orden del listado (desc). */
  occurred_at: string
  created_at: string
  tour: { uuid: string; name: string } | null
  target: InboxTarget
}

// GET /api/notifications/inbox/unread-count/
export interface InboxUnreadCount {
  unread: number
  /** Del ítem visible más reciente, leído o no. */
  latest_occurred_at: string | null
}

// POST /api/notifications/inbox/{uuid}/read/
export interface InboxReadResponse {
  item: InboxItem
  unread: number
}

// POST /api/notifications/inbox/read-all/
export interface InboxReadAllResponse {
  updated: number
  unread: number
}

export interface InboxListParams {
  unread?: boolean
  tour?: string
  kind?: InboxKind[]
  page?: number
  pageSize?: number
}

export interface InboxReadAllBody {
  before?: string
  tour?: string
  kind?: InboxKind[]
}

// ─── API ──────────────────────────────────────────────────────────────────────

export const INBOX_PAGE_SIZE = 20

const BASE = '/notifications/inbox/'

const tr = (key: string) => i18n.global.t(key)

function listInbox(params: InboxListParams = {}): Promise<Paginated<InboxItem>> {
  const query = buildQuery({
    unread: params.unread === undefined ? undefined : String(params.unread),
    tour: params.tour,
    kind: params.kind?.length ? params.kind.join(',') : undefined,
    page: params.page,
    page_size: params.pageSize ?? INBOX_PAGE_SIZE,
  })
  return apiClient.get<Paginated<InboxItem>>(`${BASE}?${query}`, {
    fallback: tr('inbox.errors.load'),
  })
}

/** Página siguiente: `next` absoluto de DRF, tal cual. */
function listInboxPage(nextUrl: string): Promise<Paginated<InboxItem>> {
  return apiClient.get<Paginated<InboxItem>>(nextUrl, { fallback: tr('inbox.errors.load') })
}

function getUnreadCount(tour?: string): Promise<InboxUnreadCount> {
  const query = buildQuery({ tour })
  return apiClient.get<InboxUnreadCount>(`${BASE}unread-count/${query ? `?${query}` : ''}`, {
    fallback: tr('inbox.errors.load'),
  })
}

function markInboxRead(uuid: string): Promise<InboxReadResponse> {
  return apiClient.post<InboxReadResponse>(`${BASE}${uuid}/read/`, undefined, {
    fallback: tr('inbox.errors.action'),
  })
}

function markAllInboxRead(body: InboxReadAllBody = {}): Promise<InboxReadAllResponse> {
  const payload: Record<string, unknown> = {}
  if (body.before) payload.before = body.before
  if (body.tour) payload.tour = body.tour
  if (body.kind?.length) payload.kind = body.kind
  return apiClient.post<InboxReadAllResponse>(`${BASE}read-all/`, payload, {
    fallback: tr('inbox.errors.action'),
  })
}

function dismissInboxItem(uuid: string): Promise<void> {
  return apiClient.delete<void>(`${BASE}${uuid}/`, { fallback: tr('inbox.errors.action') })
}

export const inboxApi = {
  listInbox,
  listInboxPage,
  getUnreadCount,
  markInboxRead,
  markAllInboxRead,
  dismissInboxItem,
}

export function useInbox() {
  return inboxApi
}
