import i18n from '@/i18n'
import { apiClient, buildQuery } from '@/utils/apiClient'

/**
 * Facturación del Panel Admin (spec 2026-12-04 panel admin v2, §3.5 y contrato §5). Solo
 * `IsSuperUser`. Ingresos en EUR y costes en USD, sin tipo de cambio: el backend no calcula
 * beneficio ni margen y el frontend pinta las dos cifras una junto a otra.
 */

/** Pago fuera del total por estar en otra moneda (no se convierte). */
export interface AdminBillingUnconverted {
  currency: string
  amount: string
}

/** Ingresos del mes (UTC) en EUR, importes con 2 decimales. Sin pagos `is_test`. */
export interface AdminBillingIncome {
  /** `completed` + `refunded`. */
  gross: string
  refunded: string
  /** `completed`. */
  net: string
  payments: number
  refunded_payments: number
  /** Pagos de prueba del mes, informativo: no entran en los totales. */
  test_payments_excluded: number
  by_kind: { tour_plan: string; custom_pool: string }
  unconverted: AdminBillingUnconverted[]
}

/** Costes del mes en USD (4 decimales), incluida la infraestructura. */
export interface AdminBillingCosts {
  twilio: { amount_usd: string; messages: number; pending_price_messages: number }
  /** `tracking_since = null`: aún no hay registro de uso de IA (antes de F5). */
  gemini: { amount_usd: string; calls: number; tracking_since: string | null }
  /** `configured = false`: `CHARTMETRIC_MONTHLY_FEE_USD` vale 0. */
  chartmetric: { amount_usd: string; calls: number; configured: boolean }
  /** `configured = false`: `ADMIN_INFRA_MONTHLY_USD` vale 0. */
  infra: { amount_usd: string; configured: boolean }
  /** Twilio + Gemini + Chartmetric + infra. */
  total_usd: string
}

/** `GET /api/admin/billing/summary/?month=AAAA-MM`. */
export interface AdminBillingSummary {
  month: string
  income_currency: 'EUR'
  costs_currency: 'USD'
  income: AdminBillingIncome
  costs: AdminBillingCosts
  /** Mes anterior, para «frente al mes anterior». */
  previous: { income_net: string; costs_total_usd: string }
}

/** URL del resumen de un mes (`AAAA-MM`, UTC); sin mes, el backend usa el actual. */
export function billingSummaryUrl(month?: string): string {
  const qs = buildQuery({ month })
  return `/admin/billing/summary/${qs ? `?${qs}` : ''}`
}

export function useAdminBilling() {
  function summary(month?: string): Promise<AdminBillingSummary> {
    return apiClient.get<AdminBillingSummary>(billingSummaryUrl(month), {
      fallback: i18n.global.t('admin.billing.error'),
      // 400 plano `invalid_month`: nunca el código crudo.
      statusMessages: { 400: i18n.global.t('admin.billing.invalidMonth') },
    })
  }

  return { summary }
}
