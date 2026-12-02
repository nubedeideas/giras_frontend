<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppModal from '@/components/ui/AppModal.vue'
import { useBilling, type PublicPlan } from '@/composables/useBilling'
import { useSubscription, type ChangePlanResult } from '@/composables/useSubscription'
import { toArray } from '@/utils/pagination'
import type { PlanCode } from '@/composables/useAdminSubscriptions'
import { ApiError } from '@/utils/apiClient'
import { formatMoney } from '@/utils/money'
import { formatPoolDate } from '@/utils/customPool'
import { customPoolErrorMessage } from '@/utils/customPoolErrors'

const props = defineProps<{ show: boolean; tourUuid: string; currentPlanCode: PlanCode | null }>()
const emit = defineEmits<{ close: []; changed: [] }>()

const { t, locale } = useI18n()
const billingApi = useBilling()
const subApi = useSubscription()

const plans = ref<PublicPlan[]>([])
const loading = ref(false)
const submittingCode = ref<PlanCode | null>(null)
const error = ref('')
const result = ref<ChangePlanResult | null>(null)

watch(
  () => props.show,
  async (v) => {
    if (!v) return
    error.value = ''
    result.value = null
    loading.value = true
    try {
      const data = await billingApi.listPlans()
      plans.value = toArray(data)
    } catch (e) {
      error.value = e instanceof Error ? e.message : t('plan.choose.loadError')
    } finally {
      loading.value = false
    }
  },
  { immediate: true },
)

/**
 * 502 de `change-plan` (plano, `{error}`): los dos mensajes conocidos del backend se traducen; el
 * resto (mensajes internos) se sustituye por el genérico (§5.3).
 */
const CHANGE_PLAN_502: Record<string, string> = {
  'No se ha podido generar el enlace de pago. Inténtalo de nuevo en unos minutos.':
    'plan.paymentLinkError',
  'El pago no está disponible ahora mismo. Contacta con soporte.': 'plan.paymentUnavailable',
}

function changePlanError(e: unknown): string {
  if (e instanceof ApiError && e.status === 502) {
    const data = e.data as { error?: unknown } | null
    const key = typeof data?.error === 'string' ? CHANGE_PLAN_502[data.error] : undefined
    return t(key ?? 'plan.paymentLinkError')
  }
  return customPoolErrorMessage(e, t, t('plan.choose.changeError'))
}

/** Custom se contrata desde la app solo con precio de catálogo; sin precio, «A medida». */
function hasPrice(plan: PublicPlan): boolean {
  return Number(plan.price) > 0
}

function isYearly(plan: PublicPlan): boolean {
  return plan.billing_period === 'year' || plan.code === 'custom'
}

/** Resultado Custom: «Esta gira usa tu plan Custom hasta el {fecha}». */
const attachedText = computed(() => {
  const r = result.value
  if (!r || !r.custom_pool) return ''
  const date = formatPoolDate(r.custom_pool.valid_until, locale.value)
  return date ? t('plan.custom.attached', { date }) : t('plan.custom.attachedNoExpiry')
})

const isYearPayment = computed(
  () => result.value?.status === 'payment_required' && result.value.billing_period === 'year'
)

async function choose(code: PlanCode) {
  submittingCode.value = code
  error.value = ''
  try {
    const r = await subApi.changePlan(props.tourUuid, code)
    result.value = r
    if (r.status === 'success' || r.status === 'no_change') emit('changed')
  } catch (e) {
    error.value = changePlanError(e)
  } finally {
    submittingCode.value = null
  }
}
</script>

<template>
  <AppModal
    :show="show"
    @close="emit('close')"
  >
    <!-- Cabecera: la X cierra en cualquier estado (cargando, catálogo o resultado). -->
    <div class="flex items-start justify-between gap-3 mb-4">
      <p class="text-base font-bold text-ink tracking-[-0.2px]">
        {{ t('plan.choose.title') }}
      </p>
      <button
        type="button"
        class="w-11 h-11 lg:w-7 lg:h-7 flex items-center justify-center rounded-lg border border-line bg-glass text-ink-2 cursor-pointer hover:bg-glass-hover flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
        :aria-label="t('common.close')"
        data-test="choose-plan-close"
        @click="emit('close')"
      >
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <line
            x1="18"
            y1="6"
            x2="6"
            y2="18"
          /><line
            x1="6"
            y1="6"
            x2="18"
            y2="18"
          />
        </svg>
      </button>
    </div>

    <div
      v-if="loading"
      class="flex justify-center py-8"
    >
      <svg
        class="animate-spin text-ink-4"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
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
    </div>

    <!-- Resultado del cambio de plan -->
    <div
      v-else-if="result"
      class="space-y-3"
    >
      <div
        v-if="result.status === 'no_change'"
        class="bg-glass border border-line rounded-lg px-3 py-2.5"
      >
        <p
          class="text-[14px] text-ink-2"
          data-test="plan-result"
        >
          {{ attachedText || t('plan.choose.alreadyActive') }}
        </p>
      </div>
      <div
        v-else-if="result.status === 'admin_setup_required'"
        class="bg-glass border border-line-acid rounded-lg px-3 py-2.5"
      >
        <p
          class="text-[14px] text-ink-2"
          data-test="plan-result"
        >
          {{ t('plan.custom.adminSetup') }}
        </p>
      </div>
      <div
        v-else-if="result.status === 'payment_required'"
        class="bg-glass border border-line-acid rounded-lg px-3 py-2.5 space-y-2"
      >
        <p
          class="text-[14px] text-ink-2"
          data-test="payment-link-sent"
        >
          {{ isYearPayment ? t('plan.custom.paymentRequired') : t('plan.paymentLinkSent') }}
        </p>
        <a
          :href="result.payment_url"
          target="_blank"
          rel="noopener"
          class="inline-flex items-center gap-1.5 px-3.5 py-[7px] rounded-sm bg-acid text-ink text-[13px] font-bold no-underline"
        >
          {{ t('plan.goToPayment') }}
        </a>
      </div>
      <div
        v-else
        class="bg-glass border border-line-acid rounded-lg px-3 py-2.5"
      >
        <p
          class="text-[14px] text-ink-2"
          data-test="plan-result"
        >
          {{ attachedText || t('plan.choose.updated') }}
        </p>
      </div>

      <div class="flex justify-end">
        <button
          class="px-3.5 py-[7px] rounded-sm text-[13px] font-medium bg-glass border border-line text-ink-2 hover:bg-glass-hover cursor-pointer"
          @click="emit('close')"
        >
          {{ t('common.close') }}
        </button>
      </div>
    </div>

    <!-- Catálogo -->
    <div
      v-else
      class="space-y-2"
    >
      <button
        v-for="plan in plans"
        :key="plan.uuid"
        class="w-full text-left px-3.5 py-3 rounded-lg border cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        :class="plan.code === currentPlanCode ? 'border-line-acid bg-glass-active' : 'border-line bg-glass hover:bg-glass-hover'"
        :disabled="!!submittingCode"
        @click="choose(plan.code)"
      >
        <div class="flex items-center justify-between gap-2">
          <p class="text-[15px] font-semibold text-ink">
            {{ plan.name }}
          </p>
          <p class="text-[14px] text-ink flex-shrink-0">
            <span
              v-if="plan.code === 'custom' && !hasPrice(plan)"
              class="font-bold"
              data-test="plan-price"
            >{{ t('plan.custom.priceOnRequest') }}</span>
            <template v-else>
              <span
                class="font-bold tnum"
                data-test="plan-price"
              >{{ formatMoney(plan.price, plan.currency, locale) }}</span><span
                v-if="hasPrice(plan)"
                class="text-ink-2"
                data-test="plan-period"
              >{{ t(`plan.billingPeriod.${isYearly(plan) ? 'year' : 'tour'}`) }}</span>
            </template>
          </p>
        </div>
        <p class="text-[13px] text-ink-2 mt-0.5">
          {{ plan.description }}
        </p>
        <p
          v-if="plan.code === 'custom'"
          class="text-[12px] text-ink-2 mt-1"
          data-test="plan-limits"
        >
          <template v-if="plan.notification_limit > 0">
            {{ t('plan.custom.limitPerYear', { limit: plan.notification_limit }) }}
          </template>
          <template v-else>
            {{ t('plan.custom.volumeOnRequest') }}
          </template>
          ·
          {{
            plan.is_unlimited_shows
              ? t('plan.choose.unlimitedShows')
              : t('plan.choose.showsPerTour', { n: plan.max_shows })
          }}
        </p>
        <p
          v-else
          class="text-[12px] text-ink-2 mt-1"
          data-test="plan-limits"
        >
          {{
            plan.is_unlimited_notifications
              ? t('plan.choose.unlimitedNotifications')
              : t('plan.choose.notifications', { n: plan.notification_limit })
          }}
          ·
          {{
            plan.is_unlimited_shows
              ? t('plan.choose.unlimitedShows')
              : t('plan.choose.shows', { n: plan.max_shows })
          }}
        </p>
        <span
          v-if="plan.code === currentPlanCode"
          class="inline-block mt-1.5 text-[12px] font-bold px-1.5 py-0.5 rounded-full bg-acid-dim text-olive"
        >
          {{ t('plan.choose.current') }}
        </span>
        <span
          v-else-if="plan.code === 'custom'"
          class="inline-block mt-1.5 text-[13px] font-semibold text-olive"
          data-test="plan-custom-cta"
        >
          {{ hasPrice(plan) ? t('plan.custom.hire') : t('plan.custom.ask') }}
        </span>
        <span
          v-if="submittingCode === plan.code"
          class="inline-block mt-1.5 text-[12px] text-ink-4"
        >{{ t('plan.choose.processing') }}</span>
      </button>

      <p
        v-if="error"
        class="text-[13px] text-failed-fg"
      >
        {{ error }}
      </p>
    </div>
  </AppModal>
</template>
