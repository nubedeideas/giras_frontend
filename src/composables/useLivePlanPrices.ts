import { onMounted, ref } from 'vue'
import { useBilling } from '@/composables/useBilling'
import { formatMoney } from '@/utils/money'

export interface LivePlanPrice {
  price: string
  currency: string
}

/**
 * Precio y moneda reales del catálogo (GET /api/subscriptions/plans/, público) para la landing.
 * Se piden al montar: en el HTML prerenderizado (y si la API falla) quedan los precios fijos de
 * `utils/landingPlans`. Solo entran los planes con precio > 0. Lo usan la sección de precios de
 * la portada y el resumen de precios de /tour-managers, para que las dos pinten lo mismo.
 */
export function useLivePlanPrices() {
  const { listPlans } = useBilling()
  const livePrices = ref<Record<string, LivePlanPrice>>({})

  onMounted(async () => {
    try {
      const response = await listPlans()
      const items = Array.isArray(response) ? response : response.results
      const prices: Record<string, LivePlanPrice> = {}
      for (const plan of items) {
        if (Number(plan.price) > 0) {
          prices[plan.code] = { price: plan.price, currency: plan.currency }
        }
      }
      livePrices.value = prices
    } catch {
      // Sin catálogo (API caída): se mantienen los precios fijos.
    }
  })

  return { livePrices }
}

/** «179 €», o con decimales si el importe los tiene («179,50 €»). */
export function formatPlanPrice(price: string | number, currency: string, locale: string): string {
  const value = Number(price)
  const digits = Number.isInteger(value) ? 0 : 2
  return formatMoney(value, currency, locale, digits)
}
