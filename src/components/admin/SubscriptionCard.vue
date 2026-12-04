<script setup lang="ts">
import StatusBadge from '@/components/ui/StatusBadge.vue'
import Pill from '@/components/ui/Pill.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import { BTN_DANGER_CLASS, BTN_DANGER_GHOST_CLASS } from '@/components/ui/btnClasses'
import { formatMoney } from '@/utils/money'
import type { BadgeStatus } from '@/utils/statusBadge'
import { useI18n } from 'vue-i18n'
import { computed, ref } from 'vue'
import { useAdminSubscriptions, type Subscription, type SubscriptionStatus } from '@/composables/useAdminSubscriptions'

const { t, te, locale } = useI18n()
const props = defineProps<{ subscription: Subscription }>()
const emit = defineEmits<{ refresh: []; changePlan: [] }>()

const api = useAdminSubscriptions()
const expanded = ref(false)
const loading = ref(false)
const error = ref('')
const showCancelConfirm = ref(false)
const cancelReason = ref('')
const detailsId = `subscription-${props.subscription.uuid}`

const planLabel = computed(() => {
  const key = `admin.plan.${props.subscription.plan.code}`
  return te(key) ? t(key) : props.subscription.plan.code
})

/**
 * `total_paid` llega sin moneda (suma de pagos `completed`): se formatea con la del plan, que es
 * la de sus cobros. El detalle de gira de F2 lo sustituye por importes con su moneda.
 */
const totalPaid = computed(() =>
  formatMoney(props.subscription.total_paid, props.subscription.plan.currency, locale.value)
)

const STATUS_BADGE: Record<SubscriptionStatus, BadgeStatus> = {
  pending: 'pending',
  active: 'sent',
  cancelled: 'off',
}

async function activate() {
  loading.value = true
  error.value = ''
  try {
    await api.activate(props.subscription.uuid)
    emit('refresh')
  } catch (e) {
    error.value = e instanceof Error ? e.message : t('admin.subscriptions.activateError')
  } finally {
    loading.value = false
  }
}

async function cancel() {
  loading.value = true
  error.value = ''
  try {
    await api.cancel(props.subscription.uuid, cancelReason.value.trim() || undefined)
    showCancelConfirm.value = false
    emit('refresh')
  } catch (e) {
    error.value = e instanceof Error ? e.message : t('admin.subscriptions.cancelError')
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="bg-bg-3 border border-line rounded overflow-hidden">
    <button
      type="button"
      class="w-full flex flex-wrap items-center gap-x-3 gap-y-1.5 px-3 py-2.5 min-h-[44px] text-left border-none bg-transparent cursor-pointer hover:bg-glass-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-olive"
      :aria-expanded="expanded"
      :aria-controls="detailsId"
      @click="expanded = !expanded"
    >
      <Pill
        variant="n"
        class="flex-shrink-0"
        data-test="subscription-plan"
      >
        {{ planLabel }}
      </Pill>
      <div class="flex-1 min-w-[160px]">
        <p class="text-[14px] font-medium text-ink truncate">
          {{ subscription.tour_name }}
        </p>
        <p class="text-[12px] text-ink-2 truncate">
          {{ subscription.user_email }}
        </p>
      </div>
      <div class="flex items-center gap-3 flex-shrink-0 ml-auto">
        <div class="text-right">
          <p class="text-[13px] text-ink-2 font-time tnum">
            {{
              t('admin.subscriptions.remaining', {
                n:
                  subscription.remaining_notifications === -1
                    ? '∞'
                    : subscription.remaining_notifications,
              })
            }}
          </p>
          <p class="text-[12px] text-ink-2 font-time tnum">
            {{ t('admin.subscriptions.used', { pct: subscription.usage_percentage }) }}
          </p>
        </div>
        <StatusBadge
          :status="STATUS_BADGE[subscription.status]"
          :label="t(`admin.subscriptionStatus.${subscription.status}`)"
          size="sm"
        />
        <svg
          class="text-ink-2 transition-transform"
          :class="expanded ? 'rotate-180' : 'rotate-0'"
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
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </div>
    </button>

    <div
      v-if="expanded"
      :id="detailsId"
      class="border-t border-line px-3 py-2.5 space-y-2"
    >
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-[13px] text-ink-2">
        <p>
          {{ t('admin.subscriptions.notificationsUsed') }}
          <span class="font-time tnum">{{ subscription.notifications_used }}</span>
        </p>
        <p>
          {{ t('admin.subscriptions.showsLabel') }}
          <span class="font-time tnum">{{ subscription.shows_used }}/{{ subscription.shows_limit }}</span>
        </p>
        <p>
          {{ t('admin.subscriptions.paymentsLabel') }}
          <span class="font-time tnum">{{ subscription.payments_count }}</span>
        </p>
        <p data-test="subscription-total-paid">
          {{ t('admin.subscriptions.totalPaidLabel') }}
          <span class="font-time tnum">{{ totalPaid }}</span>
          <span
            class="block text-[12px] text-ink-3"
            data-test="subscription-total-paid-note"
          >{{ t('admin.subscriptions.totalPaidNote') }}</span>
        </p>
      </div>

      <p
        v-if="error"
        class="text-[13px] text-failed-fg"
        role="alert"
      >
        {{ error }}
      </p>

      <div class="flex flex-wrap gap-1.5">
        <BtnSecondary
          small
          type="button"
          @click="emit('changePlan')"
        >
          {{ t('admin.subscriptions.changePlan') }}
        </BtnSecondary>
        <BtnSecondary
          v-if="subscription.status === 'pending'"
          small
          type="button"
          class="disabled:opacity-50 disabled:cursor-not-allowed"
          :disabled="loading"
          @click="activate"
        >
          {{ t('admin.subscriptions.activate') }}
        </BtnSecondary>
        <BtnSecondary
          v-if="subscription.status === 'active' && !showCancelConfirm"
          small
          type="button"
          :class="BTN_DANGER_GHOST_CLASS"
          @click="showCancelConfirm = true"
        >
          {{ t('admin.subscriptions.cancel') }}
        </BtnSecondary>
      </div>

      <div
        v-if="showCancelConfirm"
        class="space-y-1.5"
      >
        <input
          v-model="cancelReason"
          :placeholder="t('admin.subscriptions.reasonPlaceholder')"
          :aria-label="t('admin.subscriptions.reasonPlaceholder')"
          class="w-full bg-bg-3 border border-line rounded-sm px-3 py-2 min-h-[44px] lg:min-h-0 text-[13px] text-ink outline-none focus-visible:border-olive focus-visible:ring-2 focus-visible:ring-olive"
        >
        <div class="flex gap-1.5">
          <button
            type="button"
            :class="BTN_DANGER_CLASS"
            :disabled="loading"
            @click="cancel"
          >
            {{ loading ? '…' : t('admin.subscriptions.confirmCancel') }}
          </button>
          <BtnSecondary
            small
            type="button"
            @click="showCancelConfirm = false"
          >
            {{ t('admin.common.cancel') }}
          </BtnSecondary>
        </div>
      </div>
    </div>
  </div>
</template>
