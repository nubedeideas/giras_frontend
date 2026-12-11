<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { CrewActivity } from '@/composables/useCrewPortal'
import type { DayActivity } from '@/composables/useDaySheet'
import ActivityTypeIcon from '@/components/ui/ActivityTypeIcon.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import ActivityEnrichment from '@/components/activities/ActivityEnrichment.vue'
import { activityBadge } from '@/utils/statusBadge'
import {
  activityTimeLabel,
  detailLines,
  showStatus,
  timingSource,
  zoneAbbr,
} from '@/utils/crewPortal'
import { hotelDistanceLabel, isKnownVehicle, transferChip, zoneCity } from '@/utils/daySheet'
import { enrichmentHasContent, safeHref, shortDayLabel } from '@/utils/enrichment'
import { hasDestinationOr, routeLabel } from '@/utils/route'

/**
 * Card de una actividad del crew (spec day sheet y login, D15 y §5.3), común al portal
 * (`variant="portal"`) y al day sheet (`variant="day"`): tipo con icono y punto de color, título,
 * horas «09:30H – 11:00H» (o «llega vie 5 dic · 06:25H» si acaba otro día), zona solo si difiere
 * de la de la cabecera, lugar y el bloque enriquecido compacto. Sin `enrichment` (backend viejo o
 * tipo sin bloque) pinta los detalles de siempre. Vuelos y traslados con horas en el bloque
 * (spec day sheet ajustes, AJ1/AJ5) no repiten la fila de horas ni la zona: cada hora sale una
 * sola vez, dentro del bloque.
 */
type CardActivity = CrewActivity & Partial<DayActivity>

const props = defineProps<{
  activity: CardActivity
  /** Zona de la cabecera */
  zone: string
  variant: 'portal' | 'day'
}>()

const { t, locale } = useI18n()

const TID = {
  portal: {
    root: 'crew-activity',
    time: 'crew-time',
    arrives: 'crew-arrives',
    zone: 'crew-zone',
    status: 'crew-status',
    detail: 'crew-detail',
    place: 'crew-place',
  },
  day: {
    root: 'day-activity',
    time: 'day-activity-time',
    arrives: 'day-activity-arrives',
    zone: 'day-activity-zone',
    status: 'day-activity-status',
    detail: 'day-activity-detail',
    place: 'day-activity-place',
  },
} as const

const tid = computed(() => TID[props.variant])
const a = computed(() => props.activity)
const isTransfer = computed(() => props.variant === 'day' && !!a.value.is_transfer)

const enrichment = computed(() =>
  a.value.enrichment && enrichmentHasContent(a.value.enrichment) ? a.value.enrichment : null
)

/** El bloque compacto ya pinta las horas (salida/llegada del vuelo, origen/destino del traslado). */
const blockHasTimes = computed(() => {
  const e = enrichment.value
  if (!e) return false
  if (e.kind === 'flight') return !!e.flight?.departure?.local
  if (e.kind === 'transfer') return !!e.transfer?.start_local
  return false
})

/** Fila de horas: siempre en «todo el día»; si no, solo cuando el bloque no las pinta. */
const showTimeRow = computed(() => !!a.value.all_day || !blockHasTimes.value)

/** Vuelos con bloque: horas y zonas de los aeropuertos (una sola hora en pantalla). */
const timing = computed(() => timingSource(a.value))

const time = computed(() => activityTimeLabel(timing.value, props.zone))

/** «llega vie 5 dic · 06:25H» si el fin cae otro día local; '' si no. */
const arrives = computed(() => {
  const label = time.value
  const endIso = timing.value.end_local
  if (a.value.all_day || !label.end || label.endDayOffset === 0 || !endIso) return ''
  return t('crewPortal.arrivesOn', {
    day: shortDayLabel(endIso, locale.value),
    time: label.end,
  })
})

function zoneOf(zone: string, iso: string): string {
  const abbr = zoneAbbr(iso, zone)
  return abbr ? t('crewPortal.zoneOf', { city: zoneCity(zone), abbr }) : ''
}

/**
 * «hora de Lisbon (WET)» si la actividad empieza en otra zona que la cabecera; si acaba en otra
 * zona que la de inicio (vuelos), «hora de Madrid (CET) → hora de New York (EST)».
 */
const zoneLine = computed(() => {
  const act = timing.value
  const label = time.value
  if (a.value.all_day || (!label.startZone && !label.endZone)) return ''
  const start = zoneOf(act.timezone, act.start_local)
  if (!label.endZone || !act.end_local) return start
  const end = zoneOf(act.end_timezone ?? act.timezone, act.end_local)
  return [start, end].filter(Boolean).join(' → ')
})

// Traslado, recinto y hotel ya llevan el lugar en el bloque: no se repite. El vuelo, solo si su
// bloque pinta horas (con ellas ya muestra origen → destino); sin horas, la fila se mantiene.
const place = computed(() => {
  const kind = enrichment.value?.kind
  if (kind === 'transfer' || kind === 'venue' || kind === 'hotel') return ''
  if (kind === 'flight' && blockHasTimes.value) return ''
  return routeLabel(
    t,
    a.value.location_name,
    a.value.destination_name,
    hasDestinationOr(a.value.activity_type?.has_destination, a.value.destination_name)
  )
})

const dotColor = computed(() => a.value.activity_type?.color || 'var(--ink-3)')

/**
 * Detalles en líneas. Con bloque enriquecido solo quedan los que el bloque compacto no pinta (el
 * localizador del hotel): vuelo (número y aerolínea en la cabecera del bloque) y traslado
 * (vehículo, matrícula y conductor en su pie) no repiten nada. Sin bloque, en el day sheet el
 * vehículo traducido del chip no se repite en crudo.
 */
const details = computed(() => {
  const d = a.value.details ?? {}
  const kind = enrichment.value?.kind
  if (kind === 'flight' || kind === 'transfer' || kind === 'venue') return []
  if (kind === 'hotel') return detailLines({ confirmation_number: d.confirmation_number })
  const inChip = isTransfer.value && isKnownVehicle(a.value.transfer?.transport_type)
  return detailLines(inChip ? { ...d, transport_type: undefined } : d)
})

const chip = computed(() =>
  !enrichment.value && isTransfer.value ? transferChip(a.value.transfer, t, locale.value) : ''
)

const hotelDistance = computed(() =>
  !enrichment.value && props.variant === 'day'
    ? hotelDistanceLabel(a.value.hotel_distance, t)
    : ''
)

const directionsUrl = computed(() =>
  !enrichment.value && props.variant === 'day' ? safeHref(a.value.directions_url) : null
)

const mapsUrl = computed(() =>
  !enrichment.value && props.variant === 'portal' ? safeHref(a.value.maps_url) : null
)
</script>

<template>
  <article
    :data-testid="tid.root"
    :data-transfer="isTransfer ? 'true' : undefined"
    class="rounded p-3"
    :class="
      isTransfer
        ? 'bg-lime-soft border border-line border-l-2 border-l-olive'
        : 'bg-bg-3 border border-line'
    "
  >
    <!-- Fila 1: tipo (icono + punto de color + nombre) y estado -->
    <div class="flex items-center gap-2 flex-wrap">
      <span
        class="w-8 h-8 rounded-sm flex items-center justify-center flex-shrink-0 bg-bg-2 border border-line text-ink-2"
        aria-hidden="true"
      >
        <ActivityTypeIcon
          :icon="activity.activity_type?.icon"
          :category="activity.activity_type?.category"
          :size="16"
        />
      </span>
      <span
        data-testid="activity-dot"
        class="w-[10px] h-[10px] rounded-full flex-shrink-0"
        :style="{ background: dotColor }"
        aria-hidden="true"
      />
      <span
        v-if="activity.activity_type"
        class="text-[11px] font-bold uppercase tracking-[1px] text-ink-2 min-w-0 truncate"
      >{{ activity.activity_type.name }}</span>
      <StatusBadge
        v-if="showStatus(activity.status)"
        :data-testid="tid.status"
        class="ml-auto"
        :status="activityBadge(activity.status)"
        :label="t(`crewPortal.status.${activity.status}`)"
        size="sm"
      />
    </div>

    <!-- Fila 2: título -->
    <p
      class="text-[15px] font-semibold break-words mt-2"
      :class="activity.status === 'cancelled' ? 'line-through text-ink-2' : 'text-ink'"
    >
      {{ activity.title }}
    </p>

    <!-- Fila 3: horas -->
    <div
      v-if="showTimeRow"
      :data-testid="tid.time"
      class="font-time tnum mt-1"
    >
      <p
        v-if="activity.all_day"
        class="text-[15px] text-ink"
      >
        {{ variant === 'day' ? t('daySheet.allDay') : t('crewPortal.allDay') }}
      </p>
      <template v-else>
        <p class="text-[17px] leading-tight text-ink whitespace-nowrap">
          {{ time.start }}<template v-if="time.end && !arrives">
            – {{ time.end }}
          </template>
        </p>
        <p
          v-if="arrives"
          :data-testid="tid.arrives"
          class="text-[14px] text-ink mt-0.5"
        >
          {{ arrives }}
        </p>
        <p
          v-if="zoneLine"
          :data-testid="tid.zone"
          class="text-[13px] text-ink-2 mt-0.5 break-words"
        >
          {{ zoneLine }}
        </p>
      </template>
    </div>

    <!-- Fila 4: lugar -->
    <p
      v-if="place"
      :data-testid="tid.place"
      class="text-[14px] text-ink-2 mt-1 break-words"
    >
      {{ place }}
    </p>

    <p
      v-if="variant === 'portal' && activity.description"
      class="text-[14px] text-ink-2 mt-1.5 whitespace-pre-line break-words"
    >
      {{ activity.description }}
    </p>

    <ActivityEnrichment
      v-if="enrichment"
      class="mt-2"
      :enrichment="enrichment"
      variant="compact"
      :zone="zone"
    />

    <span
      v-if="chip"
      data-testid="day-transfer-chip"
      class="inline-block mt-1.5 px-2 py-0.5 bg-bg-3 border border-line rounded-sm text-[13px] font-time tnum text-ink"
    >
      {{ chip }}
    </span>

    <p
      v-if="hotelDistance"
      data-testid="day-hotel-distance"
      class="text-[13px] text-ink-2 mt-1"
    >
      {{ hotelDistance }}
    </p>

    <div
      v-for="(line, i) in details"
      :key="i"
      :data-testid="tid.detail"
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
      v-if="directionsUrl"
      data-testid="day-directions"
      :href="directionsUrl"
      target="_blank"
      rel="noopener noreferrer"
      :aria-label="t('daySheet.directionsAria', { place: activity.location_name || activity.title })"
      class="mt-2 inline-flex items-center gap-1.5 min-h-[44px] px-4 rounded-sm bg-bg-3 text-ink border border-line-2 text-[14px] font-medium no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
    >
      <span aria-hidden="true">↗</span>
      {{ t('daySheet.directions') }}
    </a>

    <a
      v-if="mapsUrl"
      data-testid="crew-map"
      :href="mapsUrl"
      target="_blank"
      rel="noreferrer noopener"
      class="inline-flex items-center gap-1 mt-1 min-h-[44px] lg:min-h-0 text-[14px] text-olive no-underline"
    >
      <svg
        width="12"
        height="12"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      ><path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle
        cx="12"
        cy="10"
        r="3"
      /></svg>
      {{ t('crewPortal.openMap') }}
    </a>

    <!-- Contenido extra del day sheet (confirmación, plantillas v2) -->
    <slot />
  </article>
</template>
