<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed, ref, watch } from 'vue'
import AppModal from '@/components/ui/AppModal.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import { useAdminPlans, type Plan } from '@/composables/useAdminPlans'
import type { PlanCode } from '@/composables/useAdminSubscriptions'
import { customPoolErrorMessage } from '@/utils/customPoolErrors'

const { t } = useI18n()
const props = defineProps<{ show: boolean; plan: Plan | null }>()
const emit = defineEmits<{ close: []; saved: [] }>()

const api = useAdminPlans()
const PLAN_CODES: PlanCode[] = ['free', 'starter', 'premium', 'custom']

const code = ref<PlanCode>('free')
const name = ref('')
const description = ref('')
const notificationLimit = ref(0)
const maxShows = ref(0)
const price = ref('')
const currency = ref('EUR')
// Monedas que admiten los procesadores (Viva solo EUR; Stripe EUR y USD).
const CURRENCIES = ['EUR', 'USD'] as const
const isActive = ref(true)
const isDefault = ref(false)
const displayOrder = ref(0)
const saving = ref(false)
const error = ref('')

const isEdit = computed(() => !!props.plan)
/** Custom: pago anual por cliente; cupo de catálogo = valor por defecto de cada cliente. */
const isCustom = computed(() => (props.plan?.code ?? code.value) === 'custom')
const billingPeriod = computed(() => (isCustom.value ? 'year' : 'tour'))
/** Con precio, Custom necesita cupo (P2: nunca ilimitado); el backend responde `custom_limit_required`. */
const customLimitMissing = computed(
  () => isCustom.value && Number(price.value) > 0 && notificationLimit.value < 1
)

watch(
  () => [props.show, props.plan] as const,
  ([show, p]) => {
    if (!show) return
    code.value = p?.code ?? 'free'
    name.value = p?.name ?? ''
    description.value = p?.description ?? ''
    notificationLimit.value = p?.notification_limit ?? 0
    maxShows.value = p?.max_shows ?? 0
    price.value = p?.price ?? '0.00'
    currency.value = p?.currency ?? 'EUR'
    isActive.value = p?.is_active ?? true
    isDefault.value = p?.is_default ?? false
    displayOrder.value = p?.display_order ?? 0
    error.value = ''
  },
  { immediate: true },
)

async function submit() {
  if (customLimitMissing.value) {
    error.value = t('admin.plans.errors.customLimitRequired')
    return
  }
  saving.value = true
  error.value = ''
  try {
    const payload = {
      name: name.value.trim(),
      description: description.value.trim(),
      notification_limit: notificationLimit.value,
      max_shows: maxShows.value,
      price: price.value,
      currency: currency.value,
      is_active: isActive.value,
      is_default: isDefault.value,
      display_order: displayOrder.value,
    }
    if (isEdit.value && props.plan) {
      await api.update(props.plan.uuid, payload)
    } else {
      await api.create({ code: code.value, ...payload })
    }
    emit('saved')
    emit('close')
  } catch (e) {
    error.value = customPoolErrorMessage(e, t, t('admin.common.saveError'))
  } finally {
    saving.value = false
  }
}

const inputClass =
  'w-full bg-bg-3 border border-line rounded-sm px-3 py-2 min-h-[44px] lg:min-h-0 text-[14px] text-ink outline-none transition-colors focus-visible:border-olive focus-visible:ring-2 focus-visible:ring-olive'
const labelClass = 'block text-[12px] font-semibold text-ink-2 tracking-[0.5px] uppercase mb-1'
</script>

<template>
  <AppModal
    :show="show"
    @close="emit('close')"
  >
    <p class="text-base font-bold text-ink tracking-[-0.2px] mb-1">
      {{ isEdit ? t('admin.planForm.editTitle') : t('admin.planForm.newTitle') }}
    </p>
    <p
      v-if="isEdit && plan"
      class="text-[13px] text-ink-2 mb-4 uppercase tracking-[0.4px]"
    >
      {{ plan.code }}
    </p>
    <p
      v-else
      class="text-[13px] text-ink-4 mb-4"
    >
      {{ t('admin.planForm.codeHint') }}
    </p>

    <div class="space-y-3">
      <div v-if="!isEdit">
        <label :class="labelClass">{{ t('admin.planForm.code') }}</label>
        <select
          v-model="code"
          :class="inputClass"
        >
          <option
            v-for="c in PLAN_CODES"
            :key="c"
            :value="c"
          >
            {{ c }}
          </option>
        </select>
      </div>
      <div>
        <label :class="labelClass">{{ t('admin.planForm.name') }}</label>
        <input
          v-model="name"
          :class="inputClass"
        >
      </div>
      <div>
        <label :class="labelClass">{{ t('admin.planForm.description') }}</label>
        <textarea
          v-model="description"
          class="resize-y"
          :class="inputClass"
          rows="2"
        />
      </div>
      <p
        class="text-[13px] text-ink-2"
        data-test="plan-form-billing-period"
      >
        {{ t(`admin.plans.billingPeriod.${billingPeriod}`) }}
      </p>
      <p
        v-if="isCustom"
        class="text-[13px] text-ink-2 bg-glass border border-line rounded-lg px-3 py-2"
        data-test="plan-form-custom-help"
      >
        {{ t('admin.plans.custom.help') }}
      </p>
      <div class="grid grid-cols-2 gap-2">
        <div>
          <label
            :class="labelClass"
            data-test="plan-form-limit-label"
          >{{ isCustom ? t('admin.plans.custom.limitLabel') : t('admin.planForm.notificationLimit') }}</label>
          <input
            v-model.number="notificationLimit"
            type="number"
            min="0"
            :class="inputClass"
          >
        </div>
        <div>
          <label
            :class="labelClass"
            data-test="plan-form-shows-label"
          >{{ isCustom ? t('admin.plans.custom.showsLabel') : t('admin.planForm.showsLimit') }}</label>
          <input
            v-model.number="maxShows"
            type="number"
            min="0"
            :class="inputClass"
          >
        </div>
      </div>
      <div class="grid grid-cols-2 gap-2">
        <div>
          <label
            :class="labelClass"
            data-test="plan-form-price-label"
          >{{ isCustom ? t('admin.plans.custom.priceLabel') : t('admin.planForm.price') }}</label>
          <input
            v-model="price"
            :class="inputClass"
          >
        </div>
        <div>
          <label :class="labelClass">{{ t('admin.planForm.currency') }}</label>
          <select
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
      <div>
        <label :class="labelClass">{{ t('admin.planForm.displayOrder') }}</label>
        <input
          v-model.number="displayOrder"
          type="number"
          :class="inputClass"
        >
      </div>
      <label class="flex items-center gap-2 cursor-pointer">
        <input
          v-model="isActive"
          type="checkbox"
          class="cursor-pointer"
        >
        <span class="text-[14px] text-ink-2">{{ t('admin.planForm.active') }}</span>
      </label>
      <label class="flex items-center gap-2 cursor-pointer">
        <input
          v-model="isDefault"
          type="checkbox"
          class="cursor-pointer"
        >
        <span class="text-[14px] text-ink-2">{{ t('admin.planForm.default') }}</span>
      </label>

      <p
        v-if="error"
        class="text-[13px] text-failed-fg"
      >
        {{ error }}
      </p>

      <div class="flex justify-end gap-2 pt-1">
        <BtnSecondary
          small
          type="button"
          @click="emit('close')"
        >
          {{ t('admin.common.cancel') }}
        </BtnSecondary>
        <BtnPrimary
          small
          type="button"
          class="disabled:opacity-50 disabled:cursor-not-allowed"
          :disabled="saving"
          @click="submit"
        >
          {{ saving ? t('admin.common.saving') : t('admin.common.save') }}
        </BtnPrimary>
      </div>
    </div>
  </AppModal>
</template>
