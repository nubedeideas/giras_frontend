<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import GlassBlock from '@/components/ui/GlassBlock.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import Pill from '@/components/ui/Pill.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import { BTN_DANGER_CLASS, BTN_DANGER_GHOST_CLASS } from '@/components/ui/btnClasses'
import {
  useAdminSubscriptions,
  type Subscription,
  type SubscriptionStatus,
} from '@/composables/useAdminSubscriptions'
import { formatMoney } from '@/utils/money'
import type { BadgeStatus } from '@/utils/statusBadge'

/**
 * Bloque «Plan» del detalle de gira del admin: plan, estado de la suscripción, pagos y total
 * pagado con moneda; Cambiar plan / Activar / Cancelar siguen llamando a
 * `/api/admin/subscriptions/{uuid}/...` (lógica que vivía en `SubscriptionCard`).
 */
const props = defineProps<{ subscription: Subscription | null }>()
const emit = defineEmits<{ changed: []; changePlan: [] }>()

const { t, te, locale } = useI18n()
const api = useAdminSubscriptions()

const busy = ref(false)
const error = ref('')
const showCancelConfirm = ref(false)
const cancelReason = ref('')

watch(
  () => props.subscription?.uuid,
  () => {
    busy.value = false
    error.value = ''
    showCancelConfirm.value = false
    cancelReason.value = ''
  }
)

const STATUS_BADGE: Record<SubscriptionStatus, BadgeStatus> = {
  pending: 'pending',
  active: 'sent',
  cancelled: 'off',
}

const planLabel = computed(() => {
  const plan = props.subscription?.plan
  if (!plan) return ''
  const key = `admin.plan.${plan.code}`
  return te(key) ? t(key) : plan.name
})

/** `total_paid` es la suma de pagos `completed`, en la moneda del plan (la de sus cobros). */
const totalPaid = computed(() => {
  const s = props.subscription
  return s ? formatMoney(s.total_paid, s.plan.currency, locale.value) : ''
})

async function activate() {
  const s = props.subscription
  if (!s || busy.value) return
  busy.value = true
  error.value = ''
  try {
    await api.activate(s.uuid)
    emit('changed')
  } catch (e) {
    error.value =
      e instanceof Error && e.message ? e.message : t('admin.subscriptions.activateError')
  } finally {
    busy.value = false
  }
}

async function cancel() {
  const s = props.subscription
  if (!s || busy.value) return
  busy.value = true
  error.value = ''
  try {
    await api.cancel(s.uuid, cancelReason.value.trim() || undefined)
    showCancelConfirm.value = false
    emit('changed')
  } catch (e) {
    error.value = e instanceof Error && e.message ? e.message : t('admin.subscriptions.cancelError')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <GlassBlock
    :title="t('admin.tours.detail.plan')"
    data-testid="admin-tour-plan-block"
  >
    <p
      v-if="!subscription"
      class="text-[14px] text-ink-2"
    >
      {{ t('admin.tours.noSubscription') }}
    </p>
    <template v-else>
      <div class="flex flex-wrap items-center gap-2 mb-2">
        <Pill variant="n">
          {{ planLabel }}
        </Pill>
        <StatusBadge
          :status="STATUS_BADGE[subscription.status]"
          :label="t(`admin.subscriptionStatus.${subscription.status}`)"
          size="sm"
        />
      </div>
      <dl class="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[13px]">
        <dt class="text-ink-2">
          {{ t('admin.subscriptions.showsLabel') }}
        </dt>
        <dd class="text-ink font-time tnum">
          {{ subscription.shows_used }}/{{ subscription.shows_limit || '∞' }}
        </dd>
        <dt class="text-ink-2">
          {{ t('admin.subscriptions.paymentsLabel') }}
        </dt>
        <dd class="text-ink font-time tnum">
          {{ subscription.payments_count }}
        </dd>
        <dt class="text-ink-2">
          {{ t('admin.subscriptions.totalPaidLabel') }}
        </dt>
        <dd
          class="text-ink font-time tnum"
          data-testid="admin-tour-total-paid"
        >
          {{ totalPaid }}
        </dd>
      </dl>
      <p class="mt-1 text-[12px] text-ink-3">
        {{ t('admin.subscriptions.totalPaidNote') }}
      </p>

      <p
        v-if="error"
        class="mt-2 text-[13px] text-failed-fg"
        role="alert"
      >
        {{ error }}
      </p>

      <div class="mt-3 flex flex-wrap gap-1.5">
        <BtnSecondary
          small
          type="button"
          data-testid="admin-tour-change-plan"
          @click="emit('changePlan')"
        >
          {{ t('admin.subscriptions.changePlan') }}
        </BtnSecondary>
        <BtnSecondary
          v-if="subscription.status === 'pending'"
          small
          type="button"
          class="disabled:opacity-50 disabled:cursor-not-allowed"
          :disabled="busy"
          @click="activate"
        >
          {{ t('admin.subscriptions.activate') }}
        </BtnSecondary>
        <BtnSecondary
          v-if="subscription.status === 'active' && !showCancelConfirm"
          small
          type="button"
          :class="BTN_DANGER_GHOST_CLASS"
          @click="showCancelConfirm = true"
        >
          {{ t('admin.subscriptions.cancel') }}
        </BtnSecondary>
      </div>

      <div
        v-if="showCancelConfirm"
        class="mt-2 space-y-1.5"
      >
        <input
          v-model="cancelReason"
          :placeholder="t('admin.subscriptions.reasonPlaceholder')"
          :aria-label="t('admin.subscriptions.reasonPlaceholder')"
          class="w-full bg-bg-3 border border-line rounded-sm px-3 py-2 min-h-[44px] lg:min-h-0 text-[13px] text-ink outline-none focus-visible:border-olive focus-visible:ring-2 focus-visible:ring-olive"
        >
        <div class="flex flex-wrap gap-1.5">
          <button
            type="button"
            :class="BTN_DANGER_CLASS"
            :disabled="busy"
            @click="cancel"
          >
            {{ busy ? '…' : t('admin.subscriptions.confirmCancel') }}
          </button>
          <BtnSecondary
            small
            type="button"
            @click="showCancelConfirm = false"
          >
            {{ t('admin.common.cancel') }}
          </BtnSecondary>
        </div>
      </div>
    </template>
  </GlassBlock>
</template>
