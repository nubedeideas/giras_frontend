import type { AdminBillingSummary } from '@/composables/useAdminBilling'

type DeepPartial<T> = { [K in keyof T]?: T[K] extends object ? DeepPartial<T[K]> : T[K] }

/**
 * `GET /api/admin/billing/summary/` (contrato §5 de la spec del panel admin v2). Diciembre de
 * 2026 con un pago real, uno reembolsado, uno de prueba y todos los proveedores configurados.
 */
export function billingSummary(
  over: {
    month?: string
    income?: Partial<AdminBillingSummary['income']>
    costs?: DeepPartial<AdminBillingSummary['costs']>
    previous?: Partial<AdminBillingSummary['previous']>
  } = {}
): AdminBillingSummary {
  const costs = over.costs ?? {}
  return {
    month: over.month ?? '2026-12',
    income_currency: 'EUR',
    costs_currency: 'USD',
    income: {
      gross: '358.00',
      refunded: '179.00',
      net: '179.00',
      payments: 1,
      refunded_payments: 1,
      test_payments_excluded: 0,
      by_kind: { tour_plan: '179.00', custom_pool: '0.00' },
      unconverted: [],
      ...over.income,
    },
    costs: {
      twilio: { amount_usd: '1.2500', messages: 40, pending_price_messages: 2, ...costs.twilio },
      gemini: {
        amount_usd: '0.0040',
        calls: 3,
        tracking_since: '2026-11-10T08:00:00Z',
        ...costs.gemini,
      },
      chartmetric: { amount_usd: '23.0000', calls: 9, configured: true, ...costs.chartmetric },
      infra: { amount_usd: '50.0000', configured: true, ...costs.infra },
      total_usd: costs.total_usd ?? '74.2540',
    },
    previous: { income_net: '100.00', costs_total_usd: '80.0000', ...over.previous },
  }
}
