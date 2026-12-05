import type {
  AdminSendRow,
  AdminUsageTourRow,
  AdminUsageUserRow,
} from '@/composables/useAdminUsage'

/** Fila de `GET /api/admin/usage/users/` (contrato §5 de la spec del panel admin v2). */
export function usageUserRow(over: Partial<AdminUsageUserRow> = {}): AdminUsageUserRow {
  return {
    user: { uuid: 'U1', email: 'ana@x.es', full_name: 'Ana López' },
    tours_total: 3,
    tours_active: 1,
    sent: { whatsapp: 120, email: 12, in_app: 5 },
    failed: { whatsapp: 2, email: 1, in_app: 0 },
    quota_used: 140,
    twilio_cost_usd: '1.2340',
    ai_cost_usd: null,
    ...over,
  }
}

/** Fila de `GET /api/admin/usage/users/{uuid}/tours/`. */
export function usageTourRow(over: Partial<AdminUsageTourRow> = {}): AdminUsageTourRow {
  return {
    tour_uuid: 'T1',
    tour_name: 'Shakira Tour',
    artist_name: 'Shakira',
    artist_image_url: null,
    admin_state: 'active',
    end_date: '2026-12-07',
    plan_code: 'premium',
    quota: { used: 120, limit: 1000, remaining: 880 },
    sent: { whatsapp: 100, email: 10, in_app: 5 },
    failed: { whatsapp: 0, email: 0, in_app: 0 },
    whatsapp_scheduled: 100,
    twilio_cost_usd: '0.0050',
    ai_cost_usd: '0.0030',
    ...over,
  }
}

/** Fila de `GET /api/admin/usage/sends/`. */
export function sendRow(over: Partial<AdminSendRow> = {}): AdminSendRow {
  return {
    uuid: 'N1',
    title: 'Prueba de sonido',
    notification_type: 'event_reminder',
    channel: 'whatsapp',
    origin: 'reminder',
    status: 'sent',
    scheduled_for: '2026-12-01T16:00:00Z',
    sent_at: '2026-12-01T16:00:05Z',
    tour: { uuid: 'T1', name: 'Shakira Tour', artist_name: 'Shakira' },
    owner_email: 'ana@x.es',
    recipients: { total: 4, sent: 3, failed: 1, pending: 0 },
    quota_units: 3,
    ...over,
  }
}

export const page = <T>(results: T[], next: string | null = null, count = results.length) => ({
  count,
  next,
  previous: null,
  results,
})
