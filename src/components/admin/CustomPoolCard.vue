<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import type { CustomPool } from '@/composables/useAdminCustomPools'
import { customPoolBadge } from '@/utils/statusBadge'
import { formatPoolDate } from '@/utils/customPool'
import { formatMoney } from '@/utils/money'
import { copyText } from '@/utils/clipboard'

/**
 * Un periodo del plan Custom anual de un cliente (anexo de pagos 2026-12-02, §4.2): estado,
 * vigencia, uso del cupo compartido, precio y giras. Las acciones dependen del estado; la tarjeta
 * solo emite, la pestaña llama a la API.
 */
const props = defineProps<{ pool: CustomPool; busy?: boolean }>()
const emit = defineEmits<{
  edit: []
  requestPayment: []
  markPaid: []
  renew: []
  deactivate: []
  reactivate: []
}>()

const { t, locale } = useI18n()

const confirmDeactivate = ref(false)
const copied = ref(false)
const copyError = ref(false)

const period = computed(() => {
  const p = props.pool
  if (!p.activated_at) return null
  if (!p.valid_until) return t('admin.pools.noExpiry')
  const until = formatPoolDate(p.valid_until, locale.value)
  const from = formatPoolDate(p.valid_from, locale.value)
  return from ? t('admin.pools.period', { from, until }) : t('admin.pools.until', { until })
})

const usagePct = computed(() => {
  const total = props.pool.total_notifications
  if (!total) return 0
  return Math.max(0, Math.min(100, (props.pool.notifications_used / total) * 100))
})

const isPending = computed(() => props.pool.state === 'pending_payment')
/** Precio 0 (catálogo Custom a 0): sin cobro en la plataforma, solo «Marcar como pagado». */
const hasPrice = computed(() => Number(props.pool.price) > 0)
const pendingUrl = computed(() =>
  props.pool.last_payment?.status === 'pending' ? props.pool.last_payment.payment_url : null
)

async function copyLink() {
  if (!pendingUrl.value) return
  copyError.value = false
  try {
    await copyText(pendingUrl.value)
    copied.value = true
    setTimeout(() => (copied.value = false), 2000)
  } catch {
    copyError.value = true
  }
}

function doDeactivate() {
  confirmDeactivate.value = false
  emit('deactivate')
}

const actionClass =
  'px-2.5 py-1 min-h-[44px] lg:min-h-0 rounded-lg text-[13px] font-medium bg-glass border border-line text-ink-2 hover:bg-glass-hover cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive'
</script>

<template>
  <div
    class="bg-glass border border-line rounded-xl px-3 py-2.5 space-y-2"
    data-test="pool-card"
    :data-state="pool.state"
  >
    <div class="flex flex-wrap items-center gap-2">
      <p class="text-[14px] font-semibold text-ink truncate min-w-0 flex-1">
        {{ pool.user_email }}
      </p>
      <StatusBadge
        class="flex-shrink-0"
        :status="customPoolBadge(pool.state)"
        :label="t(`customPlan.state.${pool.state}`)"
        size="sm"
        data-test="pool-state"
      />
    </div>

    <div class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-2">
      <span
        v-if="period"
        class="font-time tnum"
        data-test="pool-period"
      >{{ period }}</span>
      <span data-test="pool-price">
        {{ t('admin.pools.price') }}:
        <span class="tnum">{{ formatMoney(pool.price, pool.currency, locale) }}</span>
      </span>
    </div>

    <div>
      <div class="flex items-center justify-between text-[12px] text-ink-2 mb-1">
        <span data-test="pool-usage">
          <span class="font-time tnum">{{
            t('admin.pools.usage', { used: pool.notifications_used, total: pool.total_notifications })
          }}</span>
          WhatsApp
        </span>
      </div>
      <div class="h-1.5 rounded-full bg-bg-4 overflow-hidden">
        <div
          class="h-full rounded-full"
          :class="usagePct >= 100 ? 'bg-failed-fg' : usagePct >= 80 ? 'bg-pending-fg' : 'bg-olive'"
          :style="{ width: `${usagePct}%` }"
        />
      </div>
    </div>

    <p
      v-if="pool.tours.length"
      class="text-[12px] text-ink-2"
      data-test="pool-tours"
    >
      {{ t('admin.pools.tours') }}: {{ pool.tours.map((x) => x.name).join(', ') }}
    </p>
    <p
      v-if="pool.activation_note"
      class="text-[12px] text-ink-2"
    >
      {{ pool.activation_note }}
    </p>
    <p
      v-if="pool.notes"
      class="text-[12px] text-ink-2"
    >
      {{ pool.notes }}
    </p>

    <div
      v-if="pendingUrl"
      class="flex flex-wrap items-center gap-2"
    >
      <a
        :href="pendingUrl"
        target="_blank"
        rel="noopener"
        class="text-[13px] text-olive hover:text-olive-strong underline truncate max-w-full"
        data-test="pool-payment-url"
      >{{ pendingUrl }}</a>
      <button
        type="button"
        :class="actionClass"
        data-test="pool-copy"
        @click="copyLink"
      >
        {{ copied ? t('admin.pools.actions.copied') : t('admin.pools.actions.copyLink') }}
      </button>
      <span
        v-if="copyError"
        class="text-[12px] text-failed-fg"
      >{{ t('admin.pools.copyError') }}</span>
    </div>

    <div
      v-if="!confirmDeactivate"
      class="flex flex-wrap gap-1.5"
    >
      <button
        v-if="isPending && hasPrice"
        type="button"
        :class="actionClass"
        :disabled="busy"
        data-test="pool-request-payment"
        @click="emit('requestPayment')"
      >
        {{ t('admin.pools.actions.requestPayment') }}
      </button>
      <button
        v-if="isPending"
        type="button"
        :class="actionClass"
        :disabled="busy"
        data-test="pool-mark-paid"
        @click="emit('markPaid')"
      >
        {{ t('admin.pools.actions.markPaid') }}
      </button>
      <button
        v-if="pool.renewal_available"
        type="button"
        :class="actionClass"
        :disabled="busy"
        data-test="pool-renew"
        @click="emit('renew')"
      >
        {{ t('admin.pools.actions.renew') }}
      </button>
      <button
        v-if="pool.state !== 'cancelled'"
        type="button"
        :class="actionClass"
        :disabled="busy"
        data-test="pool-edit"
        @click="emit('edit')"
      >
        {{ t('admin.common.edit') }}
      </button>
      <button
        v-if="pool.state !== 'cancelled'"
        type="button"
        :class="actionClass"
        :disabled="busy"
        data-test="pool-deactivate"
        @click="confirmDeactivate = true"
      >
        {{ t('admin.pools.actions.deactivate') }}
      </button>
      <button
        v-if="pool.state === 'cancelled'"
        type="button"
        :class="actionClass"
        :disabled="busy"
        data-test="pool-reactivate"
        @click="emit('reactivate')"
      >
        {{ t('admin.pools.actions.reactivate') }}
      </button>
    </div>
    <div
      v-else
      class="pt-1 space-y-1.5"
    >
      <p class="text-[13px] text-ink-2">
        {{ t('admin.pools.deactivateConfirm') }}
      </p>
      <div class="flex gap-1.5">
        <button
          type="button"
          class="px-2.5 py-1 min-h-[44px] lg:min-h-0 rounded-lg text-[13px] font-semibold cursor-pointer border-none bg-failed-bg text-failed-fg"
          data-test="pool-deactivate-confirm"
          @click="doDeactivate"
        >
          {{ t('admin.pools.actions.deactivate') }}
        </button>
        <button
          type="button"
          :class="actionClass"
          @click="confirmDeactivate = false"
        >
          {{ t('admin.common.cancel') }}
        </button>
      </div>
    </div>
  </div>
</template>
