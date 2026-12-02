<script setup lang="ts">
import StatusBadge from '@/components/ui/StatusBadge.vue'
import type { BadgeStatus } from '@/utils/statusBadge'
import { useI18n } from 'vue-i18n'
import { DateTime } from 'luxon'
import { ref, watch } from 'vue'
import {
  useAdminPayments,
  type AdminPaymentListItem,
  type PaymentDetail,
} from '@/composables/useAdminPayments'
import { providerLabel } from '@/utils/paymentProviders'

const { t, te, locale } = useI18n()
const props = defineProps<{ payment: AdminPaymentListItem }>()
const emit = defineEmits<{ refund: [] }>()

const api = useAdminPayments()
const expanded = ref(false)
const detail = ref<PaymentDetail | null>(null)
const loading = ref(false)

const STATUS_BADGE: Record<string, BadgeStatus> = {
  completed: 'sent',
  pending: 'pending',
  failed: 'failed',
  refunded: 'off',
  cancelled: 'off',
}
function statusLabel(s: string) {
  const key = `admin.paymentStatus.${s}`
  return te(key) ? t(key) : s
}

function statusBadge(s: string): BadgeStatus {
  return STATUS_BADGE[s] ?? 'off'
}

function formatDate(iso: string | null) {
  if (!iso) return '—'
  return DateTime.fromISO(iso)
    .setLocale(locale.value)
    .toLocaleString({ day: '2-digit', month: 'short', year: 'numeric' })
}

/** Reembolso pedido y aún sin confirmar: no se puede pedir otro (409 `refund_in_progress`). */
function refundRequested(p: { status: string; refund_requested_at: string | null }) {
  return p.status === 'completed' && !!p.refund_requested_at
}

// Tras reembolsar, la lista se recarga con otro estado: el detalle cargado ya no vale.
watch(
  () => [props.payment.status, props.payment.refund_requested_at],
  () => {
    detailRequest++
    detail.value = null
    loading.value = false
    if (expanded.value) void loadDetail()
  }
)

let detailRequest = 0

async function loadDetail() {
  const id = ++detailRequest
  loading.value = true
  try {
    const data = await api.get(props.payment.uuid)
    if (id === detailRequest) detail.value = data
  } catch (e) {
    console.error('[PaymentCard] detalle del pago', e)
    if (id === detailRequest) detail.value = null
  } finally {
    if (id === detailRequest) loading.value = false
  }
}

watch(expanded, (val) => {
  if (val && !detail.value) void loadDetail()
})
</script>

<template>
  <div class="bg-glass border border-line rounded-xl overflow-hidden">
    <button
      class="w-full flex items-center gap-3 px-3 py-2.5 text-left border-none bg-transparent cursor-pointer hover:bg-glass-hover transition-colors"
      @click="expanded = !expanded"
    >
      <div class="flex-1 min-w-0">
        <p class="text-[14px] font-medium text-ink truncate">
          {{ payment.user_email }}
        </p>
        <p class="text-[12px] text-ink-4 truncate">
          <span
            v-if="payment.kind === 'custom_pool'"
            class="text-ink-2"
            data-test="payment-kind"
          >{{ t('admin.payments.kind.custom_pool') }}</span>
          <template v-else>
            {{ payment.tour_name }}
          </template>
          · <span class="font-time tnum">{{ formatDate(payment.payment_date ?? payment.created_at) }}</span>
          · <span
            class="text-ink-2"
            data-test="payment-provider"
          >{{ providerLabel(payment.provider, t) }}</span>
        </p>
      </div>
      <StatusBadge
        v-if="payment.is_test"
        class="flex-shrink-0"
        status="pending"
        :label="t('admin.payments.testBadge')"
        size="sm"
        data-test="payment-test-badge"
      />
      <StatusBadge
        v-if="refundRequested(payment)"
        class="flex-shrink-0"
        status="scheduled"
        :label="t('admin.payments.refundRequested')"
        size="sm"
        data-test="payment-refund-requested"
      />
      <p class="text-[14px] font-semibold text-ink flex-shrink-0">
        {{ payment.amount }} {{ payment.currency }}
      </p>
      <StatusBadge
        class="flex-shrink-0 capitalize"
        :status="statusBadge(payment.status)"
        :label="statusLabel(payment.status)"
        size="sm"
      />
      <svg
        class="flex-shrink-0 text-ink-4 transition-transform"
        :class="expanded ? 'rotate-180' : ''"
        width="10"
        height="10"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <polyline points="6 9 12 15 18 9" />
      </svg>
    </button>

    <div
      v-if="expanded"
      class="border-t border-line px-3 py-2.5 space-y-1.5"
    >
      <div
        v-if="loading"
        class="flex justify-center py-2"
      >
        <svg
          class="animate-spin text-ink-4"
          width="14"
          height="14"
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
      <template v-else-if="detail">
        <p class="text-[13px] text-ink-3">
          {{ detail.user_full_name }}
        </p>
        <p
          v-if="detail.subscription_plan"
          class="text-[13px] text-ink-3"
        >
          {{ t('admin.payments.plan', { plan: detail.subscription_plan }) }}
        </p>
        <p
          v-if="detail.authorization_code"
          class="text-[13px] text-ink-4"
        >
          {{ t('admin.payments.authCode', { code: detail.authorization_code }) }}
        </p>
        <p
          v-if="detail.notes"
          class="text-[13px] text-ink-4"
        >
          {{ detail.notes }}
        </p>

        <button
          v-if="payment.status === 'completed' && !refundRequested(payment) && !refundRequested(detail)"
          class="mt-1.5 px-2.5 py-1 min-h-[44px] lg:min-h-0 rounded-lg text-[13px] font-medium bg-glass border border-line text-ink-4 hover:text-failed-fg hover:border-failed-fg cursor-pointer transition-colors"
          data-test="payment-refund"
          @click="emit('refund')"
        >
          {{ t('admin.payments.refund') }}
        </button>
      </template>
    </div>
  </div>
</template>
