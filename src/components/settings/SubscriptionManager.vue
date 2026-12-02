<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { DateTime } from 'luxon'
import { useToursStore } from '@/stores/tours'
import { usePlanUsageStore } from '@/stores/planUsage'
import {
  useSubscription,
  type ClientSubscription,
  type MyCustomPlan,
  type SubscriptionUsage,
} from '@/composables/useSubscription'
import type { NotificationUsageEntry } from '@/composables/useAdminNotificationUsage'
import type { PaymentListItem } from '@/composables/useAdminPayments'
import { toArray } from '@/utils/pagination'
import UsageLogCard from '@/components/admin/UsageLogCard.vue'
import ChoosePlanModal from '@/components/modals/ChoosePlanModal.vue'
import CustomPlanSummary from '@/components/settings/CustomPlanSummary.vue'

const { t, te, locale } = useI18n()
const tours = useToursStore()
const planUsage = usePlanUsageStore()
const api = useSubscription()

const subscription = ref<ClientSubscription | null>(null)
const usage = ref<SubscriptionUsage | null>(null)
const history = ref<NotificationUsageEntry[]>([])
const payments = ref<PaymentListItem[]>([])
const loading = ref(false)
const error = ref('')
const showChoosePlan = ref(false)
const showCancelConfirm = ref(false)
const cancelling = ref(false)
const cancelError = ref('')
/** Plan Custom anual del usuario como titular (de la cuenta, no de la gira). */
const myPlan = ref<MyCustomPlan | null>(null)

const activeTourId = computed(() => tours.activeTourId)
const activeTourUuid = computed(() => tours.activeTour?.uuid ?? null)

const isCustomTour = computed(() => usage.value?.plan_code === 'custom')
/** El bloque Custom sale si la gira es Custom o si el usuario tiene plan Custom propio. */
const showCustomBlock = computed(() => isCustomTour.value || !!myPlan.value)

// Guardia de respuesta obsoleta: cambiar de gira a mitad de carga no pinta la anterior.
let request = 0

async function loadMyPlan() {
  try {
    myPlan.value = (await api.myCustomPlan()).pool
  } catch (e) {
    // Sin el plan propio se sigue enseñando el de la gira (sin botón de renovar).
    console.error('[SubscriptionManager] plan Custom propio', e)
    myPlan.value = null
  }
}

/** `silent`: refresco tras una acción, sin spinner (no desmonta el bloque Custom ni su enlace). */
async function load(opts: { silent?: boolean } = {}) {
  const id = ++request
  void loadMyPlan()
  const tourUuid = activeTourUuid.value
  if (!tourUuid) {
    loading.value = false
    return
  }
  if (!opts.silent) loading.value = true
  error.value = ''
  try {
    const [sub, use, hist, pays] = await Promise.all([
      api.get(tourUuid),
      api.usage(tourUuid),
      api.history(tourUuid),
      api.payments(tourUuid),
    ])
    if (id !== request) return
    subscription.value = sub
    usage.value = use
    history.value = toArray(hist)
    payments.value = toArray(pays)
  } catch (e) {
    if (id !== request) return
    error.value = e instanceof Error ? e.message : t('planSettings.loadError')
  } finally {
    if (id === request) loading.value = false
  }
}

watch(activeTourId, () => load())
onMounted(() => load())

/**
 * Tras cambiar de plan, renovar o cerrar el modal de planes (con `payment_required` o
 * `admin_setup_required` la gira ya ha pasado a Custom pendiente): recarga esta vista y avisa al
 * banner de cupo y al dashboard.
 */
function refreshAfterPlanChange() {
  void load({ silent: true })
  planUsage.invalidate()
}

async function doCancel() {
  const tourUuid = activeTourUuid.value
  if (!tourUuid) return
  cancelling.value = true
  cancelError.value = ''
  try {
    await api.cancel(tourUuid)
    showCancelConfirm.value = false
    refreshAfterPlanChange()
  } catch (e) {
    cancelError.value = e instanceof Error ? e.message : t('planSettings.cancelError')
  } finally {
    cancelling.value = false
  }
}

function formatDate(iso: string | null) {
  if (!iso) return '—'
  const d = DateTime.fromISO(iso)
  if (!d.isValid) return '—'
  return d
    .setLocale(locale.value === 'en' ? 'en-GB' : 'es-ES')
    .toLocaleString({ day: '2-digit', month: 'short', year: 'numeric' })
}

function statusLabel(status: string) {
  const key = `admin.subscriptionStatus.${status}`
  return te(key) ? t(key) : status
}

function paymentStatusLabel(status: string) {
  const key = `admin.paymentStatus.${status}`
  return te(key) ? t(key) : status
}

const barColor = computed(() => {
  const pct = usage.value?.usage_percentage ?? 0
  if (pct >= 90) return 'var(--failed-fg)'
  if (pct >= 70) return 'var(--brand-orange)'
  return 'var(--acid)'
})
</script>

<template>
  <div class="h-full overflow-y-auto bg-bg-3">
    <div class="max-w-2xl mx-auto px-4 py-6 lg:px-8 lg:py-8">
      <h2 class="text-[16px] font-bold text-ink tracking-[-0.3px] mb-6">
        {{ t('planSettings.title') }}
      </h2>

      <!-- Sin gira activa: el plan Custom propio (de la cuenta) se ve igual. -->
      <section
        v-if="!activeTourUuid && myPlan"
        class="mb-6"
      >
        <CustomPlanSummary
          :summary="null"
          :mine="myPlan"
          @renewed="refreshAfterPlanChange"
        />
      </section>

      <div
        v-if="!activeTourUuid"
        class="text-center py-10 text-ink-2 text-[14px]"
      >
        {{ t('planSettings.pickTour') }}
      </div>

      <div
        v-else-if="loading"
        class="flex justify-center py-10"
      >
        <svg
          class="animate-spin text-ink-2"
          width="18"
          height="18"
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
      </div>

      <div
        v-else-if="error"
        class="space-y-2"
      >
        <p class="text-[14px] text-failed-fg">
          {{ error }}
        </p>
        <button
          type="button"
          class="px-3 py-1.5 min-h-[44px] lg:min-h-0 rounded-sm text-[13px] font-medium bg-glass border border-line text-ink-2 hover:bg-glass-hover cursor-pointer"
          @click="load()"
        >
          {{ t('planSettings.retry') }}
        </button>
      </div>

      <template v-else-if="usage && subscription">
        <!-- Plan actual + consumo -->
        <section class="mb-8">
          <div class="bg-glass border border-line rounded-lg px-4 py-3.5 mb-3">
            <div class="flex items-center justify-between gap-2 mb-3">
              <div>
                <p class="text-[15px] font-bold text-ink">
                  {{ usage.plan_name }}
                </p>
                <p class="text-[12px] text-ink-2 uppercase tracking-[0.4px]">
                  {{ statusLabel(subscription.status) }}
                </p>
              </div>
              <button
                type="button"
                class="px-3 py-1.5 min-h-[44px] lg:min-h-0 rounded-lg text-[13px] font-semibold bg-acid text-ink cursor-pointer"
                @click="showChoosePlan = true"
              >
                {{ t('plan.changePlan') }}
              </button>
            </div>

            <!-- Custom: el cupo es el anual del cliente (bloque de abajo). -->
            <div
              v-if="!usage.is_unlimited && !isCustomTour"
              class="mb-1"
            >
              <div class="flex items-center justify-between text-[12px] text-ink-2 mb-1">
                <span class="tnum">{{
                  t('planSettings.usage', {
                    used: usage.notifications_used,
                    limit: usage.notification_limit,
                  })
                }}</span>
                <span class="tnum">{{ usage.usage_percentage }}%</span>
              </div>
              <div class="h-1.5 rounded-full bg-glass-2 overflow-hidden">
                <div
                  class="h-full rounded-full transition-all"
                  :style="{ width: `${Math.min(usage.usage_percentage, 100)}%`, background: barColor }"
                />
              </div>
              <p
                v-if="usage.usage_percentage >= 90"
                class="text-[12px] mt-1 text-failed-fg"
              >
                {{ t('planSettings.lowQuota') }}
              </p>
            </div>
            <p
              v-else-if="usage.is_unlimited"
              class="text-[13px] text-ink-2"
            >
              {{ t('planSettings.unlimited') }}
            </p>

            <p class="text-[12px] text-ink-2 mt-2 tnum">
              {{
                t('planSettings.shows', {
                  used: usage.shows_used,
                  limit: usage.shows_limit === 0 ? '∞' : usage.shows_limit,
                })
              }}
            </p>
          </div>

          <div
            v-if="showCustomBlock"
            class="mb-3"
          >
            <CustomPlanSummary
              :summary="isCustomTour ? (usage.custom_pool ?? null) : null"
              :mine="myPlan"
              @renewed="refreshAfterPlanChange"
            />
          </div>

          <button
            v-if="usage.plan_code !== 'free' && !showCancelConfirm"
            type="button"
            class="text-[13px] text-ink-2 hover:text-failed-fg cursor-pointer border-none bg-transparent min-h-[44px] lg:min-h-0"
            @click="showCancelConfirm = true"
          >
            {{ t('planSettings.cancel') }}
          </button>
          <div
            v-if="showCancelConfirm"
            class="mt-1.5 space-y-1.5"
          >
            <p class="text-[13px] text-ink-2">
              {{ t('planSettings.cancelConfirm') }}
            </p>
            <p
              v-if="cancelError"
              class="text-[13px] text-failed-fg"
            >
              {{ cancelError }}
            </p>
            <div class="flex gap-1.5">
              <button
                type="button"
                class="px-2.5 py-1 min-h-[44px] lg:min-h-0 rounded-lg text-[13px] font-semibold cursor-pointer border-none disabled:opacity-50 bg-failed-bg text-failed-fg"
                :disabled="cancelling"
                @click="doCancel"
              >
                {{ cancelling ? '…' : t('planSettings.confirmCancel') }}
              </button>
              <button
                type="button"
                class="px-2.5 py-1 min-h-[44px] lg:min-h-0 rounded-lg text-[13px] font-medium bg-glass border border-line text-ink-2 hover:bg-glass-hover cursor-pointer"
                @click="showCancelConfirm = false"
              >
                {{ t('planSettings.back') }}
              </button>
            </div>
          </div>
        </section>

        <!-- Pagos de esta gira -->
        <section class="mb-8">
          <h3 class="block text-[12px] font-bold text-ink-2 tracking-[0.6px] uppercase mb-3">
            {{ t('planSettings.payments') }}
          </h3>
          <p
            v-if="payments.length === 0"
            class="text-[13px] text-ink-2"
          >
            {{ t('planSettings.noPayments') }}
          </p>
          <div
            v-else
            class="space-y-1.5"
          >
            <div
              v-for="p in payments"
              :key="p.uuid"
              class="flex items-center justify-between bg-glass border border-line rounded-lg px-3 py-2"
            >
              <div>
                <p class="text-[14px] text-ink tnum">
                  {{ p.amount }} {{ p.currency }}
                </p>
                <p class="text-[12px] text-ink-2">
                  <span class="font-time tnum">{{ formatDate(p.payment_date ?? p.created_at) }}</span>
                </p>
              </div>
              <span class="text-[12px] font-semibold px-1.5 py-0.5 rounded-full bg-glass-2 text-ink-2">{{
                paymentStatusLabel(p.status)
              }}</span>
            </div>
          </div>
        </section>

        <!-- Historial de uso -->
        <section>
          <h3 class="block text-[12px] font-bold text-ink-2 tracking-[0.6px] uppercase mb-3">
            {{ t('planSettings.history') }}
          </h3>
          <p
            v-if="history.length === 0"
            class="text-[13px] text-ink-2"
          >
            {{ t('planSettings.noHistory') }}
          </p>
          <div
            v-else
            class="space-y-1.5"
          >
            <UsageLogCard
              v-for="entry in history"
              :key="entry.uuid"
              :entry="entry"
            />
          </div>
        </section>
      </template>

      <ChoosePlanModal
        v-if="activeTourUuid"
        :show="showChoosePlan"
        :tour-uuid="activeTourUuid"
        :current-plan-code="usage?.plan_code ?? null"
        @close="showChoosePlan = false; refreshAfterPlanChange()"
        @changed="refreshAfterPlanChange"
      />
    </div>
  </div>
</template>
