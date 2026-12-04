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
import { formatMoney } from '@/utils/money'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import AdminState from '@/components/admin/AdminState.vue'
import { BTN_DANGER_GHOST_CLASS } from '@/components/ui/btnClasses'

const { t, te, locale } = useI18n()
const props = defineProps<{ payment: AdminPaymentListItem }>()
const emit = defineEmits<{ refund: [] }>()

const api = useAdminPayments()
const expanded = ref(false)
const detail = ref<PaymentDetail | null>(null)
const loading = ref(false)
const detailError = ref('')
const detailsId = `payment-${props.payment.uuid}`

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
    detailError.value = ''
    loading.value = false
    if (expanded.value) void loadDetail()
  }
)

let detailRequest = 0

async function loadDetail() {
  const id = ++detailRequest
  loading.value = true
  detailError.value = ''
  try {
    const data = await api.get(props.payment.uuid)
    if (id === detailRequest) detail.value = data
  } catch (e) {
    if (id !== detailRequest) return
    detail.value = null
    detailError.value = t('admin.common.loadError', {
      error: e instanceof Error && e.message ? e.message : String(e),
    })
  } finally {
    if (id === detailRequest) loading.value = false
  }
}

watch(expanded, (val) => {
  if (val && !detail.value && !loading.value) void loadDetail()
})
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
      <div class="flex-1 min-w-[180px]">
        <p class="text-[14px] font-medium text-ink truncate">
          {{ payment.user_email }}
        </p>
        <p class="text-[12px] text-ink-2 truncate">
          <span
            v-if="payment.kind === 'custom_pool'"
            data-test="payment-kind"
          >{{ t('admin.payments.kind.custom_pool') }}</span>
          <template v-else>
            {{ payment.tour_name }}
          </template>
          · <span class="font-time tnum">{{ formatDate(payment.payment_date ?? payment.created_at) }}</span>
          · <span data-test="payment-provider">{{ providerLabel(payment.provider, t) }}</span>
        </p>
      </div>
      <div class="flex items-center gap-2 flex-shrink-0 ml-auto">
        <StatusBadge
          v-if="payment.is_test"
          status="pending"
          :label="t('admin.payments.testBadge')"
          size="sm"
          data-test="payment-test-badge"
        />
        <StatusBadge
          v-if="refundRequested(payment)"
          status="scheduled"
          :label="t('admin.payments.refundRequested')"
          size="sm"
          data-test="payment-refund-requested"
        />
        <p
          class="text-[14px] font-semibold text-ink font-time tnum"
          data-test="payment-amount"
        >
          {{ formatMoney(payment.amount, payment.currency, locale) }}
        </p>
        <StatusBadge
          :status="statusBadge(payment.status)"
          :label="statusLabel(payment.status)"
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
      class="border-t border-line px-3 py-2.5 space-y-1.5"
    >
      <AdminState
        :loading="loading"
        :error="detailError"
        :skeleton-rows="2"
        @retry="loadDetail"
      >
        <template v-if="detail">
          <p class="text-[13px] text-ink-2">
            {{ detail.user_full_name }}
          </p>
          <p
            v-if="detail.subscription_plan"
            class="text-[13px] text-ink-2"
          >
            {{ t('admin.payments.plan', { plan: detail.subscription_plan }) }}
          </p>
          <p
            v-if="detail.authorization_code"
            class="text-[13px] text-ink-2"
          >
            {{ t('admin.payments.authCode', { code: detail.authorization_code }) }}
          </p>
          <p
            v-if="detail.notes"
            class="text-[13px] text-ink-2"
          >
            {{ detail.notes }}
          </p>

          <BtnSecondary
            v-if="payment.status === 'completed' && !refundRequested(payment) && !refundRequested(detail)"
            small
            type="button"
            class="mt-1.5"
            :class="BTN_DANGER_GHOST_CLASS"
            data-test="payment-refund"
            @click="emit('refund')"
          >
            {{ t('admin.payments.refund') }}
          </BtnSecondary>
        </template>
      </AdminState>
    </div>
  </div>
</template>
