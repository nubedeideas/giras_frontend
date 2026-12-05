<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Pill from '@/components/ui/Pill.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import type { AdminSendRow } from '@/composables/useAdminUsage'
import { formatAdminInstant } from '@/utils/adminTours'
import { notificationBadge } from '@/utils/statusBadge'

/**
 * Envíos de Logs de uso (spec panel admin v2, §4.6): una fila por notificación con fecha (UTC),
 * gira, canal, origen, estado, destinatarios y unidades de cupo. Ningún código crudo: canal,
 * origen y estado desconocidos salen como «Otro».
 */
withDefaults(defineProps<{ rows: AdminSendRow[]; showOwner?: boolean }>(), { showOwner: false })

const { t, te, locale } = useI18n()

function label(prefix: string, value: string): string {
  const key = `${prefix}.${value}`
  return te(key) ? t(key) : t('admin.usage.other')
}

function failedLabel(n: number): string {
  return t('admin.usage.failedCount', { n }, n)
}

/** `sent_at` → `scheduled_for` → `created_at`. En UTC, como el rango. */
function when(row: AdminSendRow): string {
  const iso = row.sent_at ?? row.scheduled_for ?? row.created_at ?? null
  return formatAdminInstant(iso, locale.value, 'UTC') || '—'
}
</script>

<template>
  <ul
    class="flex flex-col gap-1"
    data-testid="usage-sends-list"
  >
    <li
      v-for="row in rows"
      :key="row.uuid"
      class="bg-bg-3 border border-line rounded px-3 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1.5"
      data-testid="usage-send-row"
    >
      <div class="flex-1 min-w-[200px]">
        <p class="text-[14px] font-semibold text-ink truncate">
          {{ row.title }}
        </p>
        <p class="text-[12px] text-ink-2 truncate">
          <span
            class="font-time tnum"
            data-testid="usage-send-when"
          >{{ when(row) }}</span>
          <template v-if="row.tour">
            · {{ row.tour.name }}<template v-if="row.tour.artist_name">
              ({{ row.tour.artist_name }})
            </template>
          </template>
          <template v-if="showOwner && row.owner_email">
            · {{ row.owner_email }}
          </template>
        </p>
      </div>
      <div class="flex flex-wrap items-center gap-1.5">
        <Pill
          variant="n"
          data-testid="usage-send-channel"
        >
          {{ label('admin.usage.channels', row.channel) }}
        </Pill>
        <span
          class="text-[12px] text-ink-2"
          data-testid="usage-send-origin"
        >{{ label('admin.usage.origins', row.origin) }}</span>
        <StatusBadge
          :status="notificationBadge(row.status)"
          :label="label('reports.status', row.status)"
          size="sm"
          data-testid="usage-send-status"
        />
      </div>
      <div class="flex items-center gap-3 text-[12px] text-ink-2 font-time tnum">
        <span data-testid="usage-send-recipients">{{
          t('admin.usage.recipients', { sent: row.recipients.sent, total: row.recipients.total })
        }}</span>
        <span
          v-if="row.recipients.failed > 0"
          class="text-failed-fg"
          data-testid="usage-send-failed"
        >{{ failedLabel(row.recipients.failed) }}</span>
        <span data-testid="usage-send-quota">{{
          row.quota_units === null
            ? t('admin.usage.noQuotaUnits')
            : t('admin.usage.quotaUnits', { n: row.quota_units }, row.quota_units)
        }}</span>
      </div>
    </li>
  </ul>
</template>
