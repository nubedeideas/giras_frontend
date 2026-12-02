<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed, ref, watch } from 'vue'
import AppModal from '@/components/ui/AppModal.vue'
import { useAdminPayments, type AdminPaymentListItem } from '@/composables/useAdminPayments'
import { providerLabel } from '@/utils/paymentProviders'
import { providerErrorMessage } from '@/utils/paymentProviderErrors'

const { t } = useI18n()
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
      <p class="text-[13px] text-ink-4 mb-4">
        {{ payment.user_email }} · {{ payment.amount }} {{ payment.currency }} · {{ payment.tour_name }}
      </p>

      <div class="bg-glass border border-line-acid rounded-lg px-3 py-2.5 mb-3">
        <p
          class="text-[13px] text-ink-2"
          data-test="refund-warning"
        >
          {{ warning }}
        </p>
      </div>

      <label class="block text-[12px] font-semibold text-ink-2 tracking-[0.5px] uppercase mb-1">{{ t('admin.refund.reason') }} *</label>
      <textarea
        v-model="reason"
        data-test="refund-reason"
        class="w-full bg-bg-3 border border-line rounded-lg px-3 py-2 text-[14px] text-ink outline-none focus:border-line-2 transition-colors"
        rows="3"
        :placeholder="t('admin.refund.reasonPlaceholder')"
        style="resize: vertical"
      />

      <p
        v-if="error"
        class="text-[13px] text-failed-fg mt-2"
      >
        {{ error }}
      </p>

      <div class="flex justify-end gap-2 pt-3">
        <button
          class="px-3.5 py-[7px] rounded-sm text-[13px] font-medium bg-glass border border-line text-ink-2 hover:bg-glass-hover cursor-pointer"
          @click="emit('close')"
        >
          {{ t('admin.common.cancel') }}
        </button>
        <button
          class="px-3.5 py-[7px] rounded-sm text-[13px] font-semibold cursor-pointer border-none disabled:opacity-50"
          style="background: var(--failed-bg); color: var(--failed-fg)"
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
