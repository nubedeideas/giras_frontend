<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { DayActivity } from '@/composables/useDaySheet'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import { activityBadge } from '@/utils/statusBadge'
import { activityTimeLabel, dayOffsetLabel, detailLines, showStatus } from '@/utils/crewPortal'
import { hotelDistanceLabel, isKnownVehicle, transferChip } from '@/utils/daySheet'

const props = defineProps<{ activities: DayActivity[]; zone: string }>()
const { t, locale } = useI18n()

function timeOf(a: DayActivity) {
  return activityTimeLabel(a, props.zone)
}

function placeLabel(a: DayActivity): string {
  return [a.location_name, a.destination_name].filter(Boolean).join(' → ')
}

function dotColor(a: DayActivity): string {
  return a.activity_type?.color || 'var(--ink-3)'
}

/**
 * Si el chip ya lleva el vehículo traducido (van, bus, car, train), no se repite en crudo en los
 * detalles. Con `other` el texto original («Minibús», «Ferry») solo está ahí y se conserva.
 */
function details(a: DayActivity) {
  const inChip = a.is_transfer && isKnownVehicle(a.transfer?.transport_type)
  return detailLines(inChip ? { ...a.details, transport_type: undefined } : a.details)
}

function chip(a: DayActivity): string {
  return a.is_transfer ? transferChip(a.transfer, t, locale.value) : ''
}
</script>

<template>
  <ol class="list-none m-0 p-0 space-y-2">
    <li
      v-for="a in activities"
      :key="a.uuid"
      data-testid="day-activity"
      :data-transfer="a.is_transfer ? 'true' : undefined"
      class="rounded p-3 flex gap-3"
      :class="
        a.is_transfer
          ? 'bg-lime-soft border border-line border-l-2 border-l-olive'
          : 'bg-bg-3 border border-line'
      "
    >
      <!-- Hora -->
      <div
        data-testid="day-activity-time"
        class="w-[60px] flex-shrink-0 font-time tnum text-ink"
      >
        <p
          v-if="a.all_day"
          class="text-[13px] leading-tight"
        >
          {{ t('daySheet.allDay') }}
        </p>
        <template v-else>
          <p class="text-[16px] leading-tight">
            {{ timeOf(a).start }}
          </p>
          <p
            v-if="timeOf(a).startZone"
            class="text-[12px] text-ink-2"
          >
            {{ timeOf(a).startZone }}
          </p>
          <p
            v-if="timeOf(a).end"
            class="text-[13px] text-ink-2 leading-tight mt-0.5 whitespace-nowrap"
          >
            –{{ timeOf(a).end
            }}<sup
              v-if="timeOf(a).endDayOffset !== 0"
              data-testid="day-activity-offset"
              class="text-[12px]"
            >{{ dayOffsetLabel(timeOf(a).endDayOffset) }}</sup>
          </p>
          <p
            v-if="timeOf(a).endZone"
            class="text-[12px] text-ink-2"
          >
            {{ timeOf(a).endZone }}
          </p>
        </template>
      </div>

      <!-- Contenido -->
      <div class="flex-1 min-w-0">
        <div class="flex items-start gap-2">
          <span
            class="w-[10px] h-[10px] rounded-full flex-shrink-0 mt-[6px]"
            :style="{ background: dotColor(a) }"
            aria-hidden="true"
          />
          <p
            class="text-[15px] font-semibold break-words min-w-0"
            :class="a.status === 'cancelled' ? 'line-through text-ink-2' : 'text-ink'"
          >
            {{ a.title }}
          </p>
        </div>

        <p
          v-if="placeLabel(a)"
          class="text-[14px] text-ink-2 mt-0.5 break-words"
        >
          {{ placeLabel(a) }}
        </p>

        <StatusBadge
          v-if="showStatus(a.status)"
          data-testid="day-activity-status"
          class="mt-1.5"
          :status="activityBadge(a.status)"
          :label="t(`crewPortal.status.${a.status}`)"
          size="sm"
        />

        <span
          v-if="chip(a)"
          data-testid="day-transfer-chip"
          class="inline-block mt-1.5 px-2 py-0.5 bg-bg-3 border border-line rounded-sm text-[13px] font-time tnum text-ink"
        >
          {{ chip(a) }}
        </span>

        <p
          v-if="hotelDistanceLabel(a.hotel_distance, t)"
          data-testid="day-hotel-distance"
          class="text-[13px] text-ink-2 mt-1"
        >
          {{ hotelDistanceLabel(a.hotel_distance, t) }}
        </p>

        <div
          v-for="(line, i) in details(a)"
          :key="i"
          data-testid="day-activity-detail"
          class="text-[13px] text-ink-2 mt-1 break-words"
        >
          <template
            v-for="(part, j) in line"
            :key="part.key"
          >
            <span v-if="j > 0"> · </span>
            <span v-if="part.key === 'delay'">{{ t('crewPortal.details.delay', { value: part.value }) }}</span>
            <template v-else>
              <span>{{ t(`crewPortal.details.${part.key}`) }}</span>
              <a
                v-if="part.href"
                :href="part.href"
                class="text-olive no-underline ml-1"
              >{{ part.value }}</a>
              <span
                v-else
                class="ml-1 text-ink"
              >{{ part.value }}</span>
            </template>
          </template>
        </div>

        <a
          v-if="a.directions_url"
          data-testid="day-directions"
          :href="a.directions_url"
          target="_blank"
          rel="noopener noreferrer"
          :aria-label="t('daySheet.directionsAria', { place: a.location_name || a.title })"
          class="mt-2 inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-sm bg-bg-3 text-ink border border-line-2 text-[14px] font-medium no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
        >
          <span aria-hidden="true">↗</span>
          {{ t('daySheet.directions') }}
        </a>
      </div>
    </li>
  </ol>
</template>
