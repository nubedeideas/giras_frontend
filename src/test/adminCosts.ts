import { DateTime } from 'luxon'
import type { AdminAiCosts, AdminChartmetricUsage } from '@/composables/useAdminCosts'
import type { AdminPeriod } from '@/utils/adminPeriod'

/** Día del servidor de los fixtures (fijo: nada depende del reloj del runner). */
export const SERVER_TODAY = '2026-12-15'

const DAY = 'yyyy-MM-dd'

/** Bloque `period` en modo mes; `today` = `SERVER_TODAY` salvo que se indique otro. */
export function monthPeriod(month: string, today?: string): AdminPeriod {
  const start = DateTime.fromFormat(month, 'yyyy-MM', { zone: 'utc' })
  const end = start.endOf('month')
  const prev = start.minus({ months: 1 })
  const last = end.toFormat(DAY)
  return {
    kind: 'month',
    month,
    from: start.toFormat(DAY),
    to: last,
    days: end.day,
    today: today ?? SERVER_TODAY,
    previous: { from: prev.toFormat(DAY), to: prev.endOf('month').toFormat(DAY) },
  }
}

/** Bloque `period` en modo rango (periodo anterior del mismo largo, contiguo). */
export function rangePeriod(from: string, to: string, today = SERVER_TODAY): AdminPeriod {
  const a = DateTime.fromFormat(from, DAY, { zone: 'utc' })
  const b = DateTime.fromFormat(to, DAY, { zone: 'utc' })
  const days = Math.round(b.diff(a, 'days').days) + 1
  return {
    kind: 'range',
    month: null,
    from,
    to,
    days,
    today,
    previous: {
      from: a.minus({ days }).toFormat(DAY),
      to: a.minus({ days: 1 }).toFormat(DAY),
    },
  }
}

/**
 * `GET /api/admin/costs/ai/` (contrato §5 de la spec del panel admin v2): diciembre de 2026 con
 * importación, relectura y day sheet, dos modelos y dos giras.
 */
export function aiCosts(over: Partial<AdminAiCosts> = {}): AdminAiCosts {
  return {
    month: '2026-12',
    usd_eur_rate: null,
    tracking_since: '2026-12-05T09:00:00Z',
    totals: {
      calls: 12,
      failed_calls: 1,
      input_tokens: 120000,
      cached_tokens: 20000,
      output_tokens: 8000,
      thoughts_tokens: 2000,
      cost_usd: '0.045000',
      cost_eur: null,
    },
    period: monthPeriod(over.month ?? '2026-12'),
    previous_month_cost_usd: '0.015000',
    by_feature: [
      { feature: 'import', calls: 8, total_tokens: 100000, cost_usd: '0.030000' },
      { feature: 'import_reextract', calls: 2, total_tokens: 20000, cost_usd: '0.010000' },
      { feature: 'day_sheet', calls: 2, total_tokens: 10000, cost_usd: '0.005000' },
    ],
    by_model: [
      {
        model: 'gemini-2.5-flash',
        calls: 10,
        cost_usd: '0.040000',
        price_input_per_m: 0.3,
        price_output_per_m: 2.5,
      },
      {
        model: 'gemini-2.5-pro',
        calls: 2,
        cost_usd: '0.005000',
        price_input_per_m: 1.25,
        price_output_per_m: 10,
      },
    ],
    top_tours: [
      {
        tour_uuid: 'T1',
        tour_name: 'Gira Norte',
        artist_name: 'Artista',
        owner_email: 'tm@x.es',
        calls: 9,
        cost_usd: '0.035000',
      },
      {
        tour_uuid: 'T2',
        tour_name: 'Gira Sur',
        artist_name: '',
        owner_email: null,
        calls: 1,
        cost_usd: '0.002000',
      },
    ],
    ...over,
  }
}

/** `GET /api/admin/costs/chartmetric/`: diciembre de 2026, configurado y con cuota de 23 $. */
export function chartmetricUsage(over: Partial<AdminChartmetricUsage> = {}): AdminChartmetricUsage {
  return {
    month: '2026-12',
    configured: true,
    tracking_since: '2026-12-05T09:00:00Z',
    totals: { calls: 40, errors: 3, rate_limited: 1 },
    period: monthPeriod(over.month ?? '2026-12'),
    previous_month_calls: 25,
    by_endpoint: [
      { endpoint: 'GET /search', calls: 10, errors: 0, rate_limited: 0 },
      { endpoint: 'GET /artist/{id}', calls: 30, errors: 3, rate_limited: 1 },
    ],
    daily: [
      { date: '2026-12-05', calls: 10 },
      { date: '2026-12-07', calls: 30 },
    ],
    fee_usd: '23.0000',
    fee_configured_usd: '23.0000',
    monthly_fee_usd: '23.0000',
    monthly_fee_eur: null,
    cost_per_call_usd: '0.5750',
    ...over,
  }
}
