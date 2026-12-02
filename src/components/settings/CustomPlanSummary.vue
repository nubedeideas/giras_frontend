<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import { BTN_PRIMARY_CLASS } from '@/components/ui/btnClasses'
import type { PoolSummary } from '@/composables/useAdminCustomPools'
import { useSubscription, type MyCustomPlan } from '@/composables/useSubscription'
import { customPoolBadge } from '@/utils/statusBadge'
import { daysUntil, formatPoolDate, isRenewalDue, nextPeriodEnd } from '@/utils/customPool'
import { customPoolErrorMessage } from '@/utils/customPoolErrors'

/**
 * Configuración › plan: bloque del plan Custom anual (anexo de pagos 2026-12-02, §4.3).
 *
 * - `summary`: el plan Custom de la gira activa (`usage.custom_pool`), o `null`.
 * - `mine`: el plan Custom del usuario como titular (`GET custom-plan/`), o `null`.
 *
 * Es titular si tiene plan propio y es el mismo que el de la gira (o no hay gira Custom). Solo el
 * titular renueva; el pago se hace en la pasarela desde el enlace (también llega por email).
 */
const props = defineProps<{ summary: PoolSummary | null; mine: MyCustomPlan | null }>()
const emit = defineEmits<{ renewed: [] }>()

const { t, locale } = useI18n()
const api = useSubscription()

const renewing = ref(false)
const renewError = ref('')
const paymentUrl = ref<string | null>(null)

const isOwner = computed(
  () => !!props.mine && (!props.summary || props.summary.uuid === props.mine.uuid)
)
const pool = computed<PoolSummary | MyCustomPlan | null>(() =>
  isOwner.value ? props.mine : props.summary
)
const untilDate = computed(() => formatPoolDate(pool.value?.valid_until, locale.value))
const daysLeft = computed(() => daysUntil(pool.value?.valid_until) ?? 0)

/** Renovación ya abierta del titular (`pending_payment` sin pagar, `scheduled` ya pagada). */
const openRenewal = computed(() => (isOwner.value ? props.mine?.open_renewal ?? null : null))

/**
 * Con precio 0 (catálogo Custom a 0: alta y renovación por transferencia, P4) no hay pago en la
 * app: en lugar del botón, «te contactaremos».
 */
const hasPrice = computed(() => Number(props.mine?.price ?? 0) > 0)

/**
 * Aviso de vencimiento: el titular solo lo ve si la renovación está disponible y no hay otra
 * abierta; quien no es titular, por fechas (30 días).
 */
const renewalDue = computed(() => {
  if (pool.value?.state !== 'active') return false
  if (isOwner.value) return !!props.mine?.renewal_available && !openRenewal.value
  return isRenewalDue(pool.value)
})

/** «Renovado hasta»: fin del periodo siguiente (12 meses tras el vigente). */
const renewedUntil = computed(() =>
  formatPoolDate(nextPeriodEnd(pool.value?.valid_until), locale.value)
)

/** Enlace recién pedido o, en un alta pendiente de pago, el que ya tenía el titular. */
const payLink = computed(
  () =>
    paymentUrl.value ??
    (isOwner.value && props.mine?.state === 'pending_payment' && !openRenewal.value
      ? props.mine.pending_payment_url
      : null) ??
    null
)

type OwnerAction = 'payRenewal' | 'pay' | 'renew' | null

/** Acción de pago del titular según el estado (sin enlace ya a mano). */
const ownerAction = computed<OwnerAction>(() => {
  if (!isOwner.value || payLink.value || !props.mine) return null
  if (openRenewal.value === 'pending_payment') return 'payRenewal'
  if (openRenewal.value === 'scheduled') return null
  if (props.mine.state === 'pending_payment') return 'pay'
  if (props.mine.renewal_available) return 'renew'
  return null
})

const ACTION_LABEL: Record<Exclude<OwnerAction, null>, string> = {
  payRenewal: 'customPlan.payRenewal',
  pay: 'customPlan.pay',
  renew: 'customPlan.renew',
}

async function renew() {
  renewing.value = true
  renewError.value = ''
  try {
    const r = await api.renewCustomPlan()
    paymentUrl.value = r.payment_url
    emit('renewed')
  } catch (e) {
    renewError.value = customPoolErrorMessage(e, t, t('customPlan.renewError'))
  } finally {
    renewing.value = false
  }
}
</script>

<template>
  <div
    class="bg-glass border border-line rounded-lg px-4 py-3.5 space-y-2.5"
    data-test="custom-plan-summary"
  >
    <div class="flex flex-wrap items-center gap-2">
      <p class="text-[15px] font-bold text-ink mr-auto">
        {{ t('customPlan.title') }}
      </p>
      <StatusBadge
        v-if="pool"
        :status="customPoolBadge(pool.state)"
        :label="t(`customPlan.state.${pool.state}`)"
        size="sm"
        data-test="custom-plan-state"
      />
    </div>

    <p
      v-if="!pool"
      class="text-[14px] bg-failed-bg text-failed-fg rounded-sm px-3 py-2"
      data-test="custom-plan-no-pool"
    >
      {{ t('customPlan.noPool') }}
    </p>

    <template v-else>
      <p
        class="text-[14px] text-ink"
        data-test="custom-plan-usage"
      >
        <span class="font-time tnum">{{
          t('customPlan.usage', { used: pool.notifications_used, limit: pool.total_notifications })
        }}</span>
      </p>
      <p
        v-if="pool.state !== 'pending_payment'"
        class="text-[13px] text-ink-2"
        data-test="custom-plan-valid-until"
      >
        <span class="font-time tnum">{{
          untilDate ? t('customPlan.validUntil', { date: untilDate }) : t('customPlan.noExpiry')
        }}</span>
      </p>
      <p
        v-if="isOwner && mine && mine.tours.length"
        class="text-[13px] text-ink-2"
        data-test="custom-plan-tours"
      >
        {{ t('customPlan.sharedTours', { tours: mine.tours.map((x) => x.name).join(', ') }) }}
      </p>

      <p
        v-if="pool.state === 'expired'"
        class="text-[14px] bg-failed-bg text-failed-fg rounded-sm px-3 py-2"
        role="alert"
        data-test="custom-plan-expired"
      >
        {{ t('customPlan.expired', { date: untilDate }) }}
      </p>
      <p
        v-else-if="pool.state === 'pending_payment'"
        class="text-[14px] bg-pending-bg text-pending-fg rounded-sm px-3 py-2"
        data-test="custom-plan-pending"
      >
        {{ t('customPlan.pendingPayment') }}
      </p>
      <p
        v-else-if="pool.state === 'cancelled'"
        class="text-[14px] bg-failed-bg text-failed-fg rounded-sm px-3 py-2"
        data-test="custom-plan-cancelled"
      >
        {{ t('customPlan.cancelled') }}
      </p>
      <p
        v-else-if="openRenewal === 'scheduled'"
        class="text-[14px] text-ink-2"
        data-test="custom-plan-renewed"
      >
        <span class="font-time tnum">{{ t('customPlan.renewedUntil', { date: renewedUntil }) }}</span>
      </p>
      <p
        v-else-if="openRenewal === 'pending_payment'"
        class="text-[14px] bg-pending-bg text-pending-fg rounded-sm px-3 py-2"
        data-test="custom-plan-renewal-pending"
      >
        {{ t('customPlan.renewalPending') }}
      </p>
      <p
        v-else-if="renewalDue"
        class="text-[14px] bg-pending-bg text-pending-fg rounded-sm px-3 py-2"
        data-test="custom-plan-renewal-due"
      >
        {{ t('customPlan.renewalDue', { days: daysLeft, date: untilDate }, daysLeft) }}
      </p>
    </template>

    <div
      v-if="isOwner"
      class="space-y-2"
    >
      <div
        v-if="payLink"
        class="space-y-2"
      >
        <p
          class="text-[14px] text-ink-2"
          data-test="custom-plan-link-sent"
        >
          {{ t('customPlan.paymentLinkSent') }}
        </p>
        <a
          :href="payLink"
          target="_blank"
          rel="noopener"
          :class="[BTN_PRIMARY_CLASS, 'no-underline']"
          data-test="custom-plan-pay"
        >
          {{ t('plan.goToPayment') }}
        </a>
      </div>
      <template v-else-if="ownerAction">
        <BtnPrimary
          v-if="hasPrice"
          type="button"
          :disabled="renewing"
          :data-test="`custom-plan-${ownerAction === 'renew' ? 'renew' : 'pay-now'}`"
          @click="renew"
        >
          {{ renewing ? t('customPlan.renewing') : t(ACTION_LABEL[ownerAction]) }}
        </BtnPrimary>
        <p
          v-else
          class="text-[14px] text-ink-2"
          data-test="custom-plan-contact"
        >
          {{ ownerAction === 'pay' ? t('customPlan.contactToActivate') : t('customPlan.contactToRenew') }}
        </p>
      </template>
      <p
        v-if="renewError"
        class="text-[13px] text-failed-fg"
        role="alert"
        data-test="custom-plan-renew-error"
      >
        {{ renewError }}
      </p>
    </div>
    <p
      v-else
      class="text-[13px] text-ink-2"
      data-test="custom-plan-only-owner"
    >
      {{ t('customPlan.onlyOwner') }}
    </p>
  </div>
</template>
