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
  schedule: { runs: boolean; nights: number }
  costPerWhatsappUsd: number
  plan: ReminderPlanUsage | null
}

export interface DaySheetEstimate {
  perNight: { email: number; whatsapp: number }
  total: { whatsapp: number }
  costUsd: number
  fitsQuota: boolean
  /** Noches que cubre el cupo que queda; null sin plan, ilimitado o sin WhatsApp por noche. */
  nightsCovered: number | null
}

/**
 * Igual que `will_receive` del backend sin la condición de estar elegido: sin `blocked_reason` y
 * con algún canal efectivo **guardado** (`row.channels`).
 */
export function canReceive(row: DaySheetRecipientRow): boolean {
  return row.blocked_reason === null && row.channels.length > 0
}

/**
 * Canales con el interruptor de WhatsApp **local** (puede no estar guardado): `row.channels` se
 * calculó con el valor guardado, así que el WhatsApp se recalcula con `has_phone`, el interruptor
 * local y `whatsapp_ready`. El email no depende del interruptor.
 */
export function effectiveChannels(
  row: DaySheetRecipientRow,
  opts: { whatsappEnabled: boolean; whatsappReady: boolean }
): DaySheetRecipientChannel[] {
  const out: DaySheetRecipientChannel[] = []
  if (row.channels.includes('email')) out.push('email')
  if (row.contact.has_phone && opts.whatsappEnabled && opts.whatsappReady) out.push('whatsapp')
  return out
}

/** Lo recibiría con la configuración local: sin bloqueo y con algún canal efectivo. */
export function receives(
  row: DaySheetRecipientRow,
  opts: { whatsappEnabled: boolean; whatsappReady: boolean }
): boolean {
  return row.blocked_reason === null && effectiveChannels(row, opts).length > 0
}

/**
 * Aproximada: el motor deduplica por `contact_id` y, sin contacto, por email en minúsculas (D1).
 * Aquí solo se descuentan los admins con `Contact` (`admins.contact_uuids`); un TM sin ficha cuyo
 * email coincide con el de un elegido cuenta dos veces (una persona de más). No pasa en dev hoy.
 */
export function estimateDaySheet(input: DaySheetEstimateInput): DaySheetEstimate {
  // Un admin con `Contact` que además está elegido ya cuenta en `admins` (D1 deduplica).
  const adminContacts = new Set(input.admins.contact_uuids)
  const crew = input.people.filter((p) => !adminContacts.has(p.uuid))

  const email = crew.filter((p) => p.channels.includes('email')).length + input.admins.with_email
  const whatsappOn = input.whatsappEnabled && input.whatsappReady
  const whatsapp = whatsappOn
    ? crew.filter((p) => p.channels.includes('whatsapp')).length + input.admins.with_phone
    : 0

  const nights = input.schedule.runs ? Math.max(0, input.schedule.nights) : 0
  const totalWhatsapp = whatsapp * nights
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
    total: { whatsapp: totalWhatsapp },
    costUsd,
    fitsQuota,
    nightsCovered,
  }
}
