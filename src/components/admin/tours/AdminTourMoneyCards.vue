<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import AdminStatCard from '@/components/admin/AdminStatCard.vue'
import type { AdminTourBilling, AdminTourCosts } from '@/composables/useAdminTours'
import { formatMoney } from '@/utils/money'

/**
 * Cards «Plan pagado» (EUR) y «Costes» (USD, de por vida) de la cabecera del detalle de gira
 * (spec 2026-12-06 panel admin ajustes §4.2). Sin `tone`: no se compara EUR con USD ni se
 * calcula margen. Un bloque ausente (backend anterior) pinta «—» sin línea secundaria.
 */
const props = withDefaults(
  defineProps<{
    billing?: AdminTourBilling | null
    costs?: AdminTourCosts | null
    loading?: boolean
  }>(),
  { billing: null, costs: null, loading: false }
)

const { t, te, locale } = useI18n()

const DASH = '—'

function money(amount: string | null | undefined, currency: string): string {
  return formatMoney(amount, currency, locale.value)
}

function hasAmount(amount: string | null | undefined): boolean {
  const n = Number(amount ?? 0)
  return Number.isFinite(n) && n > 0
}

const planName = computed(() => {
  const plan = props.billing?.plan
  if (!plan) return ''
  const key = `admin.plan.${plan.code}`
  return te(key) ? t(key) : plan.name
})

const paidValue = computed(() => {
  const b = props.billing
  if (!b) return DASH
  if (b.status === 'paid' || b.status === 'custom_pool') return money(b.paid_net_eur, 'EUR')
  if (b.status === 'free') return money('0', 'EUR')
  return DASH
})

const paidSub = computed(() => {
  const b = props.billing
  if (!b) return ''
  const refunded = hasAmount(b.refunded_eur)
    ? [t('admin.tours.money.refunded', { amount: money(b.refunded_eur, 'EUR') })]
    : []
  switch (b.status) {
    case 'paid': {
      // Con 0 pagos en EUR (solo pagos en otra divisa, ver `unconverted`) no se pinta «0 pagos».
      const payments =
        b.payments > 0 ? t('admin.tours.money.payments', { n: b.payments }, b.payments) : ''
      return [planName.value, payments, ...refunded].filter(Boolean).join(' · ') || DASH
    }
    case 'custom_pool': {
      const n = b.custom_pool?.tours_sharing ?? 0
      return [t('admin.tours.money.status.customPool', { n }, n), ...refunded].join(' · ')
    }
    case 'free':
      return t('admin.tours.money.status.free')
    case 'unpaid':
      // Pagó y se le devolvió todo: el reembolso se ve igual que en `paid`.
      return [t('admin.tours.money.status.unpaid'), ...refunded].join(' · ')
    case 'custom_no_pool':
      return t('admin.tours.money.status.customNoPool')
    case 'no_subscription':
      return t('admin.tours.money.status.noSubscription')
    default:
      return ''
  }
})

const paidNote = computed(() => {
  const b = props.billing
  if (!b) return ''
  const lines: string[] = []
  const tests = b.test_payments_excluded ?? 0
  if (tests > 0) lines.push(t('admin.tours.money.testExcluded', { n: tests }, tests))
  const others = b.unconverted ?? []
  if (others.length) {
    const list = others.map((u) => money(u.amount, u.currency)).join(', ')
    lines.push(t('admin.tours.money.unconverted', { list }))
  }
  return lines.join(' · ')
})

const costsValue = computed(() => (props.costs ? money(props.costs.total_usd, 'USD') : DASH))

const costsSub = computed(() => {
  const c = props.costs
  if (!c) return ''
  return t('admin.tours.money.costsSub', {
    twilio: money(c.twilio_usd, 'USD'),
    ai: money(c.ai_usd, 'USD'),
  })
})

const costsNote = computed(() => {
  const c = props.costs
  if (!c) return ''
  const lines: string[] = []
  const pending = c.pending_price_messages ?? 0
  if (pending > 0) lines.push(t('admin.tours.money.pendingPrice', { n: pending }, pending))
  if (!c.ai_tracking_since) lines.push(t('admin.tours.money.noAiTracking'))
  return lines.join(' · ')
})
</script>

<template>
  <div
    class="grid grid-cols-2 gap-2 w-full sm:w-auto"
    data-testid="admin-tour-money-cards"
  >
    <AdminStatCard
      class="min-w-[150px]"
      :label="t('admin.tours.money.paid')"
      :value="paidValue"
      :sub="paidSub"
      :note="paidNote"
      :loading="loading"
      data-testid="admin-tour-money-paid"
    />
    <AdminStatCard
      class="min-w-[150px]"
      :label="t('admin.tours.money.costs')"
      :value="costsValue"
      :sub="costsSub"
      :note="costsNote"
      :loading="loading"
      :title="t('admin.tours.money.excludes')"
      data-testid="admin-tour-money-costs"
    />
  </div>
</template>
