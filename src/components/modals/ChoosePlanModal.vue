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

const props = defineProps<{
  show: boolean
  tourUuid: string
  /**
   * Plan actual de la gira. `undefined` (no se pasa) → el modal lo pide a
   * `GET /tours/{uuid}/subscription/usage/` al abrir y al cambiar de gira.
   */
  currentPlanCode?: PlanCode | null
  /** Plan elegido en la landing (F7): se resalta y se ofrece «Continuar con {plan}». */
  preselectedPlanCode?: PlanCode | null
  /** Giras entre las que elegir; con más de una se muestra el selector. */
  tourOptions?: Array<{ uuid: string; name: string }>
}>()
const emit = defineEmits<{ close: []; changed: [] }>()

const { t, locale } = useI18n()
const billingApi = useBilling()
const subApi = useSubscription()

const plans = ref<PublicPlan[]>([])
const loading = ref(false)
const submittingCode = ref<PlanCode | null>(null)
const error = ref('')
const result = ref<ChangePlanResult | null>(null)
/** Gira a la que se aplica el cambio; se reinicia en cada apertura. */
const selectedTourUuid = ref(props.tourUuid)
/** Plan actual leído de `usage` cuando el padre no lo pasa. */
const fetchedPlanCode = ref<PlanCode | null>(null)
/** `false` si la gira está pendiente de pago (u otro estado no activo). */
const fetchedActive = ref(true)
const usageLoading = ref(false)

const showTourSelect = computed(() => (props.tourOptions?.length ?? 0) > 1)

const currentCode = computed<PlanCode | null>(() =>
  props.currentPlanCode === undefined ? fetchedPlanCode.value : props.currentPlanCode
)

// Guardia de respuesta obsoleta: cambiar de gira a mitad de petición no pinta la anterior.
let usageRequest = 0

async function loadUsage() {
  if (props.currentPlanCode !== undefined) return
  const request = ++usageRequest
  fetchedPlanCode.value = null
  fetchedActive.value = true
  usageLoading.value = true
  try {
    const data = await subApi.usage(selectedTourUuid.value)
    if (request !== usageRequest) return
    fetchedPlanCode.value = data.plan_code
    fetchedActive.value = data.is_active
  } catch {
    // Sin plan actual marcado: no bloquea la elección.
  } finally {
    if (request === usageRequest) usageLoading.value = false
  }
}

function onTourChange() {
  error.value = ''
  loadUsage()
}

watch(
  () => props.show,
  async (v) => {
    if (!v) return
    error.value = ''
    result.value = null
    selectedTourUuid.value = props.tourUuid
    loadUsage()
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

/**
 * Preselección efectiva: está en el catálogo, no es Free y, si es Custom, tiene precio (Custom a
 * 0 es «A medida»: se trata como sin preselección).
 */
const effectivePreselected = computed<PublicPlan | null>(() => {
  const code = props.preselectedPlanCode
  if (!code || code === 'free') return null
  const plan = plans.value.find((p) => p.code === code)
  if (!plan) return null
  if (plan.code === 'custom' && !hasPrice(plan)) return null
  return plan
})

/** El plan preseleccionado ya es el actual (y activo): «Plan actual» y sin botón. */
const preselectedIsCurrent = computed(
  () =>
    !!effectivePreselected.value &&
    effectivePreselected.value.code === currentCode.value &&
    fetchedActive.value
)

const continuePlan = computed(() =>
  effectivePreselected.value && !preselectedIsCurrent.value ? effectivePreselected.value : null
)

function isHighlighted(plan: PublicPlan): boolean {
  return plan.code === currentCode.value || plan.code === continuePlan.value?.code
}

async function choose(code: PlanCode) {
  submittingCode.value = code
  error.value = ''
  try {
    const r = await subApi.changePlan(selectedTourUuid.value, code)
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
      <div
        v-if="showTourSelect"
        class="mb-3"
      >
        <label
          for="choose-plan-tour"
          class="block text-[13px] font-semibold text-ink-2 mb-1"
        >{{ t('plan.choose.tourLabel') }}</label>
        <select
          id="choose-plan-tour"
          v-model="selectedTourUuid"
          class="w-full min-h-[44px] lg:min-h-0 bg-glass border border-line rounded-lg px-3 py-2 text-[14px] text-ink focus:outline-none focus-visible:ring-2 focus-visible:ring-olive"
          data-test="choose-plan-tour"
          :disabled="!!submittingCode"
          @change="onTourChange"
        >
          <option
            v-for="opt in tourOptions"
            :key="opt.uuid"
            :value="opt.uuid"
          >
            {{ opt.name }}
          </option>
        </select>
      </div>

      <!-- Plan actual de la gira elegida: el selector sigue visible mientras llega `usage`. -->
      <div
        v-if="usageLoading"
        class="flex justify-center py-8"
        data-test="choose-plan-usage-loading"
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

      <template v-else>
        <button
          v-for="plan in plans"
          :key="plan.uuid"
          class="w-full text-left px-3.5 py-3 rounded-lg border cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
          :class="isHighlighted(plan) ? 'border-line-acid bg-glass-active' : 'border-line bg-glass hover:bg-glass-hover'"
          :data-test="`plan-card-${plan.code}`"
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
            v-if="plan.code === currentCode"
            class="inline-block mt-1.5 text-[12px] font-bold px-1.5 py-0.5 rounded-full bg-acid-dim text-olive"
            data-test="plan-current-badge"
          >
            {{ t('plan.choose.current') }}
          </span>
          <span
            v-else-if="plan.code === continuePlan?.code"
            class="inline-block mt-1.5 text-[12px] font-bold px-1.5 py-0.5 rounded-full bg-acid-dim text-olive"
            data-test="plan-preselected-badge"
          >
            {{ t('plan.choose.preselected') }}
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

        <button
          v-if="continuePlan"
          type="button"
          class="w-full min-h-[44px] mt-1 px-3.5 py-[9px] rounded-sm bg-acid text-ink text-[14px] font-bold cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
          :disabled="!!submittingCode"
          data-test="plan-continue"
          @click="choose(continuePlan.code)"
        >
          {{ t('plan.choose.continueWith', { plan: continuePlan.name }) }}
        </button>
      </template>

      <p
        v-if="error"
        class="text-[13px] text-failed-fg"
      >
        {{ error }}
      </p>
    </div>
  </AppModal>
</template>
