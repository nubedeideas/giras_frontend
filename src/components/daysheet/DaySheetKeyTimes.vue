<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { DayKeyTimeName, DayKeyTimes, KeyTime } from '@/composables/useDaySheet'
import { zoneAbbr } from '@/utils/crewPortal'
import { clockLabel } from '@/utils/clock'

const props = defineProps<{ keyTimes: DayKeyTimes; zone: string }>()
const { t } = useI18n()

const KEYS: DayKeyTimeName[] = ['departure', 'flight', 'show']

/** Abreviatura de la zona solo si la hora clave está en otra zona que la de la cabecera. */
function otherZone(k: KeyTime): string {
  return k.timezone && k.timezone !== props.zone ? zoneAbbr(k.start_local, k.timezone) : ''
}
</script>

<template>
  <div
    data-testid="day-key-times"
    class="grid grid-cols-3 gap-2"
  >
    <div
      v-for="key in KEYS"
      :key="key"
      data-testid="day-key-time"
      :data-key="key"
      class="bg-bg-3 border border-line rounded p-3 min-w-0"
    >
      <p class="text-[11px] font-bold uppercase tracking-[1px] text-ink-2 truncate">
        {{ t(`daySheet.key.${key}`) }}
      </p>
      <template v-if="keyTimes[key]">
        <p
          data-testid="day-key-time-value"
          class="font-time tnum text-[20px] leading-tight text-ink mt-1 whitespace-nowrap"
        >
          {{ clockLabel(keyTimes[key]!.start_local) }}
        </p>
        <p
          v-if="otherZone(keyTimes[key]!)"
          class="font-time tnum text-[12px] text-ink-2"
        >
          {{ otherZone(keyTimes[key]!) }}
        </p>
        <p
          class="text-[12px] text-ink-2 truncate mt-0.5"
          :title="keyTimes[key]!.subtitle || keyTimes[key]!.title"
        >
          {{ keyTimes[key]!.subtitle || keyTimes[key]!.title }}
        </p>
      </template>
      <template v-else>
        <p
          data-testid="day-key-time-value"
          class="font-time tnum text-[20px] leading-tight text-ink-2 mt-1"
        >
          —
        </p>
        <p class="text-[12px] text-ink-2 truncate mt-0.5">
          {{ t(`daySheet.key.none.${key}`) }}
        </p>
      </template>
    </div>
  </div>
</template>
