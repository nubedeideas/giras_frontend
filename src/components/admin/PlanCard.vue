<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ref } from 'vue'
import { useAdminPlans, type Plan } from '@/composables/useAdminPlans'
import { formatMoney } from '@/utils/money'
import Pill from '@/components/ui/Pill.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import { BTN_DANGER_CLASS, BTN_DANGER_GHOST_CLASS } from '@/components/ui/btnClasses'

const { t, te, locale } = useI18n()

/** Nombre del código de plan (`admin.plan.*`); uno desconocido se muestra tal cual. */
function planLabel(code: string): string {
  const key = `admin.plan.${code}`
  return te(key) ? t(key) : code
}
const props = defineProps<{ plan: Plan }>()
const emit = defineEmits<{ edit: []; deleted: [] }>()

const api = useAdminPlans()
const showDeleteConfirm = ref(false)
const deleting = ref(false)
const error = ref('')

async function doDelete() {
  deleting.value = true
  error.value = ''
  try {
    await api.remove(props.plan.uuid)
    emit('deleted')
  } catch (e) {
    error.value = e instanceof Error ? e.message : t('admin.common.deleteError')
    showDeleteConfirm.value = false
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <div
    class="bg-bg-3 border border-line rounded px-3 py-2.5"
    data-test="plan-card"
  >
    <div class="flex flex-wrap items-center gap-3">
      <div class="flex-1 min-w-[200px]">
        <div class="flex flex-wrap items-center gap-2">
          <p class="text-[14px] font-semibold text-ink truncate">
            {{ plan.name }}
          </p>
          <Pill
            variant="n"
            data-test="plan-card-code"
          >
            {{ planLabel(plan.code) }}
          </Pill>
          <StatusBadge
            v-if="plan.is_default"
            status="sent"
            :label="t('admin.common.default')"
            size="sm"
          />
          <StatusBadge
            v-if="!plan.is_active"
            status="off"
            :label="t('admin.common.inactive')"
            size="sm"
          />
        </div>
        <p class="text-[12px] text-ink-2 mt-0.5">
          {{
            plan.is_unlimited_notifications
              ? t('admin.plans.unlimitedNotifications')
              : t('admin.plans.notifications', { n: plan.notification_limit })
          }}
          ·
          {{
            plan.is_unlimited_shows
              ? t('admin.plans.unlimitedShows')
              : t('admin.plans.shows', { n: plan.max_shows })
          }}
          ·
          <span
            class="font-time tnum"
            data-test="plan-card-price"
          >{{ formatMoney(plan.price, plan.currency, locale) }}{{
            t(`plan.billingPeriod.${plan.billing_period === 'year' ? 'year' : 'tour'}`)
          }}</span>
        </p>
        <p
          v-if="plan.code === 'custom'"
          class="text-[12px] text-ink-2 mt-0.5"
          data-test="plan-card-custom-hint"
        >
          {{ t('admin.plans.custom.cardHint') }}
        </p>
      </div>
      <div class="flex gap-1.5 flex-shrink-0">
        <BtnSecondary
          small
          type="button"
          @click="emit('edit')"
        >
          {{ t('admin.common.edit') }}
        </BtnSecondary>
        <BtnSecondary
          v-if="!showDeleteConfirm"
          small
          type="button"
          :class="BTN_DANGER_GHOST_CLASS"
          @click="showDeleteConfirm = true; error = ''"
        >
          {{ t('admin.common.delete') }}
        </BtnSecondary>
      </div>
    </div>

    <p
      v-if="error"
      class="mt-2 text-[13px] text-failed-fg"
      role="alert"
    >
      {{ error }}
    </p>

    <div
      v-if="showDeleteConfirm"
      class="mt-2 pt-2 border-t border-line space-y-1.5"
    >
      <p class="text-[13px] text-ink-2">
        {{ t('admin.plans.deleteWarning') }}
      </p>
      <div class="flex gap-1.5">
        <button
          type="button"
          :class="BTN_DANGER_CLASS"
          :disabled="deleting"
          @click="doDelete"
        >
          {{ deleting ? '…' : t('admin.plans.deleteAnyway') }}
        </button>
        <BtnSecondary
          small
          type="button"
          @click="showDeleteConfirm = false"
        >
          {{ t('admin.common.cancel') }}
        </BtnSecondary>
      </div>
    </div>
  </div>
</template>
