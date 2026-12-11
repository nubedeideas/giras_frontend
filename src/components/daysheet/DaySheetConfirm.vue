<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { DateTime } from 'luxon'
import type { ConfirmUiState, DayActivity } from '@/composables/useDaySheet'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import { BTN_PRIMARY_BASE } from '@/components/ui/btnClasses'
import { clockLabel } from '@/utils/clock'

/**
 * Confirmación de una actividad en el day sheet (plantillas v2, §4.2):
 * - Crew (`activity.confirmation`): «Confirmar» si está pendiente (enviando, error con
 *   «Reintentar», 409 «No hay ningún aviso pendiente de confirmar», 404 «ya no está en tu
 *   agenda») y «Confirmado» con la hora
 *   en la zona de la actividad cuando ya lo está.
 * - TM (`activity.confirmation_summary`): chip «X/Y confirmados» (personas, no mensajes).
 * Con `null` o ausente no pinta nada.
 */
const props = defineProps<{
  activity: Pick<DayActivity, 'uuid' | 'timezone' | 'confirmation' | 'confirmation_summary'>
  state?: ConfirmUiState
}>()
const emit = defineEmits<{ confirm: [uuid: string] }>()

const { t } = useI18n()

const state = computed<ConfirmUiState>(() => props.state ?? 'idle')
const confirmation = computed(() => props.activity.confirmation ?? null)
const summary = computed(() => props.activity.confirmation_summary ?? null)

/** «09:30H» de `confirmed_at` (UTC) en la zona de la actividad; '' si falta o no es válida. */
const confirmedTime = computed(() => {
  const iso = confirmation.value?.confirmed_at
  if (!iso) return ''
  const dt = DateTime.fromISO(iso, { zone: 'utc' })
  if (!dt.isValid) return ''
  const zoned = dt.setZone(props.activity.timezone || 'UTC')
  return clockLabel((zoned.isValid ? zoned : dt).toISO())
})

const allConfirmed = computed(
  () => !!summary.value && summary.value.total > 0 && summary.value.confirmed >= summary.value.total
)
</script>

<template>
  <!-- TM: recuento -->
  <div
    v-if="summary"
    class="mt-2"
    data-testid="day-confirm-summary"
  >
    <StatusBadge
      :status="allConfirmed ? 'sent' : 'pending'"
      :label="t('confirmations.badge', { confirmed: summary.confirmed, total: summary.total })"
      size="sm"
    />
  </div>

  <!-- Crew: 409 sin nada que confirmar -->
  <p
    v-else-if="confirmation && state === 'nothing'"
    class="mt-2 text-[14px] text-ink-2"
    data-testid="day-confirm-nothing"
  >
    {{ t('daySheet.confirm.nothing') }}
  </p>

  <!-- Crew: 404 not_found (la actividad ya no está en su agenda) -->
  <p
    v-else-if="confirmation && state === 'gone'"
    class="mt-2 text-[14px] text-ink-2"
    data-testid="day-confirm-gone"
  >
    {{ t('daySheet.confirm.gone') }}
  </p>

  <!-- Crew: ya confirmado -->
  <div
    v-else-if="confirmation?.status === 'confirmed'"
    class="mt-2 flex flex-wrap items-center gap-2"
    data-testid="day-confirm-done"
  >
    <StatusBadge
      status="sent"
      :label="t('daySheet.confirm.done')"
      size="sm"
    />
    <span
      v-if="confirmedTime"
      class="text-[13px] text-ink-2"
    >
      {{ t('daySheet.confirm.doneAtPrefix') }}
      <span class="font-time tnum">{{ confirmedTime }}</span>
    </span>
  </div>

  <!-- Crew: pendiente -->
  <div
    v-else-if="confirmation?.status === 'pending'"
    class="mt-2"
    data-testid="day-confirm"
  >
    <button
      type="button"
      :class="[BTN_PRIMARY_BASE, 'px-4 py-2.5 text-[14px] min-h-[44px] disabled:opacity-50 disabled:cursor-not-allowed']"
      :disabled="state === 'sending'"
      :aria-busy="state === 'sending' ? 'true' : undefined"
      data-testid="day-confirm-button"
      @click="emit('confirm', activity.uuid)"
    >
      {{
        state === 'sending'
          ? t('daySheet.confirm.sending')
          : state === 'error' || state === 'rate_limited'
            ? t('daySheet.confirm.retry')
            : t('daySheet.confirm.button')
      }}
    </button>
    <p
      v-if="state === 'error' || state === 'rate_limited'"
      class="mt-1.5 text-[14px] text-failed-fg"
      role="alert"
      data-testid="day-confirm-error"
    >
      {{ state === 'rate_limited' ? t('daySheet.confirm.rateLimited') : t('daySheet.confirm.error') }}
    </p>
  </div>
</template>
