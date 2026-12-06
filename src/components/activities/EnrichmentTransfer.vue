<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { TransferEnrichment, TransferPoint } from '@/types/enrichment'
import { BTN_SECONDARY_SMALL_CLASS } from '@/components/ui/btnClasses'
import { distanceLabel, durationLabel, isKnownVehicle } from '@/utils/daySheet'
import { safeHref, telHref } from '@/utils/enrichment'
import { clockLabel } from '@/utils/clock'
import RouteRail from './RouteRail.vue'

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

/** Sin ruta (AJ7/AJ8): el destino en el mapa, para ver adónde se va sin una ruta engañosa. */
const destinationMapHref = computed(() =>
  routeHref.value ? null : safeHref(props.transfer.destination?.maps_url)
)

// ─── Compacto (AJ5): origen y destino en dos bloques unidos por el raíl ─────

interface CompactPoint {
  /** Nombre (o la dirección si no hay nombre) */
  primary: string
  /** Dirección bajo el nombre; '' si ya es el texto principal */
  secondary: string
  href: string | null
  estimated: boolean
}

function compactPoint(point: TransferPoint | null | undefined): CompactPoint | null {
  const name = point?.name || ''
  const address = point?.address || ''
  if (!name && !address) return null
  return {
    primary: name || address,
    secondary: name ? address : '',
    href: safeHref(point?.maps_url),
    estimated: !!point?.estimated,
  }
}

const origin = computed(() => compactPoint(props.transfer.origin))
const destination = computed(() => compactPoint(props.transfer.destination))

// «12,5 km · 19 min» en el raíl, con lo que haya.
const railLabel = computed(() =>
  [
    distanceLabel(props.transfer.distance_km, locale.value),
    durationLabel(props.transfer.duration_minutes),
  ]
    .filter(Boolean)
    .join(' · ')
)

const startTime = computed(() => clockLabel(props.transfer.start_local))
const endTime = computed(() => clockLabel(props.transfer.end_local))
// La hora de llegada estimada solo si el TM no puso la de fin.
const etaTime = computed(() =>
  endTime.value ? '' : clockLabel(props.transfer.estimated_arrival_local)
)
</script>

<template>
  <div
    v-if="variant === 'compact'"
    class="flex flex-col gap-2"
    data-test="enrichment-transfer"
  >
    <RouteRail
      icon="bus"
      :middle-label="railLabel"
      :middle-aria="railLabel ? t('enrichment.transfer.trip', { value: railLabel }) : ''"
    >
      <template #start>
        <div
          class="bg-bg-2 border border-line rounded-sm p-2.5 flex flex-col gap-0.5 min-w-0"
          data-test="transfer-origin"
        >
          <span class="text-[11px] font-semibold text-ink-2 tracking-[0.5px] uppercase">{{ t('enrichment.transfer.origin') }}</span>
          <span
            v-if="startTime"
            class="font-time tnum text-[20px] leading-tight text-ink"
            data-test="transfer-start-time"
          >{{ startTime }}</span>
          <template v-if="origin">
            <a
              v-if="origin.href"
              :href="origin.href"
              target="_blank"
              rel="noopener noreferrer"
              class="w-fit inline-flex items-center min-h-[44px] lg:min-h-0 text-[15px] font-semibold text-olive hover:text-olive-strong underline underline-offset-2 break-words"
            >{{ origin.primary }}</a>
            <span
              v-else
              class="text-[15px] font-semibold text-ink break-words"
            >{{ origin.primary }}</span>
            <span
              v-if="origin.secondary"
              class="text-[13px] text-ink-2 break-words"
            >{{ origin.secondary }}</span>
            <span
              v-if="origin.estimated"
              class="text-[13px] text-ink-2"
              data-test="transfer-estimated"
            >{{ t('enrichment.transfer.estimated') }}</span>
          </template>
          <span
            v-else
            class="text-[15px] text-ink-2"
            data-test="transfer-origin-unknown"
          >{{ t('enrichment.transfer.originUnknown') }}</span>
        </div>
      </template>
      <template #end>
        <div
          class="bg-bg-2 border border-line rounded-sm p-2.5 flex flex-col gap-0.5 min-w-0"
          data-test="transfer-destination"
        >
          <span class="text-[11px] font-semibold text-ink-2 tracking-[0.5px] uppercase">{{ t('enrichment.transfer.destination') }}</span>
          <span
            v-if="endTime"
            class="font-time tnum text-[20px] leading-tight text-ink"
            data-test="transfer-end-time"
          >{{ endTime }}</span>
          <template v-else-if="etaTime">
            <span
              class="w-fit font-time tnum text-[20px] leading-tight text-ink"
              :title="t('enrichment.transfer.etaAria', { time: etaTime })"
              aria-hidden="true"
              data-test="transfer-eta"
            >{{ t('enrichment.transfer.etaApprox', { time: etaTime }) }}</span>
            <span
              class="sr-only"
              data-test="transfer-eta-sr"
            >{{ t('enrichment.transfer.etaAria', { time: etaTime }) }}</span>
          </template>
          <template v-if="destination">
            <a
              v-if="destination.href"
              :href="destination.href"
              target="_blank"
              rel="noopener noreferrer"
              class="w-fit inline-flex items-center min-h-[44px] lg:min-h-0 text-[15px] font-semibold text-olive hover:text-olive-strong underline underline-offset-2 break-words"
            >{{ destination.primary }}</a>
            <span
              v-else
              class="text-[15px] font-semibold text-ink break-words"
            >{{ destination.primary }}</span>
            <span
              v-if="destination.secondary"
              class="text-[13px] text-ink-2 break-words"
            >{{ destination.secondary }}</span>
            <span
              v-if="destination.estimated"
              class="text-[13px] text-ink-2"
              data-test="transfer-estimated"
            >{{ t('enrichment.transfer.estimated') }}</span>
          </template>
          <span
            v-else
            class="text-[15px] text-ink-2"
            data-test="transfer-destination-unknown"
          >{{ t('enrichment.transfer.destinationUnknown') }}</span>
        </div>
      </template>
    </RouteRail>

    <div
      v-if="vehicle || transfer.vehicle_plate || showDriver"
      class="flex flex-col gap-0.5 text-[14px] text-ink"
    >
      <span
        v-if="vehicle || transfer.vehicle_plate"
        class="flex flex-wrap gap-x-1"
      >
        <span
          v-if="vehicle"
          data-test="transfer-vehicle"
        >{{ vehicle }}</span>
        <template v-if="vehicle && transfer.vehicle_plate"> · </template>
        <span
          v-if="transfer.vehicle_plate"
          data-test="transfer-plate"
        ><span class="text-ink-2">{{ t('enrichment.transfer.plate') }}:</span> {{ transfer.vehicle_plate }}</span>
      </span>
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
    <a
      v-else-if="destinationMapHref"
      :href="destinationMapHref"
      target="_blank"
      rel="noopener noreferrer"
      class="w-fit inline-flex items-center min-h-[44px] lg:min-h-0 text-[14px] font-semibold text-olive hover:text-olive-strong no-underline"
      data-test="transfer-destination-map"
    >{{ t('enrichment.transfer.destinationMap') }}</a>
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
    <div v-else-if="destinationMapHref">
      <a
        :href="destinationMapHref"
        target="_blank"
        rel="noopener noreferrer"
        :class="BTN_SECONDARY_SMALL_CLASS"
        data-test="transfer-destination-map"
      >{{ t('enrichment.transfer.destinationMap') }}</a>
    </div>
  </div>
</template>
