import i18n from '@/i18n'
import { apiClient, buildQuery } from '@/utils/apiClient'
import type { AdminPeriod, CostsPeriodQuery } from '@/utils/adminPeriod'

/**
 * Costes de IA (Gemini) y uso de Chartmetric del Panel Admin (spec 2026-12-04 panel admin v2,
 * §3.7 y contrato §5; periodo de la spec 2026-12-06 panel admin ajustes, §3.3). Solo `IsSuperUser`.
 * Periodo: `?month=AAAA-MM` o `?from=AAAA-MM-DD&to=AAAA-MM-DD` (días UTC incluidos); sin nada, el
 * mes en curso del servidor. Importes en USD (4-6 decimales, como string), sin conversión (`*_eur`
 * y `usd_eur_rate` vienen a `null`: no hay tipo de cambio).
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

/** `GET /api/admin/costs/ai/?month=AAAA-MM` o `?from&to`. */
export interface AdminAiCosts {
  /** `AAAA-MM` en modo mes; `null` en rango. */
  month: string | null
  period: AdminPeriod
  usd_eur_rate: string | null
  /** Primera fila `live` de `AIUsageLog`; `null` = aún sin registro (las de backfill sí cuentan). */
  tracking_since: string | null
  totals: AdminAiCostsTotals
  /** Coste del periodo anterior del mismo largo (`period.previous`), no siempre un mes. */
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

/** `GET /api/admin/costs/chartmetric/?month=AAAA-MM` o `?from&to`. */
export interface AdminChartmetricUsage {
  /** `AAAA-MM` en modo mes; `null` en rango. */
  month: string | null
  period: AdminPeriod
  /** `false` sin token de Chartmetric en el entorno. */
  configured: boolean
  tracking_since: string | null
  totals: { calls: number; errors: number; rate_limited: number }
  /** Llamadas del periodo anterior del mismo largo (`period.previous`). */
  previous_month_calls: number
  by_endpoint: AdminChartmetricEndpointRow[]
  /** Días UTC (`AAAA-MM-DD`) con llamadas; los días sin llamadas pueden no venir. */
  daily: { date: string; calls: number }[]
  /**
   * Cuota imputada al periodo (prorrateada por días de cada mes con llamadas o en curso);
   * `"0.0000"` si no se imputa nada, `null` solo si la cuota no está configurada.
   */
  fee_usd: string | null
  /** `CHARTMETRIC_MONTHLY_FEE_USD`; `null` = sin configurar. */
  fee_configured_usd: string | null
  /** Obsoleto (spec 2026-12-06 §3.3): usar `fee_usd` y `fee_configured_usd`. */
  monthly_fee_usd: string | null
  monthly_fee_eur: string | null
  /** Cuota imputada / llamadas; `null` sin cuota imputada o sin llamadas. */
  cost_per_call_usd: string | null
}

function periodUrl(path: string, period?: CostsPeriodQuery): string {
  const qs = buildQuery({ ...period })
  return `${path}${qs ? `?${qs}` : ''}`
}

/** URL de los costes de IA de un periodo; sin periodo, el backend usa el mes en curso (UTC). */
export function aiCostsUrl(period?: CostsPeriodQuery): string {
  return periodUrl('/admin/costs/ai/', period)
}

/** URL del uso de Chartmetric de un periodo; sin periodo, el mes en curso (UTC). */
export function chartmetricUsageUrl(period?: CostsPeriodQuery): string {
  return periodUrl('/admin/costs/chartmetric/', period)
}

export function useAdminCosts() {
  // 400 plano `invalid_month` / `invalid_range` / `invalid_date` / `invalid_value`: todos son del
  // periodo; nunca el código ni el texto crudo.
  const invalidPeriod = () => ({ 400: i18n.global.t('admin.costs.invalidPeriod') })

  function ai(period?: CostsPeriodQuery): Promise<AdminAiCosts> {
    return apiClient.get<AdminAiCosts>(aiCostsUrl(period), {
      fallback: i18n.global.t('admin.costs.ai.error'),
      statusMessages: invalidPeriod(),
    })
  }

  function chartmetric(period?: CostsPeriodQuery): Promise<AdminChartmetricUsage> {
    return apiClient.get<AdminChartmetricUsage>(chartmetricUsageUrl(period), {
      fallback: i18n.global.t('admin.costs.chartmetric.error'),
      statusMessages: invalidPeriod(),
    })
  }

  return { ai, chartmetric }
}
