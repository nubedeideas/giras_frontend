<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import type { ReminderPlanUsage } from '@/composables/useReminderSettings'
import type { DaySheetEstimate } from '@/utils/daySheetEstimate'
import { longDate } from '@/utils/crewPortal'

/** «Qué se va a enviar» del day sheet (spec 2026-11-30-day-sheet-destinatarios §4.3). */
const props = defineProps<{
  estimate: DaySheetEstimate
  /** `null`: gira sin suscripción, sin barra de cupo. */
  plan: ReminderPlanUsage | null
  /**
   * Última noche (YYYY-MM-DD). `null` si ahora no se envía nada (gira sin noches restantes o
   * `schedule.runs=false`): en vez de «Cada noche…» se dice que no se envía.
   */
  to: string | null
  /** Algún admin recibe WhatsApp: el aviso de cupo dice «ni siquiera el tuyo». */
  adminsGetWhatsapp: boolean
}>()

const { t, locale } = useI18n()

const cost = computed(() =>
  new Intl.NumberFormat(locale.value === 'en' ? 'en-GB' : 'es-ES', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(props.estimate.costUsd)
)

const toLabel = computed(() => (props.to ? longDate(props.to, locale.value) : ''))

const limited = computed(() => !!props.plan && !props.plan.is_unlimited)

const percentage = computed(() => {
  const plan = props.plan
  if (!plan || plan.is_unlimited || plan.limit <= 0) return 0
  return Math.min(100, Math.round((plan.used / plan.limit) * 100))
})

// Clases completas en cada rama (Tailwind no ve clases construidas).
const barClass = computed(() => {
  if (percentage.value >= 100) return 'bg-failed-fg'
  if (percentage.value >= 80) return 'bg-pending-fg'
  return 'bg-acid'
})

const overQuotaText = computed(() => {
  const nights = props.estimate.nightsCovered ?? 0
  const suffix = props.adminsGetWhatsapp ? '' : 'NoAdmin'
  if (nights === 0) return t(`tourHub.crew.daySheetRecipients.estimate.noQuota${suffix}`)
  return t(
    `tourHub.crew.daySheetRecipients.estimate.overQuota${suffix}`,
    { remaining: props.plan?.remaining ?? 0, nights },
    nights
  )
})

/** Hay WhatsApp por noche pero alguna noche no lleva actividades: esa noche solo sale el email. */
const emailOnlyDays = computed(
  () =>
    !!props.to &&
    props.estimate.perNight.whatsapp > 0 &&
    props.estimate.whatsappNights < props.estimate.nights
)

const emailsLabel = computed(() =>
  t(
    'tourHub.crew.daySheetRecipients.estimate.emails',
    { n: props.estimate.perNight.email },
    props.estimate.perNight.email
  )
)
</script>

<template>
  <div
    class="bg-glass border border-line rounded-lg px-4 py-3.5"
    data-testid="dsr-estimate"
  >
    <p class="text-[12px] font-bold text-ink-2 tracking-[0.6px] uppercase mb-2">
      {{ t('tourHub.crew.daySheetRecipients.estimate.title') }}
    </p>
    <p
      class="text-[15px] text-ink leading-snug"
      data-testid="dsr-estimate-body"
    >
      <template v-if="to">
        {{
          t('tourHub.crew.daySheetRecipients.estimate.body', {
            emails: emailsLabel,
            whatsapp: estimate.perNight.whatsapp,
            to: toLabel,
            total: estimate.total.whatsapp,
            cost,
          })
        }}
      </template>
      <template v-else>
        {{ t('tourHub.crew.daySheetRecipients.estimate.none') }}
      </template>
    </p>
    <p
      v-if="to"
      class="text-[12px] text-ink-2 mt-1"
    >
      {{ t('tourHub.crew.daySheetRecipients.estimate.approx') }}
    </p>
    <p
      v-if="emailOnlyDays"
      class="text-[12px] text-ink-2 mt-1"
      data-testid="dsr-email-only-days"
    >
      {{ t('tourHub.crew.daySheetRecipients.estimate.emailOnlyDays') }}
    </p>

    <!-- Cupo del plan -->
    <div
      v-if="plan"
      class="mt-3"
    >
      <p
        v-if="plan.is_unlimited"
        class="text-[13px] text-ink-2"
        data-testid="dsr-quota-unlimited"
      >
        {{ t('tourHub.crew.daySheetRecipients.estimate.unlimited') }}
      </p>
      <template v-else>
        <div class="flex items-center justify-between text-[13px] text-ink-2 mb-1">
          <span data-testid="dsr-quota-text">{{
            t('tourHub.crew.daySheetRecipients.estimate.quota', {
              used: plan.used,
              limit: plan.limit,
            })
          }}</span>
          <span class="font-time tnum">{{ percentage }} %</span>
        </div>
        <div
          class="h-1.5 rounded-full bg-glass-2 overflow-hidden"
          role="progressbar"
          :aria-valuenow="percentage"
          aria-valuemin="0"
          aria-valuemax="100"
        >
          <div
            class="h-full rounded-full transition-all"
            :class="barClass"
            :style="{ width: `${percentage}%` }"
            data-testid="dsr-quota-bar"
          />
        </div>
      </template>
    </div>

    <div
      v-if="limited && !estimate.fitsQuota"
      class="mt-3 flex flex-col items-start gap-1.5"
      data-testid="dsr-over-quota"
    >
      <StatusBadge
        status="failed"
        size="sm"
        :label="t('tourHub.crew.daySheetRecipients.estimate.quotaBadge')"
      />
      <p class="text-[13px] text-ink-2 leading-relaxed">
        {{ overQuotaText }}
      </p>
    </div>
  </div>
</template>
