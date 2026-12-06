import type {
  AdminUserDetail,
  AdminUserListItem,
  AdminUserTour,
} from '@/composables/useAdminUsers'
import type { AdminPaymentListItem } from '@/composables/useAdminPayments'

/** Fila de `GET /api/admin/users/` (contrato §5 de la spec 2026-12-06 panel admin ajustes). */
export function adminUserItem(over: Partial<AdminUserListItem> = {}): AdminUserListItem {
  return {
    uuid: 'U1',
    email: 'ana@x.es',
    full_name: 'Ana López',
    is_superuser: false,
    date_joined: '2026-10-01T09:00:00Z',
    last_login: '2026-12-05T18:30:00Z',
    tours: { total: 3, active: 2 },
    plans: ['premium', 'free'],
    billing: {
      net_eur: '350.00',
      refunded_eur: '0.00',
      payments: 1,
      test_payments_excluded: 0,
      has_other_currency: false,
      last_payment_at: '2026-12-02T18:58:00Z',
    },
    custom_pool: null,
    costs: { twilio_usd: '1.2345', ai_usd: '0.0100', total_usd: '1.2445' },
    ...over,
  }
}

export function adminUserTour(over: Partial<AdminUserTour> = {}): AdminUserTour {
  return {
    uuid: 'T1',
    name: 'Shakira Tour',
    artist_name: 'Shakira',
    artist_image_url: null,
    admin_state: 'active',
    start_date: '2026-11-01',
    end_date: '2026-12-07',
    plan: { code: 'premium', name: 'Premium' },
    subscription_status: 'active',
    billing_status: 'paid',
    paid_net_eur: '350.00',
    costs_total_usd: '1.2445',
    ...over,
  }
}

export function adminUserDetail(over: Partial<AdminUserDetail> = {}): AdminUserDetail {
  const base = adminUserItem()
  return {
    ...base,
    billing: {
      ...base.billing,
      gross_eur: '400.00',
      refunded_eur: '50.00',
      refunded_payments: 1,
      by_kind: { tour_plan: '350.00', custom_pool: '0.00' },
      unconverted: [],
    },
    tours_detail: [adminUserTour()],
    custom_pools: [],
    ...over,
  }
}

export function adminPaymentItem(over: Partial<AdminPaymentListItem> = {}): AdminPaymentListItem {
  return {
    uuid: 'PAY1',
    kind: 'tour_plan',
    custom_pool_uuid: null,
    user_email: 'ana@x.es',
    tour_name: 'Shakira Tour',
    tour_uuid: 'T1',
    amount: '350.00',
    currency: 'EUR',
    status: 'completed',
    authorization_code: null,
    payment_date: '2026-12-02T18:58:00Z',
    created_at: '2026-12-02T18:50:00Z',
    provider: 'cobry',
    is_test: false,
    refund_requested_at: null,
    ...over,
  }
}
