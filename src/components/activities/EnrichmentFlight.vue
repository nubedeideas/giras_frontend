<script setup lang="ts">
import { computed } from 'vue'
import { Translation, useI18n } from 'vue-i18n'
import type { FlightEnrichment } from '@/types/enrichment'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import { flightBadge } from '@/utils/statusBadge'
import { clockLabel } from '@/utils/clock'
import { zoneAbbr } from '@/utils/crewPortal'
import { arrivesOtherDay, shortDayLabel } from '@/utils/enrichment'
import { formatRelativeTime } from '@/utils/relativeTime'

const props = withDefaults(
  defineProps<{ flight: FlightEnrichment; variant?: 'full' | 'compact'; zone?: string }>(),
  { variant: 'full', zone: undefined }
)

const { t, locale } = useI18n()

const dep = computed(() => props.flight.departure)
const arr = computed(() => props.flight.arrival)
const refZone = computed(() => props.zone || dep.value?.timezone || '')

const badge = computed(() => {
  const b = flightBadge(props.flight.status, props.flight.delay_departure_minutes)
  return b ? { status: b.status, label: t(b.key, b.params ?? {}) } : null
})

const heading = computed(() =>
  [props.flight.flight_number, props.flight.airline].filter(Boolean).join(' · ')
)

const delayed = computed(
  () =>
    !!props.flight.delay_departure_minutes &&
    props.flight.delay_departure_minutes > 0 &&
    !!clockLabel(props.flight.estimated_departure_local)
)

const depTime = computed(() => clockLabel(dep.value?.local))
const estTime = computed(() => clockLabel(props.flight.estimated_departure_local))
const arrTime = computed(() => clockLabel(arr.value?.local))

function abbrFor(iso: string | null | undefined, zone: string | null | undefined): string {
  if (!iso || !zone || zone === refZone.value) return ''
  return zoneAbbr(iso, zone)
}

const depZone = computed(() => abbrFor(dep.value?.local, dep.value?.timezone))
const arrZone = computed(() => abbrFor(arr.value?.local, arr.value?.timezone))

const arrDay = computed(() =>
  dep.value?.local && arr.value?.local && arrivesOtherDay(dep.value.local, arr.value.local)
    ? shortDayLabel(arr.value.local, locale.value)
    : ''
)

const depPlace = computed(() => dep.value?.city || dep.value?.name || '')
const arrPlace = computed(() => arr.value?.city || arr.value?.name || '')

const depGate = computed(() =>
  [
    dep.value?.terminal ? `${t('enrichment.flight.terminal')} ${dep.value.terminal}` : '',
    dep.value?.gate ? `${t('enrichment.flight.gate')} ${dep.value.gate}` : '',
  ]
    .filter(Boolean)
    .join(' · ')
)
const arrBelt = computed(() =>
  [
    arr.value?.terminal ? `${t('enrichment.flight.terminal')} ${arr.value.terminal}` : '',
    arr.value?.baggage ? `${t('enrichment.flight.baggage')} ${arr.value.baggage}` : '',
  ]
    .filter(Boolean)
    .join(' · ')
)

const updatedLabel = computed(() => {
  if (props.flight.source !== 'cirium' || !props.flight.updated_at) return ''
  const when = formatRelativeTime(
    props.flight.updated_at,
    locale.value,
    t('artistData.justNow')
  )
  return when ? t('enrichment.flight.source', { when }) : ''
})

// Compacto: «MAD 09:30H → LIS 10:45H · T4 · Puerta K82»
const compactLine = computed(() => {
  const start = [dep.value?.code || depPlace.value, delayed.value ? estTime.value : depTime.value]
    .filter(Boolean)
    .join(' ')
  const end = [arr.value?.code || arrPlace.value, arrTime.value].filter(Boolean).join(' ')
  const route = [start, end].filter(Boolean).join(' → ')
  const extra = [
    dep.value?.terminal ? `T${dep.value.terminal}` : '',
    dep.value?.gate ? `${t('enrichment.flight.gate')} ${dep.value.gate}` : '',
  ]
  return [route, ...extra].filter(Boolean).join(' · ')
})
</script>

<template>
  <div
    v-if="variant === 'compact'"
    class="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-ink-2"
    data-test="enrichment-flight"
  >
    <span
      class="font-time tnum"
      data-test="flight-compact-line"
    >{{ compactLine }}</span>
    <StatusBadge
      v-if="badge"
      :status="badge.status"
      :label="badge.label"
      size="sm"
      data-test="flight-status"
    />
  </div>

  <div
    v-else
    class="flex flex-col gap-3"
    data-test="enrichment-flight"
  >
    <div
      v-if="heading || badge"
      class="flex flex-wrap items-center gap-2"
    >
      <p
        v-if="heading"
        class="text-[15px] font-bold text-ink"
        data-test="flight-heading"
      >
        {{ heading }}
      </p>
      <StatusBadge
        v-if="badge"
        :status="badge.status"
        :label="badge.label"
        size="sm"
        data-test="flight-status"
      />
    </div>

    <div class="grid grid-cols-2 gap-3">
      <!-- Salida -->
      <div
        class="flex flex-col gap-0.5 min-w-0"
        data-test="flight-departure"
      >
        <span class="text-[11px] font-semibold text-ink-2 tracking-[0.5px] uppercase">{{ t('enrichment.flight.departure') }}</span>
        <span
          v-if="dep?.code"
          class="font-time tnum text-[22px] font-bold text-ink leading-tight"
        >{{ dep.code }}</span>
        <span
          v-if="depPlace"
          class="text-[13px] text-ink-2 truncate"
        >{{ depPlace }}</span>
        <span
          v-if="depTime"
          class="flex flex-wrap items-baseline gap-x-1.5 text-[14px]"
        >
          <span
            class="font-time tnum"
            :class="delayed ? 'line-through text-ink-2' : 'text-ink'"
            data-test="flight-departure-time"
          >{{ depTime }}</span>
          <Translation
            v-if="delayed"
            keypath="enrichment.flight.estimated"
            tag="span"
            class="text-ink"
            data-test="flight-estimated"
          >
            <template #time>
              <span class="font-time tnum">{{ estTime }}</span>
            </template>
          </Translation>
          <span
            v-if="depZone"
            class="text-[12px] text-ink-2"
          >{{ depZone }}</span>
        </span>
        <span
          v-if="depGate"
          class="text-[13px] text-ink-2"
          data-test="flight-departure-gate"
        >{{ depGate }}</span>
      </div>

      <!-- Llegada -->
      <div
        class="flex flex-col gap-0.5 min-w-0"
        data-test="flight-arrival"
      >
        <span class="text-[11px] font-semibold text-ink-2 tracking-[0.5px] uppercase">{{ t('enrichment.flight.arrival') }}</span>
        <span
          v-if="arr?.code"
          class="font-time tnum text-[22px] font-bold text-ink leading-tight"
        >{{ arr.code }}</span>
        <span
          v-if="arrPlace"
          class="text-[13px] text-ink-2 truncate"
        >{{ arrPlace }}</span>
        <span
          v-if="arrTime"
          class="flex flex-wrap items-baseline gap-x-1.5 text-[14px]"
        >
          <span
            class="font-time tnum text-ink"
            data-test="flight-arrival-time"
          >{{ arrTime }}</span>
          <span
            v-if="arrDay"
            class="font-time tnum text-[12px] text-ink-2"
            data-test="flight-arrival-day"
          >{{ arrDay }}</span>
          <span
            v-if="arrZone"
            class="text-[12px] text-ink-2"
            data-test="flight-arrival-zone"
          >{{ arrZone }}</span>
        </span>
        <span
          v-if="arrBelt"
          class="text-[13px] text-ink-2"
          data-test="flight-arrival-belt"
        >{{ arrBelt }}</span>
      </div>
    </div>

    <div
      v-if="flight.aircraft_type || updatedLabel"
      class="flex flex-col gap-0.5"
    >
      <span
        v-if="flight.aircraft_type"
        class="text-[13px] text-ink-2"
        data-test="flight-aircraft"
      >{{ t('enrichment.flight.aircraft', { type: flight.aircraft_type }) }}</span>
      <span
        v-if="updatedLabel"
        class="text-[12px] text-ink-2"
        data-test="flight-source"
      >{{ updatedLabel }}</span>
    </div>
  </div>
</template>
