import { apiClient, buildQuery } from '@/utils/apiClient'
import type { ReminderChannel } from '@/utils/reminders'
import type { Paginated } from '@/types'

// ─── Types ────────────────────────────────────────────────────────────────────
// Contrato de /api/notifications/change-notices/ (spec 2026-12-19-sync-y-avisos-momento-justo.md,
// §5.12, §5.15 y §5.16). Un «aviso de cambio» es un `ActivityChange` con sus ítems por persona;
// el lookup es el uuid del cambio. Nunca trae teléfonos, emails ni importes.

/** Estado agregado del aviso (§5.12). */
export type ChangeNoticeStatus =
  | 'held'
  | 'pending'
  | 'sent'
  | 'partial'
  | 'day_sheet'
  | 'none'
  | 'cancelled'

export type ChangeNoticeSource = 'app' | 'import' | 'sync' | 'cirium' | 'audience'
export type ChangeNoticeKind = 'changed' | 'cancelled' | 'reactivated' | 'audience'
export type ChangeNoticeMode = 'manual' | 'automatic' | 'whatsapp_approval'

export interface ChangeNoticeCounts {
  held: number
  /** Ítems `open` o `sending`. */
  pending: number
  sent: number
  day_sheet: number
  merged_reminder: number
  cancelled: number
  dropped: number
  failed: number
}

export interface ChangeNoticeChannels {
  whatsapp: number
  email: number
  in_app: number
}

export interface ChangeNoticeActivity {
  uuid: string
  title: string
  /** Zona IANA efectiva de la actividad: las horas del aviso se pintan en ella. */
  timezone: string
  scheduled_at: string
}

/** Elemento de GET /change-notices/?tour=<uuid>[&activity=<uuid>][&status=a,b] (`created_at` desc). */
export interface ChangeNotice {
  uuid: string
  created_at: string
  source: ChangeNoticeSource | string
  kind: ChangeNoticeKind | string
  mode: ChangeNoticeMode | string
  activity: ChangeNoticeActivity
  /** Texto ya redactado por el backend («12/12 a las 15:00 · Hotel Arts»). */
  before_line: string
  after_line: string
  status: ChangeNoticeStatus
  /** Primer `due_at` de los ítems `open`/`held`; en manual, solo informativo. */
  due_at: string | null
  counts: ChangeNoticeCounts
  channels: ChangeNoticeChannels
  /** Quién liberó lo enviado: `auto` (Giras) o `app` (el TM); null sin enviados. */
  released_via: 'auto' | 'app' | null
}

/** Estado de un ítem por persona (`ChangeNoticeItem.status`). */
export type ChangeNoticePersonStatus =
  | 'waiting'
  | 'open'
  | 'held'
  | 'sending'
  | 'sent'
  | 'failed'
  | 'merged_reminder'
  | 'excluded'
  | 'day_sheet'
  | 'cancelled'
  | 'dropped'
  | 'superseded'

export interface ChangeNoticePerson {
  item_uuid: string
  name: string
  /** Canal del envío (o el previsto si aún no ha salido); null si no hay canal. */
  channel: ReminderChannel | null
  status: ChangeNoticePersonStatus | string
  sent_at: string | null
  confirmation: 'confirmed' | 'pending' | null
  reason: 'known' | 'preview' | 'manual' | string
  kind: string
  /** Se puede quitar o volver a añadir (el aviso aún no ha salido). */
  editable: boolean
  added_by_name: string | null
  added_at: string | null
  excluded_by_name: string | null
  excluded_at: string | null
  /** No está en la tabla de §5.12, pero lo manda el backend (quién lo envió en manual). */
  released_by_name?: string | null
}

export interface ChangeBatchChange {
  activity_uuid: string
  title: string
  kind: string
  before_line: string
  after_line: string
}

export interface ChangeBatchReminder {
  activity_uuid: string
  step_minutes: number
  old_at: string
  new_at: string
}

/** `batch_summary` de los ítems `held` (§5.7.1). Solo con `status="held"`. */
export interface ChangeBatchSummary {
  version: string
  deadline: string
  changes: ChangeBatchChange[]
  reminders_rescheduled: ChangeBatchReminder[]
  notices: { count: number; by_channel: ChangeNoticeChannels }
  people: { name: string; channel: ReminderChannel | null; kind: string; manual_added: boolean }[]
  excluded: { name: string }[]
}

/** GET /change-notices/{uuid}/ y respuesta de send/, cancel/ y recipients/. */
export interface ChangeNoticeDetail extends ChangeNotice {
  /** Incluye a los quitados (`status="excluded"`). */
  people: ChangeNoticePerson[]
  summary: ChangeBatchSummary | null
  /** `email_fallback`: lo que espera por WhatsApp saldrá por email (sin cupo). */
  channel_note: 'email_fallback' | null
}

export interface ChangeNoticeListParams {
  activity?: string
  status?: ChangeNoticeStatus[]
  pageSize?: number
}

/** Body de POST /change-notices/{uuid}/recipients/ (máx. 50 en cada lista, al menos una). */
export interface ChangeNoticeRecipientsEdit {
  add?: string[]
  remove?: string[]
  add_back?: string[]
}

/** Respuesta 201 de POST /change-notices/notify/ («Avisar a alguien más»). */
export interface NotifyExtraResponse {
  change: ChangeNoticeDetail
  sent: { contact_uuid: string; channel: ReminderChannel | null }[]
  skipped: { contact_uuid: string; reason: 'already_notified' | string }[]
}

export interface ChangeNoticePage {
  results: ChangeNotice[]
  next: string | null
}

function toPage(data: Paginated<ChangeNotice> | ChangeNotice[] | undefined): ChangeNoticePage {
  if (Array.isArray(data)) return { results: data, next: null }
  return { results: data?.results ?? [], next: data?.next ?? null }
}

// ─── Composable ───────────────────────────────────────────────────────────────

const BASE = '/notifications/change-notices/'
export const CHANGE_NOTICES_PAGE_SIZE = 50
/** Máximo de contactos por petición de «Avisar a alguien más». */
export const NOTIFY_EXTRA_MAX = 20

export function useChangeNotices() {
  /** Una página (50 por defecto), `created_at` desc. */
  async function list(
    tourUuid: string,
    { activity, status, pageSize = CHANGE_NOTICES_PAGE_SIZE }: ChangeNoticeListParams = {}
  ): Promise<ChangeNotice[]> {
    const qs = buildQuery({
      tour: tourUuid,
      activity,
      status: status?.length ? status.join(',') : undefined,
      page_size: pageSize,
    })
    const page = await apiClient.get<Paginated<ChangeNotice> | ChangeNotice[]>(`${BASE}?${qs}`, {
      fallback: 'No se han podido cargar los avisos de cambios',
    })
    return Array.isArray(page) ? page : (page?.results ?? [])
  }

  /** Una página con su `next` (URL absoluta de DRF, para «Ver más»). */
  async function listPage(
    tourUuid: string,
    { activity, status, pageSize = CHANGE_NOTICES_PAGE_SIZE }: ChangeNoticeListParams = {}
  ): Promise<ChangeNoticePage> {
    const qs = buildQuery({
      tour: tourUuid,
      activity,
      status: status?.length ? status.join(',') : undefined,
      page_size: pageSize,
    })
    return toPage(
      await apiClient.get<Paginated<ChangeNotice> | ChangeNotice[]>(`${BASE}?${qs}`, {
        fallback: 'No se han podido cargar los avisos de cambios',
      })
    )
  }

  /** Página siguiente a partir del `next` devuelto por el backend. */
  async function listNext(next: string): Promise<ChangeNoticePage> {
    return toPage(
      await apiClient.get<Paginated<ChangeNotice> | ChangeNotice[]>(next, {
        fallback: 'No se han podido cargar los avisos de cambios',
      })
    )
  }

  /** Todas las páginas (para los `held`, que nunca pueden quedarse fuera). */
  function listAll(
    tourUuid: string,
    { activity, status }: Omit<ChangeNoticeListParams, 'pageSize'> = {}
  ): Promise<ChangeNotice[]> {
    const qs = buildQuery({
      tour: tourUuid,
      activity,
      status: status?.length ? status.join(',') : undefined,
      page_size: 100,
    })
    return apiClient.getAll<ChangeNotice>(`${BASE}?${qs}`, {
      fallback: 'No se han podido cargar los avisos de cambios',
    })
  }

  function get(uuid: string): Promise<ChangeNoticeDetail> {
    return apiClient.get<ChangeNoticeDetail>(`${BASE}${uuid}/`, {
      fallback: 'No se ha podido cargar el aviso',
    })
  }

  /** Libera los borradores `held` del cambio (modo manual). */
  function send(uuid: string): Promise<ChangeNoticeDetail> {
    return apiClient.post<ChangeNoticeDetail>(`${BASE}${uuid}/send/`, undefined, {
      fallback: 'No se ha podido enviar el aviso',
    })
  }

  /** «Cancelar envío» (automático) o «Descartar» (manual). No toca los recordatorios. */
  function cancel(uuid: string): Promise<ChangeNoticeDetail> {
    return apiClient.post<ChangeNoticeDetail>(`${BASE}${uuid}/cancel/`, undefined, {
      fallback: 'No se ha podido cancelar el aviso',
    })
  }

  function editRecipients(
    uuid: string,
    edit: ChangeNoticeRecipientsEdit
  ): Promise<ChangeNoticeDetail> {
    const body: ChangeNoticeRecipientsEdit = {}
    if (edit.add?.length) body.add = edit.add
    if (edit.remove?.length) body.remove = edit.remove
    if (edit.add_back?.length) body.add_back = edit.add_back
    return apiClient.post<ChangeNoticeDetail>(`${BASE}${uuid}/recipients/`, body, {
      fallback: 'No se han podido cambiar los destinatarios',
    })
  }

  function notifyExtra(activityUuid: string, contactUuids: string[]): Promise<NotifyExtraResponse> {
    return apiClient.post<NotifyExtraResponse>(
      `${BASE}notify/`,
      { activity: activityUuid, contacts: contactUuids },
      { fallback: 'No se ha podido enviar el aviso' }
    )
  }

  return { list, listPage, listNext, listAll, get, send, cancel, editRecipients, notifyExtra }
}
