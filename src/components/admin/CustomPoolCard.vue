<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import type { CustomPool } from '@/composables/useAdminCustomPools'
import { customPoolBadge } from '@/utils/statusBadge'
import { formatPoolDate } from '@/utils/customPool'
import { formatMoney } from '@/utils/money'
import { copyText } from '@/utils/clipboard'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import { BTN_DANGER_CLASS, BTN_DANGER_GHOST_CLASS } from '@/components/ui/btnClasses'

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

const DISABLED = 'disabled:opacity-50 disabled:cursor-not-allowed'
</script>

<template>
  <div
    class="bg-bg-3 border border-line rounded px-3 py-2.5 space-y-2"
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
        <span class="font-time tnum">{{ formatMoney(pool.price, pool.currency, locale) }}</span>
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
      <BtnSecondary
        small
        type="button"
        :class="DISABLED"
        data-test="pool-copy"
        @click="copyLink"
      >
        {{ copied ? t('admin.pools.actions.copied') : t('admin.pools.actions.copyLink') }}
      </BtnSecondary>
      <span
        v-if="copyError"
        class="text-[12px] text-failed-fg"
      >{{ t('admin.pools.copyError') }}</span>
    </div>

    <div
      v-if="!confirmDeactivate"
      class="flex flex-wrap gap-1.5"
    >
      <BtnSecondary
        v-if="isPending && hasPrice"
        small
        type="button"
        :class="DISABLED"
        :disabled="busy"
        data-test="pool-request-payment"
        @click="emit('requestPayment')"
      >
        {{ t('admin.pools.actions.requestPayment') }}
      </BtnSecondary>
      <BtnSecondary
        v-if="isPending"
        small
        type="button"
        :class="DISABLED"
        :disabled="busy"
        data-test="pool-mark-paid"
        @click="emit('markPaid')"
      >
        {{ t('admin.pools.actions.markPaid') }}
      </BtnSecondary>
      <BtnSecondary
        v-if="pool.renewal_available"
        small
        type="button"
        :class="DISABLED"
        :disabled="busy"
        data-test="pool-renew"
        @click="emit('renew')"
      >
        {{ t('admin.pools.actions.renew') }}
      </BtnSecondary>
      <BtnSecondary
        v-if="pool.state !== 'cancelled'"
        small
        type="button"
        :class="DISABLED"
        :disabled="busy"
        data-test="pool-edit"
        @click="emit('edit')"
      >
        {{ t('admin.common.edit') }}
      </BtnSecondary>
      <BtnSecondary
        v-if="pool.state !== 'cancelled'"
        small
        type="button"
        :class="[DISABLED, BTN_DANGER_GHOST_CLASS]"
        :disabled="busy"
        data-test="pool-deactivate"
        @click="confirmDeactivate = true"
      >
        {{ t('admin.pools.actions.deactivate') }}
      </BtnSecondary>
      <BtnSecondary
        v-if="pool.state === 'cancelled'"
        small
        type="button"
        :class="DISABLED"
        :disabled="busy"
        data-test="pool-reactivate"
        @click="emit('reactivate')"
      >
        {{ t('admin.pools.actions.reactivate') }}
      </BtnSecondary>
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
          :class="BTN_DANGER_CLASS"
          data-test="pool-deactivate-confirm"
          @click="doDeactivate"
        >
          {{ t('admin.pools.actions.deactivate') }}
        </button>
        <BtnSecondary
          small
          type="button"
          :class="DISABLED"
          @click="confirmDeactivate = false"
        >
          {{ t('admin.common.cancel') }}
        </BtnSecondary>
      </div>
    </div>
  </div>
</template>
