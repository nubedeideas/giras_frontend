<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { DayKeyTimeName, DayKeyTimes, KeyTime } from '@/composables/useDaySheet'
import { zoneAbbr } from '@/utils/crewPortal'
import { clockLabel } from '@/utils/clock'
import { routeLabel } from '@/utils/route'

const props = defineProps<{ keyTimes: DayKeyTimes; zone: string }>()
const { t } = useI18n()

const KEYS: DayKeyTimeName[] = ['departure', 'flight', 'show']

/** Abreviatura de la zona solo si la hora clave está en otra zona que la de la cabecera. */
function otherZone(k: KeyTime): string {
  return k.timezone && k.timezone !== props.zone ? zoneAbbr(k.start_local, k.timezone) : ''
}

/**
 * Con `route` (backend de la spec 2026-12-07) la ruta sale traducida: «IB3456 · Desde MAD». Sin
 * ella (backend anterior), el `subtitle` en castellano o el título.
 */
function caption(k: KeyTime): string {
  const route = k.route ? routeLabel(t, k.route.origin, k.route.destination, true) : ''
  if (route) return [k.subtitle_prefix, route].filter(Boolean).join(' · ')
  return k.subtitle || k.title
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
          data-testid="day-key-time-caption"
          :title="caption(keyTimes[key]!)"
        >
          {{ caption(keyTimes[key]!) }}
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
