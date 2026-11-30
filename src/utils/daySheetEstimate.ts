/**
 * Estimación del day sheet (spec 2026-11-30-day-sheet-destinatarios §4.3, D9): aritmética pura
 * sobre los datos de entrada que devuelve `GET /tours/{uuid}/day-sheet-recipients/`, para que la
 * tarjeta se recalcule al marcar casillas sin llamar a la API.
 */
import type { ReminderPlanUsage } from '@/composables/useReminderSettings'
import type {
  DaySheetRecipientRow,
  DaySheetRecipientsAdmins,
} from '@/composables/useDaySheetRecipients'

export interface DaySheetEstimatePerson {
  uuid: string
  has_phone: boolean
  has_email: boolean
}

export interface DaySheetEstimateInput {
  /** Elegidos que lo recibirán (ver `canReceive`), con la selección local sin guardar. */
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
 * Si el contacto recibiría el day sheet al elegirlo: el `will_receive` del backend sin la
 * condición de estar elegido (sin `blocked_reason` y con teléfono o email). Para los ya guardados
 * coincide con `will_receive`; para los recién marcados, el backend aún no lo ha calculado.
 */
export function canReceive(row: DaySheetRecipientRow): boolean {
  return row.blocked_reason === null && (row.contact.has_phone || row.contact.has_email)
}

export function estimateDaySheet(input: DaySheetEstimateInput): DaySheetEstimate {
  // Un admin con `Contact` que además está elegido ya cuenta en `admins` (D1 deduplica).
  const adminContacts = new Set(input.admins.contact_uuids)
  const crew = input.people.filter((p) => !adminContacts.has(p.uuid))

  const email = crew.filter((p) => p.has_email).length + input.admins.with_email
  const whatsappOn = input.whatsappEnabled && input.whatsappReady
  const whatsapp = whatsappOn ? crew.filter((p) => p.has_phone).length + input.admins.with_phone : 0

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
