/**
 * Estimación del day sheet (spec 2026-11-30-day-sheet-destinatarios §4.3, D9): aritmética pura
 * sobre los datos de entrada que devuelve `GET /tours/{uuid}/day-sheet-recipients/`, para que la
 * tarjeta se recalcule al marcar casillas sin llamar a la API.
 */
import type { ReminderPlanUsage } from '@/composables/useReminderSettings'
import type {
  DaySheetRecipientChannel,
  DaySheetRecipientRow,
  DaySheetRecipientsAdmins,
  DaySheetRecipientsSchedule,
} from '@/composables/useDaySheetRecipients'

export interface DaySheetEstimatePerson {
  uuid: string
  /** Canales efectivos con el interruptor local (`effectiveChannels`). */
  channels: DaySheetRecipientChannel[]
}

export interface DaySheetEstimateInput {
  /** Elegidos que lo recibirán (ver `receives`), con la selección local sin guardar. */
  people: DaySheetEstimatePerson[]
  admins: Pick<DaySheetRecipientsAdmins, 'with_email' | 'with_phone' | 'contact_uuids'>
  whatsappEnabled: boolean
  whatsappReady: boolean
  schedule: Pick<DaySheetRecipientsSchedule, 'runs' | 'nights' | 'whatsapp_nights'>
  costPerWhatsappUsd: number
  plan: ReminderPlanUsage | null
}

export interface DaySheetEstimate {
  perNight: { email: number; whatsapp: number }
  /** Email × todas las noches; WhatsApp × solo las noches con actividades (`whatsapp_nights`). */
  total: { email: number; whatsapp: number }
  /** Noches que se envía (todas) y, de ellas, las que llevan WhatsApp; 0 si no corre. */
  nights: number
  whatsappNights: number
  costUsd: number
  fitsQuota: boolean
  /** Noches que cubre el cupo que queda; null sin plan, ilimitado o sin WhatsApp por noche. */
  nightsCovered: number | null
}

export interface ChannelOpts {
  /** Interruptor local (puede no estar guardado). */
  whatsappEnabled: boolean
  whatsappReady: boolean
  /** `channels.whatsapp_enabled` guardado: con él se calcularon `channels` y `will_receive`. */
  savedWhatsappEnabled: boolean
}

/**
 * Igual que `will_receive` del backend sin la condición de estar elegido: sin `blocked_reason` y
 * con algún canal efectivo **guardado** (`row.channels`).
 */
export function canReceive(row: DaySheetRecipientRow): boolean {
  return row.blocked_reason === null && row.channels.length > 0
}

/**
 * Canales con el interruptor de WhatsApp **local**. `row.channels` se calculó con el valor
 * guardado (y, en las filas elegidas, con la audiencia del motor: sin `email` si esa dirección ya
 * la recibe un TM sin ficha), así que el email se toma de ahí y el WhatsApp se recalcula con
 * `has_phone`, el interruptor local y `whatsapp_ready`.
 */
export function effectiveChannels(
  row: DaySheetRecipientRow,
  opts: Pick<ChannelOpts, 'whatsappEnabled' | 'whatsappReady'>
): DaySheetRecipientChannel[] {
  const out: DaySheetRecipientChannel[] = []
  if (row.channels.includes('email')) out.push('email')
  if (row.contact.has_phone && opts.whatsappEnabled && opts.whatsappReady) out.push('whatsapp')
  return out
}

/**
 * Lo recibiría como elegido (no como admin) con la configuración local. Una fila ya elegida en el
 * backend y con el interruptor sin tocar usa `will_receive` tal cual (audiencia del motor); si no,
 * sin bloqueo y con algún canal efectivo. Las filas `as_admin` ya cuentan en `admins`.
 */
export function receives(row: DaySheetRecipientRow, opts: ChannelOpts): boolean {
  if (row.as_admin) return false
  if (row.selected && opts.whatsappEnabled === opts.savedWhatsappEnabled) return row.will_receive
  return row.blocked_reason === null && effectiveChannels(row, opts).length > 0
}

/** Elegidos (selección local) que lo recibirán, con sus canales efectivos, para `estimateDaySheet`. */
export function selectedPeople(
  rows: DaySheetRecipientRow[],
  isSelected: (row: DaySheetRecipientRow) => boolean,
  opts: ChannelOpts
): DaySheetEstimatePerson[] {
  return rows
    .filter((r) => isSelected(r) && receives(r, opts))
    .map((r) => ({ uuid: r.contact.uuid, channels: effectiveChannels(r, opts) }))
}

/**
 * Regla del backend (`test_get_estimate_matches_engine_recipients`): emails = `admins.with_email`
 * + elegidos que lo reciben, no `as_admin`, con `email`; WhatsApp = `admins.with_phone` (si el
 * WhatsApp está activo y listo) + esos mismos con `whatsapp`.
 *
 * El email sale todas las noches (`nights`); el WhatsApp solo las que tienen alguna actividad no
 * cancelada (`whatsapp_nights`), así que el total, el coste y el cupo se calculan con estas.
 *
 * Aproximada solo en un caso: un contacto recién marcado, aún sin guardar, cuyo email ya recibe un
 * TM sin ficha cuenta un email de más hasta guardar (el backend calcula `channels` con la
 * audiencia del motor solo para los elegidos guardados).
 */
export function estimateDaySheet(input: DaySheetEstimateInput): DaySheetEstimate {
  // Un admin con ficha ya cuenta en `admins` (`as_admin`, que coincide con `contact_uuids`).
  const adminContacts = new Set(input.admins.contact_uuids)
  const crew = input.people.filter((p) => !adminContacts.has(p.uuid))

  const email = crew.filter((p) => p.channels.includes('email')).length + input.admins.with_email
  const whatsappOn = input.whatsappEnabled && input.whatsappReady
  const whatsapp = whatsappOn
    ? crew.filter((p) => p.channels.includes('whatsapp')).length + input.admins.with_phone
    : 0

  const runs = input.schedule.runs
  const nights = runs ? Math.max(0, input.schedule.nights) : 0
  // Sin el campo (backend anterior a ece569e), todas las noches llevan WhatsApp.
  const whatsappNights = runs
    ? Math.min(nights, Math.max(0, input.schedule.whatsapp_nights ?? nights))
    : 0
  const totalWhatsapp = whatsapp * whatsappNights
  const costUsd = Math.round(totalWhatsapp * input.costPerWhatsappUsd * 100) / 100

  const plan = input.plan
  let fitsQuota = true
  let nightsCovered: number | null = null
  if (plan && !plan.is_unlimited) {
    const remaining = Math.max(0, plan.remaining)
    fitsQuota = totalWhatsapp <= remaining
    nightsCovered = whatsapp > 0 ? Math.floor(remaining / whatsapp) : null
  }

  return {
    perNight: { email, whatsapp },
    total: { email: email * nights, whatsapp: totalWhatsapp },
    nights,
    whatsappNights,
    costUsd,
    fitsQuota,
    nightsCovered,
  }
}
