import type {
  AdminTourBilling,
  AdminTourCosts,
  AdminTourDetail,
  AdminTourListItem,
  AdminTourStats,
} from '@/composables/useAdminTours'
import type { Subscription } from '@/composables/useAdminSubscriptions'

/** Fila de `GET /api/admin/tours/` (contrato §5 de la spec del panel admin v2). */
export function adminTourItem(over: Partial<AdminTourListItem> = {}): AdminTourListItem {
  return {
    uuid: 'T1',
    name: 'Shakira Tour',
    artist_name: 'Shakira',
    artist_image_url: 'https://img.test/shakira.jpg',
    owner: { uuid: 'U1', email: 'ana@x.es', full_name: 'Ana López' },
    start_date: '2026-11-01',
    end_date: '2026-12-07',
    timezone: 'Europe/Madrid',
    status: 'active',
    admin_state: 'active',
    notifications: { enabled: true, paused_at: null, paused_by_admin: false, pause_reason: null },
    plan: { code: 'premium', name: 'Premium' },
    subscription: { uuid: 'S1', status: 'active' },
    quota: { used: 120, limit: 1000, remaining: 880, blocked: false },
    whatsapp_scheduled: 100,
    exceeds_quota: false,
    ...over,
  }
}

export function adminSubscription(over: Partial<Subscription> = {}): Subscription {
  return {
    uuid: 'S1',
    tour: 'T1',
    tour_name: 'Shakira Tour',
    user: 'U1',
    user_email: 'ana@x.es',
    user_full_name: 'Ana López',
    plan: {
      uuid: 'P1',
      code: 'premium',
      name: 'Premium',
      notification_limit: 1000,
      max_shows: 0,
      price: '300.00',
      currency: 'EUR',
      billing_period: 'tour',
    },
    status: 'active',
    notifications_used: 120,
    remaining_notifications: 880,
    usage_percentage: 12,
    shows_used: 4,
    shows_limit: 0,
    is_active: true,
    payments_count: 1,
    total_paid: '300.00',
    custom_pool: null,
    ...over,
  }
}

/** `billing` del detalle de gira (spec 2026-12-06 panel admin ajustes §3.4). */
export function adminTourBilling(over: Partial<AdminTourBilling> = {}): AdminTourBilling {
  return {
    currency: 'EUR',
    status: 'paid',
    paid_net_eur: '300.00',
    refunded_eur: '0.00',
    payments: 1,
    test_payments_excluded: 0,
    unconverted: [],
    last_payment_at: '2026-10-01T09:05:00Z',
    plan: { code: 'premium', name: 'Premium', price: '300.00', currency: 'EUR' },
    custom_pool: null,
    ...over,
  }
}

/** `costs` del detalle de gira (spec 2026-12-06 panel admin ajustes §3.4). */
export function adminTourCosts(over: Partial<AdminTourCosts> = {}): AdminTourCosts {
  return {
    currency: 'USD',
    total_usd: '8.5041',
    twilio_usd: '8.5000',
    ai_usd: '0.0041',
    pending_price_messages: 0,
    ai_tracking_since: '2026-12-01T00:00:00Z',
    excludes: ['chartmetric', 'infra'],
    ...over,
  }
}

/** `GET /api/admin/tours/{uuid}/`. */
export function adminTourDetail(over: Partial<AdminTourDetail> = {}): AdminTourDetail {
  return {
    // `subscription` de la lista ({uuid, status}) se sustituye por la completa del detalle.
    ...adminTourItem(),
    created_at: '2026-10-01T09:00:00Z',
    members_count: 6,
    shows_count: 12,
    activities: { future: 30, total: 48 },
    subscription: adminSubscription(),
    estimate: {
      scheduled: 100,
      reminders: {
        activities: 20,
        whatsapp: 40,
        email: 10,
        in_app: 0,
        first_send_at: '2026-12-05T08:00:00Z',
        approximate: true,
      },
      day_sheet: { runs: true, whatsapp_nights: 3, per_night: 4, total: 12, approximate: true },
      whatsapp_total: 152,
      cost_usd: '3.800000',
    },
    twilio: { messages_total: 340, amount_total_usd: '8.5000' },
    ai: null,
    billing: adminTourBilling(),
    costs: adminTourCosts(),
    ...over,
  }
}

export function adminTourStats(over: Partial<AdminTourStats> = {}): AdminTourStats {
  return {
    active: 1,
    paused: 1,
    ended: 4,
    draft: 2,
    cancelled: 0,
    total: 8,
    whatsapp_scheduled: 100,
    exceeding_quota: 0,
    ...over,
  }
}
