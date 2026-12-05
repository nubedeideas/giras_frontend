<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { DateTime } from 'luxon'
import Pill from '@/components/ui/Pill.vue'
import type { NotificationUsageEntry } from '@/composables/useSubscription'

/**
 * Una reserva de cupo de WhatsApp del historial del plan (Ajustes › Plan del TM,
 * `GET /api/tours/{uuid}/subscription/history/`). Sin importes.
 */
const { t, te, locale } = useI18n()
defineProps<{ entry: NotificationUsageEntry }>()

function formatDate(iso: string) {
  return DateTime.fromISO(iso)
    .setLocale(locale.value)
    .toLocaleString({ day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
}

/** Etiqueta i18n de una clave (canal, plan); desconocida, tal cual. */
function label(prefix: string, value: string): string {
  const key = `${prefix}.${value}`
  return te(key) ? t(key) : value
}
</script>

<template>
  <div class="bg-bg-3 border border-line rounded px-3 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5">
    <Pill
      variant="n"
      class="flex-shrink-0"
      data-test="usage-channel"
    >
      {{ label('planSettings.historyEntry.channels', entry.channel) }}
    </Pill>
    <div class="flex-1 min-w-[180px]">
      <p class="text-[14px] text-ink">
        {{ t('planSettings.historyEntry.recipients', entry.recipients_count) }}
        · {{ t('planSettings.historyEntry.plan', { plan: label('admin.plan', entry.plan_code) }) }}
      </p>
      <p class="text-[12px] text-ink-2">
        {{ t('planSettings.historyEntry.usage') }}:
        <span class="font-time tnum">{{ entry.notifications_used_before }} →
          {{ entry.notifications_used_after }}
          / {{ entry.notification_limit === 0 ? '∞' : entry.notification_limit }}</span>
      </p>
    </div>
    <p class="text-[12px] text-ink-2 flex-shrink-0 font-time tnum">
      {{ formatDate(entry.created_at) }}
    </p>
  </div>
</template>
