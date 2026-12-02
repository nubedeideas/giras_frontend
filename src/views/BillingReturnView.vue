<script setup lang="ts">
import { computed, onMounted, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import { useToursStore } from '@/stores/tours'
import { usePlanUsageStore } from '@/stores/planUsage'
import { usePaymentReturn, type PaymentReturnPhase } from '@/composables/usePaymentReturn'
import type { PaymentReturnParams, PaymentReturnProvider } from '@/composables/useBilling'
import type { BadgeStatus } from '@/utils/statusBadge'
import { formatPoolDate } from '@/utils/customPool'

/**
 * Vuelta del checkout de la pasarela (spec 2026-12-02 pagos, §4.4):
 * `/billing/return/:provider/:outcome` con `?payment=&session_id=` (Cobry, Stripe) o `?t=&s=`
 * (Viva Wallet). Confirma el pago sin mostrar importes; en `success` sondea mientras siga
 * pendiente (el backend reconcilia con la pasarela como mucho una vez cada 10 s).
 */
const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const toursStore = useToursStore()
const planUsage = usePlanUsageStore()

const provider = computed(() => route.params.provider as PaymentReturnProvider)
const outcome = computed<'success' | 'cancel'>(() =>
  route.params.outcome === 'cancel' ? 'cancel' : 'success'
)

function query(name: string): string | undefined {
  const v = route.query[name]
  return typeof v === 'string' && v ? v : undefined
}

function params(): PaymentReturnParams | null {
  const payment = query('payment')
  // `s` (orderCode) solo existe en Viva; con otro procesador el backend lo rechaza.
  const s = provider.value === 'viva-wallet' ? query('s') : undefined
  if (!payment && !s) return null
  return {
    provider: provider.value,
    payment,
    s,
    session_id: provider.value === 'stripe' ? query('session_id') : undefined,
    t: provider.value === 'viva-wallet' ? query('t') : undefined,
  }
}

const { result, phase, polling, start } = usePaymentReturn({
  params,
  outcome: () => outcome.value,
})

onMounted(() => void start())
// Pago confirmado: el cupo de la gira (o del plan Custom) ha cambiado; banner y dashboard lo
// vuelven a pedir.
watch(phase, (p) => {
  if (p === 'completed' || p === 'received') planUsage.invalidate()
})
// Otra vuelta del pago con la vista ya montada; al salir de la ruta no se vuelve a consultar.
watch(
  () => route.fullPath,
  () => {
    if (route.name !== 'billing-return') return
    void start()
  }
)

const BADGE: Partial<Record<PaymentReturnPhase, BadgeStatus>> = {
  completed: 'sent',
  received: 'sent',
  pending: 'pending',
  failed: 'failed',
  cancelled: 'off',
  refunded: 'off',
}
const badge = computed(() => {
  const status = BADGE[phase.value]
  return status ? { status, label: t(`billingReturn.status.${phase.value}`) } : null
})

/** Pago del plan Custom anual (del cliente, sin gira): anexo de pagos 2026-12-02, §4.3. */
const isCustomPool = computed(() => result.value?.kind === 'custom_pool')

function customCompletedMessage(): string {
  const r = result.value
  const date = formatPoolDate(r?.valid_until, locale.value)
  if (!date) return t('billingReturn.customCompletedNoDate')
  // Renovación pagada por adelantado: el periodo nuevo empieza al acabar el vigente.
  if (r?.subscription_status === 'scheduled') return t('billingReturn.customScheduled', { date })
  return t('billingReturn.customCompleted', { date })
}

const message = computed(() => {
  const r = result.value
  switch (phase.value) {
    case 'checking':
      return t('billingReturn.checking')
    case 'completed':
      if (isCustomPool.value) return customCompletedMessage()
      return t('billingReturn.completed', { plan: r?.plan_name ?? '', tour: r?.tour_name ?? '' })
    case 'received':
      return t('billingReturn.received')
    case 'pending':
      return t('billingReturn.pending')
    case 'failed':
      return t('billingReturn.failed')
    case 'cancelled':
      return t('billingReturn.cancelled')
    case 'refunded':
      return t('billingReturn.refunded')
    case 'not_found':
      return t('billingReturn.notFound')
    case 'invalid':
      return t('billingReturn.invalidParams')
    default:
      return t('billingReturn.error')
  }
})

const canChooseAgain = computed(() => phase.value === 'failed' || phase.value === 'cancelled')

/** «Ver plan» solo cuando el pago ha activado el plan o sigue confirmándose. */
const canViewPlan = computed(() => phase.value === 'completed' || phase.value === 'pending')

/**
 * Configuración › plan de la gira del pago. La gira activa vive en memoria: se activa aquí y, si
 * la lista de giras aún no ha llegado (vuelta de la pasarela = recarga), se carga antes.
 */
async function goToPlan() {
  const tourUuid = result.value?.tour_uuid
  if (tourUuid && !toursStore.setActiveTourByUuid(tourUuid)) {
    try {
      await toursStore.loadTours()
      toursStore.setActiveTourByUuid(tourUuid)
    } catch {
      // Sin la lista se navega igual: Configuración pide elegir gira.
    }
  }
  await router.push({ path: '/settings', query: { tab: 'subscription' } })
}
</script>

<template>
  <div class="px-4 py-6 lg:px-8 lg:py-10">
    <div
      class="max-w-[520px] mx-auto bg-bg-3 border border-line rounded-lg p-5 space-y-4"
      data-test="billing-return"
      :data-phase="phase"
    >
      <div class="flex flex-wrap items-center gap-2">
        <h1 class="text-[18px] font-bold text-ink mr-auto">
          {{ t('billingReturn.title') }}
        </h1>
        <StatusBadge
          v-if="result?.is_test"
          status="pending"
          :label="t('billingReturn.testBadge')"
          size="sm"
          data-test="billing-return-test"
        />
        <StatusBadge
          v-if="badge"
          :status="badge.status"
          :label="badge.label"
          size="sm"
        />
      </div>

      <dl
        v-if="result"
        class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[14px]"
      >
        <template v-if="result.tour_name">
          <dt class="text-ink-2">
            {{ t('billingReturn.tour') }}
          </dt>
          <dd
            class="text-ink font-medium min-w-0 truncate"
            data-test="billing-return-tour"
          >
            {{ result.tour_name }}
          </dd>
        </template>
        <dt class="text-ink-2">
          {{ t('billingReturn.plan') }}
        </dt>
        <dd
          class="text-ink font-medium"
          data-test="billing-return-plan"
        >
          {{ isCustomPool ? t('customPlan.title') : result.plan_name }}
        </dd>
      </dl>

      <div
        class="flex items-start gap-2"
        role="status"
        aria-live="polite"
      >
        <svg
          v-if="phase === 'checking' || polling"
          class="animate-spin text-ink-2 flex-shrink-0 mt-0.5"
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <circle
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            stroke-width="3"
            stroke-dasharray="40 22"
            stroke-linecap="round"
          />
        </svg>
        <div class="space-y-1">
          <p
            class="text-[15px]"
            :class="phase === 'not_found' || phase === 'invalid' || phase === 'error' ? 'text-failed-fg' : 'text-ink'"
            data-test="billing-return-message"
          >
            {{ message }}
          </p>
          <p
            v-if="polling"
            class="text-[13px] text-ink-2"
            data-test="billing-return-polling"
          >
            {{ t('billingReturn.stillChecking') }}
          </p>
        </div>
      </div>

      <div class="flex flex-wrap gap-2 pt-1">
        <BtnPrimary
          v-if="canChooseAgain"
          type="button"
          data-test="billing-return-choose"
          @click="goToPlan"
        >
          {{ t('billingReturn.chooseAgain') }}
        </BtnPrimary>
        <BtnPrimary
          v-else-if="result && canViewPlan"
          type="button"
          data-test="billing-return-plan-link"
          @click="goToPlan"
        >
          {{ t('billingReturn.viewPlan') }}
        </BtnPrimary>
        <BtnSecondary
          v-if="phase === 'error'"
          type="button"
          data-test="billing-return-retry"
          @click="start"
        >
          {{ t('billingReturn.retry') }}
        </BtnSecondary>
        <RouterLink
          v-if="phase === 'not_found' || phase === 'invalid' || phase === 'error'"
          to="/home"
          class="inline-flex items-center px-4 py-2.5 min-h-[44px] lg:min-h-0 text-[14px] text-olive hover:text-olive-strong font-medium no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive rounded-sm"
        >
          {{ t('billingReturn.goHome') }}
        </RouterLink>
      </div>
    </div>
  </div>
</template>
