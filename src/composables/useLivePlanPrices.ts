import { onMounted, ref } from 'vue'
import { useBilling } from '@/composables/useBilling'
import { formatMoney } from '@/utils/money'
import type { LandingPlan } from '@/utils/landingPlans'

/** Moneda de los precios públicos: la landing nunca pinta otra (el TM no ve importes en USD). */
const LANDING_CURRENCY = 'EUR'

/**
 * Precio de la landing (sección de precios de la portada y resumen de /tour-managers): el fijo de
 * `utils/landingPlans` y, al montar, el del catálogo público (GET /api/subscriptions/plans/) si
 * llega en euros y con precio > 0. Custom nunca toma precio del catálogo (es a medida). En el HTML
 * prerenderizado y si la API falla queda el fijo. Único sitio con el filtro: las dos páginas
 * pintan lo mismo.
 */
export function useLivePlanPrices() {
  const { listPlans } = useBilling()
  /** Importe vivo por código de plan (solo starter/premium en EUR). */
  const livePrices = ref<Record<string, string>>({})

  onMounted(async () => {
    try {
      const response = await listPlans()
      const items = Array.isArray(response) ? response : response.results
      const prices: Record<string, string> = {}
      for (const plan of items) {
        if (plan.code === 'custom' || plan.currency !== LANDING_CURRENCY) continue
        if (Number(plan.price) > 0) prices[plan.code] = plan.price
      }
      livePrices.value = prices
    } catch {
      // Sin catálogo (API caída): se mantienen los precios fijos.
    }
  })

  /** «179 €» (vivo o fijo); `null` si el plan no tiene importe (Custom). */
  function displayPrice(plan: LandingPlan, locale: string): string | null {
    if (plan.price === null) return null
    return formatPlanPrice(livePrices.value[plan.id] ?? plan.price, LANDING_CURRENCY, locale)
  }

  return { livePrices, displayPrice }
}

/** «179 €», o con decimales si el importe los tiene («179,50 €»). */
export function formatPlanPrice(price: string | number, currency: string, locale: string): string {
  const value = Number(price)
  const digits = Number.isInteger(value) ? 0 : 2
  return formatMoney(value, currency, locale, digits)
}
