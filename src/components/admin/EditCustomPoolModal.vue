<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ref, computed, watch } from 'vue'
import AppModal from '@/components/ui/AppModal.vue'
import {
  useAdminCustomPools,
  type CustomPool,
  type UpdateCustomPoolPayload,
} from '@/composables/useAdminCustomPools'
import { useAdminUsers, type UserSearchResult } from '@/composables/useAdminUsers'
import { useAdminPlans } from '@/composables/useAdminPlans'
import { customPoolErrorMessage } from '@/utils/customPoolErrors'
import { poolDateFromInput, poolDateInputValue } from '@/utils/customPool'

/**
 * Alta y edición de un periodo del plan Custom de un cliente (anexo de pagos 2026-12-02, §4.2).
 * El alta precarga precio y cupo del catálogo Custom (pestaña Planes) y envía el uuid del cliente;
 * el cupo es de WhatsApp al año compartido entre sus giras (≥ 1, sin ilimitado). Los shows son por
 * gira (catálogo): aquí no hay campo de shows. «Vence el» solo en un periodo ya activado.
 */
const { t } = useI18n()
const props = defineProps<{ show: boolean; pool: CustomPool | null }>()
const emit = defineEmits<{ close: []; saved: [] }>()

const api = useAdminCustomPools()
const usersApi = useAdminUsers()
const plansApi = useAdminPlans()

// Monedas que admiten los procesadores (Viva solo EUR; Stripe EUR y USD).
const CURRENCIES = ['EUR', 'USD'] as const

const selectedUser = ref<UserSearchResult | null>(null)
const userQuery = ref('')
const userResults = ref<UserSearchResult[]>([])
const searchingUsers = ref(false)
const totalNotifications = ref(1)
const price = ref('0.00')
const currency = ref('EUR')
const notes = ref('')
const validUntil = ref('')
const saving = ref(false)
const error = ref('')

const isEdit = computed(() => !!props.pool)
const isActivated = computed(() => !!props.pool?.activated_at)

let catalogRequest = 0

async function preloadCatalog() {
  const id = ++catalogRequest
  try {
    const data = await plansApi.list({ code: 'custom' })
    if (id !== catalogRequest || isEdit.value) return
    const plan = data.results.find((p) => p.code === 'custom')
    if (!plan) return
    if (plan.notification_limit > 0) totalNotifications.value = plan.notification_limit
    price.value = plan.price
    currency.value = plan.currency
  } catch (e) {
    // Sin catálogo el admin rellena a mano.
    console.error('[EditCustomPoolModal] catálogo Custom', e)
  }
}

watch(
  () => [props.show, props.pool] as const,
  ([show, pool]) => {
    if (!show) return
    selectedUser.value = null
    userQuery.value = ''
    userResults.value = []
    totalNotifications.value = pool?.total_notifications ?? 1
    price.value = pool?.price ?? '0.00'
    currency.value = pool?.currency ?? 'EUR'
    notes.value = pool?.notes ?? ''
    validUntil.value = poolDateInputValue(pool?.valid_until)
    error.value = ''
    if (!pool) void preloadCatalog()
  },
  { immediate: true }
)

let userDebounce: ReturnType<typeof setTimeout>
watch(userQuery, (q: string) => {
  clearTimeout(userDebounce)
  if (!q.trim()) {
    userResults.value = []
    return
  }
  userDebounce = setTimeout(async () => {
    searchingUsers.value = true
    try {
      userResults.value = await usersApi.search(q)
    } catch (e) {
      console.error('[EditCustomPoolModal] búsqueda de usuarios', e)
      userResults.value = []
    } finally {
      searchingUsers.value = false
    }
  }, 300)
})

function selectUser(u: UserSearchResult) {
  selectedUser.value = u
  userQuery.value = ''
  userResults.value = []
}

const limitValid = computed(
  () => Number.isInteger(totalNotifications.value) && totalNotifications.value >= 1
)
const priceValid = computed(() => {
  const n = Number(price.value)
  return price.value.trim() !== '' && Number.isFinite(n) && n >= 0
})
const canSubmit = computed(
  () => !saving.value && limitValid.value && priceValid.value && (isEdit.value || !!selectedUser.value)
)

/** Solo los campos que cambian (cambiar el precio con un pago en curso da 409). */
function editPayload(pool: CustomPool): UpdateCustomPoolPayload {
  const payload: UpdateCustomPoolPayload = {}
  if (totalNotifications.value !== pool.total_notifications) {
    payload.total_notifications = totalNotifications.value
  }
  if (Number(price.value) !== Number(pool.price)) payload.price = price.value.trim()
  if (currency.value !== pool.currency) payload.currency = currency.value
  if (notes.value.trim() !== (pool.notes ?? '')) payload.notes = notes.value.trim()
  if (isActivated.value && validUntil.value !== poolDateInputValue(pool.valid_until)) {
    const iso = poolDateFromInput(validUntil.value, pool.valid_until)
    if (iso) payload.valid_until = iso
  }
  return payload
}

async function submit() {
  if (!canSubmit.value) return
  saving.value = true
  error.value = ''
  try {
    if (props.pool) {
      const payload = editPayload(props.pool)
      if (Object.keys(payload).length) await api.update(props.pool.uuid, payload)
    } else if (selectedUser.value) {
      await api.create({
        user: selectedUser.value.uuid,
        total_notifications: totalNotifications.value,
        price: price.value.trim(),
        currency: currency.value,
        notes: notes.value.trim() || undefined,
      })
    }
    emit('saved')
    emit('close')
  } catch (e) {
    error.value = customPoolErrorMessage(e, t, t('admin.common.saveError'), { fieldMessage: true })
  } finally {
    saving.value = false
  }
}

const inputClass =
  'w-full bg-bg-3 border border-line rounded-lg px-3 py-2 min-h-[44px] lg:min-h-0 text-[14px] text-ink outline-none focus:border-olive transition-colors'
const labelClass = 'block text-[12px] font-semibold text-ink-2 tracking-[0.5px] uppercase mb-1'
</script>

<template>
  <AppModal
    :show="show"
    @close="emit('close')"
  >
    <p class="text-base font-bold text-ink tracking-[-0.2px] mb-1">
      {{ isEdit ? t('admin.poolForm.editTitle') : t('admin.poolForm.newTitle') }}
    </p>
    <p class="text-[13px] text-ink-2 mb-4">
      {{ isEdit ? pool?.user_email : t('admin.poolForm.hint') }}
    </p>

    <div class="space-y-3">
      <div v-if="!isEdit">
        <label :class="labelClass">{{ t('admin.poolForm.client') }}</label>

        <div
          v-if="selectedUser"
          class="flex items-center justify-between bg-bg-3 border border-line-acid rounded-lg px-3 py-2"
          data-test="pool-form-selected-user"
        >
          <div class="min-w-0">
            <p class="text-[14px] text-ink truncate">
              {{ selectedUser.full_name || selectedUser.email }}
            </p>
            <p class="text-[12px] text-ink-2 truncate">
              {{ selectedUser.email }}
            </p>
          </div>
          <button
            type="button"
            class="text-[12px] text-ink-2 hover:text-ink cursor-pointer border-none bg-transparent flex-shrink-0 min-h-[44px] lg:min-h-0"
            @click="selectedUser = null"
          >
            {{ t('admin.poolForm.change') }}
          </button>
        </div>

        <div
          v-else
          class="relative"
        >
          <input
            v-model="userQuery"
            :class="inputClass"
            :placeholder="t('admin.poolForm.searchPlaceholder')"
            data-test="pool-form-user-search"
          >
          <div
            v-if="userQuery.trim() && (searchingUsers || userResults.length > 0)"
            class="absolute top-full left-0 right-0 mt-1 bg-bg-3 border border-line rounded-lg z-10 py-1 shadow-lg max-h-40 overflow-y-auto"
          >
            <p
              v-if="searchingUsers"
              class="px-3 py-1.5 text-[13px] text-ink-2"
            >
              {{ t('admin.poolForm.searching') }}
            </p>
            <template v-else>
              <button
                v-for="u in userResults"
                :key="u.uuid"
                type="button"
                class="w-full flex flex-col items-start px-3 py-1.5 min-h-[44px] lg:min-h-0 hover:bg-glass cursor-pointer transition-colors border-none bg-transparent text-left"
                data-test="pool-form-user-option"
                @click="selectUser(u)"
              >
                <span class="text-[14px] text-ink">{{ u.full_name || u.email }}</span>
                <span class="text-[12px] text-ink-2">{{ u.email }}</span>
              </button>
            </template>
          </div>
          <p
            v-else-if="userQuery.trim() && !searchingUsers"
            class="text-[13px] text-ink-2 mt-1"
          >
            {{ t('admin.common.noResults') }}
          </p>
        </div>
      </div>

      <div>
        <label
          for="pool-form-total"
          :class="labelClass"
        >{{ t('admin.poolForm.totalNotifications') }}</label>
        <input
          id="pool-form-total"
          v-model.number="totalNotifications"
          type="number"
          min="1"
          step="1"
          :class="inputClass"
          data-test="pool-form-total"
        >
        <p
          v-if="!limitValid"
          class="text-[12px] text-failed-fg mt-1"
        >
          {{ t('admin.poolForm.limitMin') }}
        </p>
      </div>

      <div class="grid grid-cols-2 gap-2">
        <div>
          <label
            for="pool-form-price"
            :class="labelClass"
          >{{ t('admin.poolForm.price') }}</label>
          <input
            id="pool-form-price"
            v-model="price"
            inputmode="decimal"
            :class="inputClass"
            data-test="pool-form-price"
          >
        </div>
        <div>
          <label
            for="pool-form-currency"
            :class="labelClass"
          >{{ t('admin.poolForm.currency') }}</label>
          <select
            id="pool-form-currency"
            v-model="currency"
            :class="inputClass"
            data-test="pool-form-currency"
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

      <div v-if="isActivated">
        <label
          for="pool-form-valid-until"
          :class="labelClass"
        >{{ t('admin.pools.validUntil') }}</label>
        <input
          id="pool-form-valid-until"
          v-model="validUntil"
          type="date"
          :class="[inputClass, 'font-time tnum']"
          data-test="pool-form-valid-until"
        >
      </div>

      <div>
        <label
          for="pool-form-notes"
          :class="labelClass"
        >{{ t('admin.poolForm.notes') }}</label>
        <textarea
          id="pool-form-notes"
          v-model="notes"
          :class="inputClass"
          rows="2"
          style="resize: vertical"
        />
      </div>

      <p
        v-if="error"
        class="text-[13px] text-failed-fg"
        data-test="pool-form-error"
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
          data-test="pool-form-submit"
          @click="submit"
        >
          {{ saving ? t('admin.common.saving') : t('admin.common.save') }}
        </button>
      </div>
    </div>
  </AppModal>
</template>
