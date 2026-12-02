<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppModal from '@/components/ui/AppModal.vue'
import {
  useAdminCustomPools,
  type CustomPool,
  type RenewCustomPoolPayload,
  type RenewCustomPoolResponse,
} from '@/composables/useAdminCustomPools'
import { customPoolErrorMessage } from '@/utils/customPoolErrors'

/**
 * Renovación del plan Custom de un cliente desde el panel: crea el periodo siguiente pendiente de
 * pago con las condiciones del último (editables) y, si se marca, envía ya el enlace por email.
 * El cupo no usado no se arrastra.
 */
const props = defineProps<{ show: boolean; pool: CustomPool | null }>()
const emit = defineEmits<{
  close: []
  renewed: [result: RenewCustomPoolResponse]
  /** El backend puede haber creado la renovación aunque falle el enlace (502): recargar. */
  failed: []
}>()

const { t } = useI18n()
const api = useAdminCustomPools()

const CURRENCIES = ['EUR', 'USD'] as const

const total = ref(1)
const price = ref('0.00')
const currency = ref('EUR')
const sendLink = ref(true)
const saving = ref(false)
const error = ref('')

watch(
  () => [props.show, props.pool] as const,
  ([show, pool]) => {
    if (!show || !pool) return
    total.value = pool.total_notifications
    price.value = pool.price
    currency.value = pool.currency
    // Precio 0 (catálogo Custom a 0): no hay pago en la plataforma, se activa por transferencia.
    sendLink.value = Number(pool.price) > 0
    error.value = ''
  },
  { immediate: true }
)

/** Sin precio no se puede pedir un cobro: la casilla del enlace queda apagada. */
const hasPrice = computed(() => Number(price.value) > 0)
watch(hasPrice, (v) => {
  if (!v) sendLink.value = false
})

const canSubmit = computed(() => {
  const n = Number(price.value)
  return (
    !saving.value &&
    Number.isInteger(total.value) &&
    total.value >= 1 &&
    price.value.trim() !== '' &&
    Number.isFinite(n) &&
    n >= 0
  )
})

async function submit() {
  const pool = props.pool
  if (!pool || !canSubmit.value) return
  saving.value = true
  error.value = ''
  const body: RenewCustomPoolPayload = { send_payment_link: hasPrice.value && sendLink.value }
  if (total.value !== pool.total_notifications) body.total_notifications = total.value
  if (Number(price.value) !== Number(pool.price)) body.price = price.value.trim()
  if (currency.value !== pool.currency) body.currency = currency.value
  try {
    const result = await api.renew(pool.uuid, body)
    emit('renewed', result)
    emit('close')
  } catch (e) {
    error.value = customPoolErrorMessage(e, t, t('admin.common.saveError'), { fieldMessage: true })
    emit('failed')
  } finally {
    saving.value = false
  }
}

const inputClass =
  'w-full bg-bg-3 border border-line rounded-lg px-3 py-2 min-h-[44px] lg:min-h-0 text-[14px] text-ink outline-none focus:border-olive'
const labelClass = 'block text-[12px] font-semibold text-ink-2 tracking-[0.5px] uppercase mb-1'
</script>

<template>
  <AppModal
    :show="show"
    @close="emit('close')"
  >
    <p class="text-base font-bold text-ink tracking-[-0.2px] mb-1">
      {{ t('admin.pools.renewForm.title') }}
    </p>
    <p class="text-[13px] text-ink-2 mb-4">
      {{ pool?.user_email }}
    </p>
    <div class="space-y-3">
      <p class="text-[14px] text-ink-2">
        {{ t('admin.pools.renewForm.help') }}
      </p>
      <div>
        <label
          for="renew-total"
          :class="labelClass"
        >{{ t('admin.poolForm.totalNotifications') }}</label>
        <input
          id="renew-total"
          v-model.number="total"
          type="number"
          min="1"
          step="1"
          :class="inputClass"
          data-test="renew-total"
        >
      </div>
      <div class="grid grid-cols-2 gap-2">
        <div>
          <label
            for="renew-price"
            :class="labelClass"
          >{{ t('admin.poolForm.price') }}</label>
          <input
            id="renew-price"
            v-model="price"
            inputmode="decimal"
            :class="inputClass"
            data-test="renew-price"
          >
        </div>
        <div>
          <label
            for="renew-currency"
            :class="labelClass"
          >{{ t('admin.poolForm.currency') }}</label>
          <select
            id="renew-currency"
            v-model="currency"
            :class="inputClass"
          >
            <option
              v-for="c in CURRENCIES"
              :key="c"
              :value="c"
            >
              {{ c }}
            </option>
          </select>
        </div>
      </div>
      <label class="flex items-center gap-2 min-h-[44px] lg:min-h-0">
        <input
          v-model="sendLink"
          type="checkbox"
          class="cursor-pointer disabled:cursor-not-allowed"
          :disabled="!hasPrice"
          data-test="renew-send-link"
        >
        <span class="text-[14px] text-ink-2">{{ t('admin.pools.renewForm.sendLink') }}</span>
      </label>
      <p
        v-if="!hasPrice"
        class="text-[13px] text-ink-2"
        data-test="renew-no-price"
      >
        {{ t('admin.pools.renewForm.noPrice') }}
      </p>
      <p
        v-if="error"
        class="text-[13px] text-failed-fg"
        data-test="renew-error"
      >
        {{ error }}
      </p>
      <div class="flex justify-end gap-2 pt-1">
        <button
          type="button"
          class="px-3.5 py-[7px] min-h-[44px] lg:min-h-0 rounded-sm text-[13px] font-medium bg-glass border border-line text-ink-2 hover:bg-glass-hover cursor-pointer"
          @click="emit('close')"
        >
          {{ t('admin.common.cancel') }}
        </button>
        <button
          type="button"
          class="px-3.5 py-[7px] min-h-[44px] lg:min-h-0 rounded-sm text-[13px] font-bold bg-acid text-ink cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          :disabled="!canSubmit"
          data-test="renew-submit"
          @click="submit"
        >
          {{ saving ? t('admin.common.saving') : t('admin.pools.actions.renew') }}
        </button>
      </div>
    </div>
  </AppModal>
</template>
