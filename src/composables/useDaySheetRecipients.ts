import { ref } from 'vue'
import { ApiError, apiClient } from '@/utils/apiClient'
import type { ReminderPlanUsage } from '@/composables/useReminderSettings'

// ─── Types ────────────────────────────────────────────────────────────────────
// Shape de GET y PUT /api/tours/{uuid}/day-sheet-recipients/
// (apps/tours/services/day_sheet_recipients.py::recipients_payload, dict de lista blanca;
// spec 2026-11-30-day-sheet-destinatarios §5.2). Solo admin de la gira o staff (403 al resto,
// 404 si no la ve).

/** Por qué un elegido no recibirá el day sheet (D4/D8). */
export type DaySheetRecipientBlock =
  | 'portal_disabled'
  | 'portal_unavailable'
  | 'link_revoked'
  | 'not_crew'

export type DaySheetRecipientLinkState =
  | 'active'
  | 'none'
  | 'revoked'
  | 'expired'
  | 'disabled'
  | 'unavailable'
  | 'not_crew'

/** Canal por el que le llegaría de verdad. */
export type DaySheetRecipientChannel = 'email' | 'whatsapp'

export interface DaySheetRecipientRow {
  contact: {
    uuid: string
    display_name: string
    /** '' si no hay */
    role_label: string
    has_phone: boolean
    has_email: boolean
  }
  selected: boolean
  /** Tiene ContactTourRelation con la gira; `false` solo si sigue elegido sin relación (D2) */
  in_tour: boolean
  /** Está en el Equipo de la gira (`tour_team_group`) */
  in_team: boolean
  link_state: DaySheetRecipientLinkState
  blocked_reason: DaySheetRecipientBlock | null
  /**
   * Canales efectivos, también en las filas no elegidas: `email` si tiene email; `whatsapp` si
   * tiene teléfono y el WhatsApp del day sheet está activo **guardado** (`whatsapp_enabled`) y
   * listo (`whatsapp_ready`). En las elegidas salen de la audiencia del motor: sin `email` si esa
   * dirección ya la recibe un TM sin ficha. Backend 82b65bb y c6f6236.
   */
  channels: DaySheetRecipientChannel[]
  /** La ficha ya recibe el day sheet como admin de la gira (backend c6f6236) */
  as_admin: boolean
  /**
   * Audiencia del motor: elegido, sin bloqueo y con algún canal; `true` también si `as_admin`
   */
  will_receive: boolean
}

export interface DaySheetRecipientsAdmins {
  count: number
  with_email: number
  with_phone: number
  /** Contactos de los admins que tienen `Contact`: no se cuentan dos veces si se eligen */
  contact_uuids: string[]
}

export interface DaySheetRecipientsSchedule {
  /** status=active, enable_notifications y sin bloqueo de suscripción */
  runs: boolean
  /** YYYY-MM-DD (D5); null si nights=0 */
  from: string | null
  to: string | null
  /** Noches que quedan; el email sale todas */
  nights: number
  /**
   * De esas noches, las que tienen al menos una actividad no cancelada en su día local: los días
   * sin actividades el day sheet solo sale por email (backend ece569e)
   */
  whatsapp_nights: number
}

export interface DaySheetRecipients {
  /** Orden por nombre, máximo 500 */
  results: DaySheetRecipientRow[]
  selected_count: number
  admins: DaySheetRecipientsAdmins
  channels: {
    /** Tour.day_sheet_whatsapp_enabled */
    whatsapp_enabled: boolean
    /** Plantilla whatsapp_day_sheet activa y con SID */
    whatsapp_ready: boolean
  }
  portal: {
    enabled: boolean
    block_code: 'disabled' | 'expired' | 'tour_cancelled' | 'unavailable' | null
  }
  schedule: DaySheetRecipientsSchedule
  /**
   * WHATSAPP_ESTIMATED_COST_USD, solo para el Super Admin: el backend lo omite al TM. No se pinta:
   * el TM no ve importes (Oscar, 2026-11-30)
   */
  cost_per_whatsapp_usd?: number
  /** `_plan_summary(tour)`; null sin suscripción */
  plan: ReminderPlanUsage | null
}

/** Body del PUT: sustituye el conjunto entero (máx. 200). Sin `whatsapp_enabled`, no cambia. */
export interface DaySheetRecipientsUpdate {
  contact_uuids: string[]
  whatsapp_enabled?: boolean
}

export type DaySheetRecipientsErrorCode = 'contact_not_in_tour' | 'duplicate_contact' | 'generic'

const KNOWN_CODES: ReadonlySet<string> = new Set(['contact_not_in_tour', 'duplicate_contact'])

/**
 * Busca un código conocido en cualquier nivel del cuerpo del error. El backend puede mandarlo
 * plano (`{code}`), envuelto (`{success: false, error: {details: {code}}}`) o anidado bajo el
 * campo del serializer (`{contact_uuids: {code: [...]}}`), como cadena o lista.
 */
function findCode(data: unknown, depth = 0): DaySheetRecipientsErrorCode | null {
  if (depth > 5 || data === null || data === undefined) return null
  if (typeof data === 'string') {
    return KNOWN_CODES.has(data) ? (data as DaySheetRecipientsErrorCode) : null
  }
  if (Array.isArray(data)) {
    for (const v of data) {
      const found = findCode(v, depth + 1)
      if (found) return found
    }
    return null
  }
  if (typeof data === 'object') {
    for (const v of Object.values(data as Record<string, unknown>)) {
      const found = findCode(v, depth + 1)
      if (found) return found
    }
  }
  return null
}

/** Código traducible de un error del PUT; nunca se muestra el código crudo. */
export function recipientsErrorCode(e: unknown): DaySheetRecipientsErrorCode {
  if (e instanceof ApiError && e.status === 400) return findCode(e.data) ?? 'generic'
  return 'generic'
}

/**
 * UUID que el backend rechazó en un 400 `contact_not_in_tour` (`{code, detail, contact_uuids}`,
 * plano); `[]` en cualquier otro caso.
 */
export function recipientsErrorUuids(e: unknown): string[] {
  if (!(e instanceof ApiError) || e.status !== 400) return []
  const data = e.data
  if (!data || typeof data !== 'object' || Array.isArray(data)) return []
  const uuids = (data as { contact_uuids?: unknown }).contact_uuids
  return Array.isArray(uuids) ? uuids.filter((u): u is string => typeof u === 'string') : []
}

export function useDaySheetRecipients() {
  const loading = ref(false)
  const saving = ref(false)
  const error = ref('')

  const path = (tourUuid: string) =>
    `/tours/${encodeURIComponent(tourUuid)}/day-sheet-recipients/`

  /** GET /api/tours/{uuid}/day-sheet-recipients/ */
  async function get(tourUuid: string): Promise<DaySheetRecipients> {
    loading.value = true
    error.value = ''
    try {
      return await apiClient.get<DaySheetRecipients>(path(tourUuid), {
        fallback: 'Error al cargar los destinatarios del day sheet',
      })
    } catch (e) {
      error.value =
        e instanceof Error ? e.message : 'Error al cargar los destinatarios del day sheet'
      throw e
    } finally {
      loading.value = false
    }
  }

  /** PUT /api/tours/{uuid}/day-sheet-recipients/ con el conjunto completo. */
  async function save(
    tourUuid: string,
    body: DaySheetRecipientsUpdate
  ): Promise<DaySheetRecipients> {
    saving.value = true
    error.value = ''
    try {
      return await apiClient.put<DaySheetRecipients>(path(tourUuid), body, {
        fallback: 'Error al guardar los destinatarios del day sheet',
      })
    } catch (e) {
      error.value =
        e instanceof Error ? e.message : 'Error al guardar los destinatarios del day sheet'
      throw e
    } finally {
      saving.value = false
    }
  }

  return { loading, saving, error, get, save }
}
