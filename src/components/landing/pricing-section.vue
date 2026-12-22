<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useCtaSource } from '@/composables/useCtaSource'
import type { CtaSource } from '@/composables/useCtaSource'
import { useBilling } from '@/composables/useBilling'
import { formatMoney } from '@/utils/money'
import { LANDING_PLANS } from '@/utils/landingPlans'

defineOptions({ name: 'LandingPricing' })

const { t, tm, locale } = useI18n()
const { setCtaSource } = useCtaSource()
const { listPlans } = useBilling()

// Precio y moneda reales del catálogo (GET /api/subscriptions/plans/, público). Hasta que
// llegue la respuesta (y en el HTML prerenderizado) se muestra el valor fijo de abajo.
const livePrices = ref<Record<string, { price: string; currency: string }>>({})

const formatPlanPrice = (price: string, currency: string): string => {
  const value = Number(price)
  const digits = Number.isInteger(value) ? 0 : 2
  return formatMoney(value, currency, locale.value, digits)
}

onMounted(async () => {
  try {
    const response = await listPlans()
    const items = Array.isArray(response) ? response : response.results
    const prices: Record<string, { price: string; currency: string }> = {}
    for (const plan of items) {
      if (Number(plan.price) > 0) prices[plan.code] = { price: plan.price, currency: plan.currency }
    }
    livePrices.value = prices
  } catch {
    // Sin catálogo (API caída): se mantienen los precios fijos.
  }
})

type PlanId = 'starter' | 'premium' | 'custom'

const CTA_SOURCE_BY_PLAN: Record<PlanId, CtaSource> = {
  starter: 'pricing_starter',
  premium: 'pricing_premium',
  custom: 'pricing_custom',
}

type PlanBase = {
  id: PlanId
  name: string
  price: string
  priceSuffix: string
  featured?: boolean
}

type Plan = PlanBase & {
  /** Starter/Premium siempre; Custom solo con precio en el catálogo. Si no, formulario (#cta). */
  hireable: boolean
  tagline: string
  limit: string
  notifications: string
  features: string[]
  cta: string
}

// Nombres y precios fijos de utils/landingPlans (los mismos que el JSON-LD y llms-full.txt).
const planBases: PlanBase[] = LANDING_PLANS.map((p) => ({
  id: p.id,
  name: p.name,
  price: p.price === null ? '' : `${p.price}€`,
  priceSuffix: p.price === null ? '' : '/gira',
  featured: p.id === 'premium',
}))

function planPrice(base: PlanBase): string {
  const live = livePrices.value[base.id]
  if (live) return formatPlanPrice(live.price, live.currency)
  // "Custom" sin precio de catálogo: su hueco de precio es texto («A Medida»), así que a
  // diferencia de los importes fijos 179€/300€ se traduce.
  return base.id === 'custom' ? t('landing.pricing.plans.custom.priceLabel') : base.price
}

function planSuffix(base: PlanBase): string {
  // "/gira" y "/año" son prosa, no parte del importe: se traducen. Custom es anual.
  if (base.id !== 'custom') return t('landing.pricing.perTourSuffix')
  return livePrices.value.custom ? t('landing.pricing.perYearSuffix') : ''
}

const plans = computed<Plan[]>(() =>
  planBases.map((base) => ({
    ...base,
    hireable: base.id !== 'custom' || Boolean(livePrices.value.custom),
    price: planPrice(base),
    priceSuffix: planSuffix(base),
    tagline: t(`landing.pricing.plans.${base.id}.tagline`),
    limit: t(`landing.pricing.plans.${base.id}.limit`),
    notifications: t(`landing.pricing.plans.${base.id}.notifications`),
    // tm() (not t()) is required here — t() only resolves compiled string leaves
    // and returns the key itself unresolved when it points at an array.
    features: tm(`landing.pricing.plans.${base.id}.features`) as unknown as string[],
    cta:
      base.id === 'custom' && livePrices.value.custom
        ? t('landing.pricing.plans.custom.ctaHire')
        : t(`landing.pricing.plans.${base.id}.cta`),
  }))
)
</script>

<template>
  <section
    id="precios"
    class="relative scroll-mt-24 px-6 py-16 md:py-24"
  >
    <div class="mx-auto max-w-7xl">
      <div class="reveal-up mb-14 text-center md:mb-20">
        <h2 class="font-header text-5xl leading-none uppercase sm:text-6xl md:text-8xl">
          {{ t('landing.pricing.heading') }} <br><span class="acid-green italic">{{
            t('landing.pricing.headingHighlight')
          }}</span>
        </h2>
        <p class="mx-auto mt-6 max-w-2xl text-xs uppercase tracking-widest text-white/50">
          {{ t('landing.pricing.subhead') }}
        </p>
      </div>

      <div class="reveal-up grid grid-cols-1 gap-6 md:grid-cols-3 md:items-stretch">
        <div
          v-for="plan in plans"
          :key="plan.id"
          :class="[
            'relative flex flex-col p-8 glass border transition-all',
            plan.featured
              ? 'border-acid-green shadow-hard md:-translate-y-4'
              : 'border-white/10 hover:border-white/25',
          ]"
        >
          <span
            v-if="plan.featured"
            class="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-acid-green px-4 py-1 text-[9px] font-bold uppercase tracking-widest text-black"
          >
            {{ t('landing.pricing.featuredBadge') }}
          </span>

          <div class="mb-6">
            <h3
              class="font-header text-3xl uppercase"
              :class="plan.featured ? 'acid-green' : ''"
            >
              {{ plan.name }}
            </h3>
            <p class="mt-1 text-xs text-white/50">
              {{ plan.tagline }}
            </p>
          </div>

          <div class="mb-6 flex items-baseline gap-1">
            <span class="font-header text-5xl uppercase leading-none">{{ plan.price }}</span>
            <span
              v-if="plan.priceSuffix"
              class="font-mono text-xs text-white/40"
            >{{
              plan.priceSuffix
            }}</span>
          </div>

          <div class="mb-6 space-y-2 border-y border-white/10 py-4">
            <div class="flex items-center gap-2 text-[11px] font-bold uppercase tracking-tight">
              <span class="h-1.5 w-1.5 shrink-0 rounded-full bg-acid-green" />
              {{ plan.limit }}
            </div>
            <div class="flex items-center gap-2 text-[11px] font-bold uppercase tracking-tight">
              <span class="h-1.5 w-1.5 shrink-0 rounded-full bg-acid-green" />
              {{ plan.notifications }}
            </div>
          </div>

          <ul class="mb-8 flex-1 space-y-3">
            <li
              v-for="feature in plan.features"
              :key="feature"
              class="flex items-start gap-2.5 text-xs leading-relaxed text-white/70"
            >
              <svg
                class="mt-0.5 h-3.5 w-3.5 shrink-0 text-acid-green"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="3"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <polyline points="20 6 9 17 4 12" />
              </svg>
              {{ feature }}
            </li>
          </ul>

          <!-- Contratar: al login con la intención de plan (F7); el guard la guarda y limpia la URL. -->
          <RouterLink
            v-if="plan.hireable"
            :to="{ path: '/login', query: { plan: plan.id } }"
            :class="[
              'inline-flex w-full items-center justify-center px-6 py-4 text-xs font-bold uppercase tracking-tighter transition-all duration-200 hover:scale-105',
              plan.featured
                ? 'bg-acid-green text-black shadow-hard'
                : 'border border-white/20 text-white hover:border-acid-green hover:text-acid-green',
            ]"
            :data-test="`pricing-cta-${plan.id}`"
          >
            {{ plan.cta }}
          </RouterLink>
          <a
            v-else
            href="#cta"
            :data-test="`pricing-cta-${plan.id}`"
            :class="[
              'inline-flex w-full items-center justify-center px-6 py-4 text-xs font-bold uppercase tracking-tighter transition-all duration-200 hover:scale-105',
              plan.featured
                ? 'bg-acid-green text-black shadow-hard'
                : 'border border-white/20 text-white hover:border-acid-green hover:text-acid-green',
            ]"
            @click="setCtaSource(CTA_SOURCE_BY_PLAN[plan.id])"
          >
            {{ plan.cta }}
          </a>
        </div>
      </div>
    </div>
  </section>
</template>
