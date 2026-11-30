import type {
  DaySheetRecipientRow,
  DaySheetRecipients,
} from '@/composables/useDaySheetRecipients'

/** Fila de `GET /tours/{uuid}/day-sheet-recipients/` (spec 2026-11-30 §5.2). */
export function recipientRow(
  uuid: string,
  over: Partial<DaySheetRecipientRow> = {},
  contact: Partial<DaySheetRecipientRow['contact']> = {}
): DaySheetRecipientRow {
  const c = {
    uuid,
    display_name: `Persona ${uuid}`,
    role_label: 'Producción',
    has_phone: true,
    has_email: true,
    ...contact,
  }
  // Como el backend con WhatsApp activo y listo; `over.channels` lo sustituye.
  const channels: DaySheetRecipientRow['channels'] = []
  if (c.has_email) channels.push('email')
  if (c.has_phone) channels.push('whatsapp')
  return {
    contact: c,
    channels,
    selected: false,
    as_admin: false,
    in_tour: true,
    in_team: false,
    link_state: 'none',
    blocked_reason: null,
    will_receive: false,
    ...over,
  }
}

export function recipientsPayload(over: Partial<DaySheetRecipients> = {}): DaySheetRecipients {
  const results = over.results ?? []
  return {
    results,
    selected_count: results.filter((r) => r.selected).length,
    admins: { count: 1, with_email: 1, with_phone: 0, contact_uuids: [] },
    channels: { whatsapp_enabled: true, whatsapp_ready: true },
    portal: { enabled: true, block_code: null },
    schedule: { runs: true, from: '2026-12-01', to: '2026-12-10', nights: 10, whatsapp_nights: 10 },
    cost_per_whatsapp_usd: 0.025,
    plan: { limit: 500, used: 0, remaining: 500, percentage: 0, is_unlimited: false },
    ...over,
  }
}
