<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed, ref, watch } from 'vue'
import AppModal from '@/components/ui/AppModal.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import {
  useAdminSubscriptions,
  type Subscription,
  type PlanCode,
} from '@/composables/useAdminSubscriptions'
import type { PoolSummary } from '@/composables/useAdminCustomPools'
import { customPoolBadge } from '@/utils/statusBadge'
import { formatPoolDate } from '@/utils/customPool'
import { customPoolErrorMessage } from '@/utils/customPoolErrors'

/**
 * Cambio de plan de una gira desde el panel. Con Custom ya no hay reparto por gira (F6): se
 * enseña el plan anual del cliente (`custom_pool`), que comparten todas sus giras Custom.
 */
const { t, locale } = useI18n()
const props = defineProps<{ show: boolean; subscription: Subscription | null }>()
const emit = defineEmits<{ close: []; saved: [] }>()

const subsApi = useAdminSubscriptions()

const PLAN_CODES: PlanCode[] = ['free', 'starter', 'premium', 'custom']

const selectedPlan = ref<PlanCode>('free')
const saving = ref(false)
const error = ref('')
/** Suscripción tras el último cambio (su `custom_pool` es el resumen actualizado). */
const updated = ref<Subscription | null>(null)

watch(
  () => [props.show, props.subscription] as const,
  ([show, sub]) => {
    if (!show || !sub) return
    selectedPlan.value = sub.plan.code
    error.value = ''
    updated.value = null
  },
  { immediate: true }
)

const current = computed(() => updated.value ?? props.subscription)
const isCustom = computed(() => current.value?.plan.code === 'custom')
const pool = computed<PoolSummary | null>(() => current.value?.custom_pool ?? null)

const poolText = computed(() => {
  const p = pool.value
  if (!p) return ''
  const named = { used: p.notifications_used, total: p.total_notifications }
  return p.valid_until
    ? t('admin.changePlan.customSummary', {
        ...named,
        date: formatPoolDate(p.valid_until, locale.value),
      })
    : t('admin.changePlan.customSummaryNoExpiry', named)
})

async function submitChangePlan() {
  if (!props.subscription) return
  saving.value = true
  error.value = ''
  try {
    const r = await subsApi.changePlan(props.subscription.uuid, selectedPlan.value)
    updated.value = r.subscription ?? null
    emit('saved')
    // Con Custom se queda abierto para ver el plan anual del cliente.
    if (selectedPlan.value !== 'custom') emit('close')
  } catch (e) {
    error.value = customPoolErrorMessage(e, t, t('admin.changePlan.error'))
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
    <template v-if="subscription">
      <p class="text-base font-bold text-ink tracking-[-0.2px] mb-1">
        {{ t('admin.changePlan.title') }}
      </p>
      <p class="text-[13px] text-ink-4 mb-4">
        {{ subscription.tour_name }} · {{ subscription.user_email }}
      </p>

      <div class="space-y-3">
        <div>
          <label :class="labelClass">{{ t('admin.changePlan.plan') }}</label>
          <select
            v-model="selectedPlan"
            :class="inputClass"
          >
            <option
              v-for="code in PLAN_CODES"
              :key="code"
              :value="code"
            >
              {{ code }}
            </option>
          </select>
        </div>

        <p
          v-if="error"
          class="text-[13px] text-failed-fg"
        >
          {{ error }}
        </p>

        <div class="flex justify-end gap-2">
          <BtnSecondary
            small
            type="button"
            @click="emit('close')"
          >
            {{ t('admin.changePlan.close') }}
          </BtnSecondary>
          <BtnPrimary
            small
            type="button"
            class="disabled:opacity-50 disabled:cursor-not-allowed"
            :disabled="saving"
            @click="submitChangePlan"
          >
            {{ saving ? t('admin.common.saving') : t('admin.changePlan.submit') }}
          </BtnPrimary>
        </div>

        <!-- Plan Custom: cupo anual compartido del cliente (sin reparto por gira) -->
        <template v-if="isCustom && selectedPlan === 'custom'">
          <div class="h-px bg-line my-1" />
          <div
            v-if="pool"
            class="flex flex-wrap items-center gap-2"
            data-test="change-plan-custom-pool"
          >
            <StatusBadge
              :status="customPoolBadge(pool.state)"
              :label="t(`customPlan.state.${pool.state}`)"
              size="sm"
            />
            <p class="text-[13px] text-ink-2 font-time tnum">
              {{ poolText }}
            </p>
          </div>
          <div
            v-else
            class="space-y-1"
            data-test="change-plan-no-pool"
          >
            <p class="text-[13px] text-ink-2">
              {{ t('admin.changePlan.noCustomPool') }}
            </p>
            <RouterLink
              :to="{ path: '/admin', query: { tab: 'pools' } }"
              class="inline-flex items-center min-h-[44px] lg:min-h-0 text-[13px] text-olive hover:text-olive-strong font-medium"
              @click="emit('close')"
            >
              {{ t('admin.changePlan.goToPools') }}
            </RouterLink>
          </div>
        </template>
      </div>
    </template>
  </AppModal>
</template>
