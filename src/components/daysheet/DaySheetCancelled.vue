<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { DayCancelledActivity } from '@/composables/useDaySheet'
import { beforeDayIfOther, beforeTimeLabel } from '@/utils/daySheet'

/**
 * «Canceladas desde el último Day Sheet» (spec 2026-12-19 §7.3), en el tono `off`: título y, si la
 * había, la hora que tenía («15:00H», o «vie 18/12 15:00H» si era de otro día que el del Day Sheet).
 * El padre solo lo pinta con la lista no vacía.
 */
const props = defineProps<{
  items: DayCancelledActivity[]
  /** Zona de la cabecera, para un `before_time` ISO */
  zone: string
  /** YYYY-MM-DD del Day Sheet: una hora anterior de otro día lleva el día corto */
  date?: string
}>()

const { t, locale } = useI18n()

function timeOf(item: DayCancelledActivity): string {
  const time = beforeTimeLabel(item.before_time, props.zone)
  if (!time) return ''
  const day = beforeDayIfOther(item.before_date, props.date, locale.value)
  return day ? `${day} ${time}` : time
}
</script>

<template>
  <section
    data-testid="day-cancelled"
    class="mt-4 rounded bg-off-bg text-off-fg px-3 py-3"
  >
    <h3 class="text-[11px] font-bold uppercase tracking-[1px] mb-2">
      {{ t('daySheet.cancelledSinceLast') }}
    </h3>
    <ul class="list-none m-0 p-0 space-y-1">
      <li
        v-for="item in items"
        :key="item.activity_uuid"
        data-testid="day-cancelled-item"
        class="flex items-baseline gap-2 text-[14px]"
      >
        <span
          v-if="timeOf(item)"
          data-testid="day-cancelled-time"
          class="font-time tnum flex-shrink-0"
        >{{ timeOf(item) }}</span>
        <span class="min-w-0 break-words">{{ item.title }}</span>
      </li>
    </ul>
  </section>
</template>
