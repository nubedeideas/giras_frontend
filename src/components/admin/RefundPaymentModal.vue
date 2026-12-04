<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed, ref, watch } from 'vue'
import AppModal from '@/components/ui/AppModal.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import { BTN_DANGER_CLASS } from '@/components/ui/btnClasses'
import { formatMoney } from '@/utils/money'
import { useAdminPayments, type AdminPaymentListItem } from '@/composables/useAdminPayments'
import { providerLabel } from '@/utils/paymentProviders'
import { providerErrorMessage } from '@/utils/paymentProviderErrors'

const { t, locale } = useI18n()
const props = defineProps<{ show: boolean; payment: AdminPaymentListItem | null }>()
const emit = defineEmits<{ close: []; refunded: [] }>()

const api = useAdminPayments()
const reason = ref('')
const saving = ref(false)
const error = ref('')

/** Cobry confirma el reembolso más tarde por webhook; Stripe y Viva lo ejecutan al momento. */
const warning = computed(() => {
  if (!props.payment) return ''
  const provider = providerLabel(props.payment.provider, t)
  return props.payment.provider === 'cobry'
    ? t('admin.refund.warningAsync', { provider })
    : t('admin.refund.warningImmediate', { provider })
})

watch(
  () => props.show,
  (v) => {
    if (v) {
      reason.value = ''
      error.value = ''
    }
  },
)

async function submit() {
  if (!props.payment || !reason.value.trim()) return
  saving.value = true
  error.value = ''
  try {
    await api.refund(props.payment.uuid, reason.value.trim())
    emit('refunded')
    emit('close')
  } catch (e) {
    error.value = providerErrorMessage(e, t, props.payment?.provider, t('admin.refund.error'))
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AppModal
    :show="show"
    @close="emit('close')"
  >
    <template v-if="payment">
      <p class="text-base font-bold text-ink tracking-[-0.2px] mb-1">
        {{ t('admin.refund.title') }}
      </p>
      <p class="text-[13px] text-ink-2 mb-4">
        {{ payment.user_email }} ·
        <span class="font-time tnum">{{ formatMoney(payment.amount, payment.currency, locale) }}</span>
        <template v-if="payment.tour_name">
          · {{ payment.tour_name }}
        </template>
      </p>

      <div class="bg-glass border border-line-acid rounded-lg px-3 py-2.5 mb-3">
        <p
          class="text-[13px] text-ink-2"
          data-test="refund-warning"
        >
          {{ warning }}
        </p>
      </div>

      <label
        for="refund-reason"
        class="block text-[12px] font-semibold text-ink-2 tracking-[0.5px] uppercase mb-1"
      >{{ t('admin.refund.reason') }} *</label>
      <textarea
        id="refund-reason"
        v-model="reason"
        data-test="refund-reason"
        class="w-full resize-y bg-bg-3 border border-line rounded-sm px-3 py-2 text-[14px] text-ink outline-none focus-visible:border-olive focus-visible:ring-2 focus-visible:ring-olive transition-colors"
        rows="3"
        :placeholder="t('admin.refund.reasonPlaceholder')"
      />

      <p
        v-if="error"
        class="text-[13px] text-failed-fg mt-2"
        role="alert"
      >
        {{ error }}
      </p>

      <div class="flex justify-end gap-2 pt-3">
        <BtnSecondary
          small
          type="button"
          @click="emit('close')"
        >
          {{ t('admin.common.cancel') }}
        </BtnSecondary>
        <button
          type="button"
          :class="BTN_DANGER_CLASS"
          :disabled="saving || !reason.trim()"
          data-test="refund-submit"
          @click="submit"
        >
          {{ saving ? t('admin.refund.requesting') : t('admin.refund.submit') }}
        </button>
      </div>
    </template>
  </AppModal>
</template>
