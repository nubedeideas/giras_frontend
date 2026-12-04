<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { TransferEnrichment, TransferPoint } from '@/types/enrichment'
import { BTN_SECONDARY_SMALL_CLASS } from '@/components/ui/btnClasses'
import { distanceLabel, durationLabel, isKnownVehicle } from '@/utils/daySheet'
import { safeHref, telHref } from '@/utils/enrichment'

const props = withDefaults(
  defineProps<{ transfer: TransferEnrichment; variant?: 'full' | 'compact' }>(),
  { variant: 'full' }
)

const { t, locale } = useI18n()

const vehicle = computed(() => {
  const type = props.transfer.transport_type
  if (!isKnownVehicle(type)) return ''
  const label = t(`daySheet.vehicle.${type}`)
  return label.charAt(0).toLocaleUpperCase(locale.value) + label.slice(1)
})

// «6,4 km · 15 min · Furgoneta»
const chip = computed(() =>
  [
    distanceLabel(props.transfer.distance_km, locale.value),
    durationLabel(props.transfer.duration_minutes),
    vehicle.value,
  ]
    .filter(Boolean)
    .join(' · ')
)

interface PointRow {
  id: 'origin' | 'destination'
  label: string
  point: TransferPoint
  href: string | null
}

const points = computed<PointRow[]>(() =>
  (
    [
      { id: 'origin', label: t('enrichment.transfer.origin'), point: props.transfer.origin },
      {
        id: 'destination',
        label: t('enrichment.transfer.destination'),
        point: props.transfer.destination,
      },
    ] as const
  )
    .filter((row) => !!row.point && !!(row.point.name || row.point.address))
    .map((row) => ({ ...row, href: safeHref(row.point.maps_url) }))
)

const routeHref = computed(() => safeHref(props.transfer.route_url))
const driverTel = computed(() => telHref(props.transfer.driver_phone))
// Sin nombre ni teléfono con dígitos no hay fila «Conductor».
const showDriver = computed(() => !!props.transfer.driver_name || !!driverTel.value)

const compactRoute = computed(() =>
  points.value.map((p) => p.point.name || p.point.address).join(' → ')
)
</script>

<template>
  <div
    v-if="variant === 'compact'"
    class="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-ink-2"
    data-test="enrichment-transfer"
  >
    <span v-if="compactRoute">{{ compactRoute }}</span>
    <span
      v-if="chip"
      data-test="transfer-chip"
    >{{ chip }}</span>
    <a
      v-if="routeHref"
      :href="routeHref"
      target="_blank"
      rel="noopener noreferrer"
      class="inline-flex items-center min-h-[44px] lg:min-h-0 font-semibold text-olive hover:text-olive-strong"
      data-test="transfer-route"
    >{{ t('enrichment.transfer.route') }}</a>
  </div>

  <div
    v-else
    class="flex flex-col gap-3"
    data-test="enrichment-transfer"
  >
    <div
      v-if="points.length"
      class="grid grid-cols-1 sm:grid-cols-2 gap-3"
    >
      <div
        v-for="row in points"
        :key="row.id"
        class="flex flex-col gap-0.5 min-w-0"
        :data-test="`transfer-${row.id}`"
      >
        <span class="text-[11px] font-semibold text-ink-2 tracking-[0.5px] uppercase">{{ row.label }}</span>
        <a
          v-if="row.point.name && row.href"
          :href="row.href"
          target="_blank"
          rel="noopener noreferrer"
          class="w-fit inline-flex items-center min-h-[44px] lg:min-h-0 text-[14px] font-semibold text-olive hover:text-olive-strong underline underline-offset-2"
        >{{ row.point.name }}</a>
        <span
          v-else-if="row.point.name"
          class="text-[14px] font-semibold text-ink"
        >{{ row.point.name }}</span>
        <span
          v-if="row.point.address"
          class="text-[13px] text-ink-2"
        >{{ row.point.address }}</span>
        <span
          v-if="row.point.estimated"
          class="text-[13px] text-ink-2"
          data-test="transfer-estimated"
        >{{ t('enrichment.transfer.estimated') }}</span>
      </div>
    </div>

    <span
      v-if="chip"
      class="w-fit inline-flex items-center px-2.5 py-1 rounded-full bg-bg-2 border border-line text-[13px] text-ink"
      data-test="transfer-chip"
    >{{ chip }}</span>

    <div
      v-if="transfer.vehicle_plate || showDriver"
      class="flex flex-col gap-0.5 text-[14px] text-ink"
    >
      <span
        v-if="transfer.vehicle_plate"
        data-test="transfer-plate"
      ><span class="text-ink-2">{{ t('enrichment.transfer.plate') }}:</span> {{ transfer.vehicle_plate }}</span>
      <span
        v-if="showDriver"
        class="inline-flex flex-wrap items-center gap-x-1"
        data-test="transfer-driver"
      >
        <span class="text-ink-2">{{ t('enrichment.transfer.driver') }}:</span>
        {{ transfer.driver_name }}<template v-if="transfer.driver_name && driverTel"> · </template><a
          v-if="driverTel"
          :href="driverTel"
          class="inline-flex items-center min-h-[44px] lg:min-h-0 text-olive hover:text-olive-strong underline underline-offset-2"
        >{{ transfer.driver_phone }}</a>
      </span>
    </div>

    <div v-if="routeHref">
      <a
        :href="routeHref"
        target="_blank"
        rel="noopener noreferrer"
        :class="BTN_SECONDARY_SMALL_CLASS"
        data-test="transfer-route"
      >{{ t('enrichment.transfer.route') }}</a>
    </div>
  </div>
</template>
