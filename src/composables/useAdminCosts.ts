import i18n from '@/i18n'
import { apiClient, buildQuery } from '@/utils/apiClient'

/**
 * Costes de IA (Gemini) y uso de Chartmetric del Panel Admin (spec 2026-12-04 panel admin v2,
 * §3.7 y contrato §5). Solo `IsSuperUser`. Meses en UTC; importes en USD (4-6 decimales, como
 * string), sin conversión (`*_eur` y `usd_eur_rate` vienen a `null`: no hay tipo de cambio).
 * Twilio sigue en `/api/admin/twilio-costs/*` (`useAdminTwilioCosts`).
 */

/** Claves de `AIUsageLog.feature` que conoce el frontend; el backend puede añadir otras. */
export const AI_FEATURES = [
  'import',
  'import_reextract',
  'day_sheet',
  'audience_suggestions',
  'role_groups',
  'eval',
  'other',
] as const
export type AiFeature = (typeof AI_FEATURES)[number]

export interface AdminAiCostsTotals {
  calls: number
  failed_calls: number
  input_tokens: number
  cached_tokens: number
  output_tokens: number
  thoughts_tokens: number
  cost_usd: string
  cost_eur: string | null
}

export interface AdminAiFeatureRow {
  /** `AiFeature` o una clave nueva del backend (se pinta como «Otras»). */
  feature: string
  calls: number
  total_tokens: number
  cost_usd: string
}

export interface AdminAiModelRow {
  model: string
  calls: number
  cost_usd: string
  /** USD por millón de tokens. */
  price_input_per_m: number
  price_output_per_m: number
}

export interface AdminAiTopTour {
  tour_uuid: string
  tour_name: string
  artist_name: string
  owner_email: string | null
  calls: number
  cost_usd: string
}

/** `GET /api/admin/costs/ai/?month=AAAA-MM`. */
export interface AdminAiCosts {
  month: string
  usd_eur_rate: string | null
  /** Primera fila `live` de `AIUsageLog`; `null` = aún sin registro (las de backfill sí cuentan). */
  tracking_since: string | null
  totals: AdminAiCostsTotals
  previous_month_cost_usd: string
  by_feature: AdminAiFeatureRow[]
  by_model: AdminAiModelRow[]
  top_tours: AdminAiTopTour[]
}

export interface AdminChartmetricEndpointRow {
  /** Etiqueta normalizada, p. ej. `GET /artist/{id}`. */
  endpoint: string
  calls: number
  errors: number
  rate_limited: number
}

/** `GET /api/admin/costs/chartmetric/?month=AAAA-MM`. */
export interface AdminChartmetricUsage {
  month: string
  /** `false` sin token de Chartmetric en el entorno. */
  configured: boolean
  tracking_since: string | null
  totals: { calls: number; errors: number; rate_limited: number }
  previous_month_calls: number
  by_endpoint: AdminChartmetricEndpointRow[]
  /** Días UTC (`AAAA-MM-DD`) con llamadas; los días sin llamadas pueden no venir. */
  daily: { date: string; calls: number }[]
  /** `null` = `CHARTMETRIC_MONTHLY_FEE_USD` sin configurar. */
  monthly_fee_usd: string | null
  monthly_fee_eur: string | null
  /** Cuota / llamadas; `null` sin cuota o sin llamadas. */
  cost_per_call_usd: string | null
}

function monthUrl(path: string, month?: string): string {
  const qs = buildQuery({ month })
  return `${path}${qs ? `?${qs}` : ''}`
}

/** URL de los costes de IA de un mes (`AAAA-MM`, UTC); sin mes, el backend usa el actual. */
export function aiCostsUrl(month?: string): string {
  return monthUrl('/admin/costs/ai/', month)
}

/** URL del uso de Chartmetric de un mes (`AAAA-MM`, UTC); sin mes, el actual. */
export function chartmetricUsageUrl(month?: string): string {
  return monthUrl('/admin/costs/chartmetric/', month)
}

export function useAdminCosts() {
  // 400 plano `invalid_month`: nunca el código crudo.
  const invalidMonth = () => ({ 400: i18n.global.t('admin.costs.invalidMonth') })

  function ai(month?: string): Promise<AdminAiCosts> {
    return apiClient.get<AdminAiCosts>(aiCostsUrl(month), {
      fallback: i18n.global.t('admin.costs.ai.error'),
      statusMessages: invalidMonth(),
    })
  }

  function chartmetric(month?: string): Promise<AdminChartmetricUsage> {
    return apiClient.get<AdminChartmetricUsage>(chartmetricUsageUrl(month), {
      fallback: i18n.global.t('admin.costs.chartmetric.error'),
      statusMessages: invalidMonth(),
    })
  }

  return { ai, chartmetric }
}
