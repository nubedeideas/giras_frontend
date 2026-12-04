<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { VenueEnrichment } from '@/types/enrichment'
import { BTN_SECONDARY_SMALL_CLASS } from '@/components/ui/btnClasses'
import { distanceLabel, durationLabel } from '@/utils/daySheet'
import { safeHref, telHref, websiteLabel } from '@/utils/enrichment'

const props = withDefaults(
  defineProps<{ venue: VenueEnrichment; variant?: 'full' | 'compact' }>(),
  { variant: 'full' }
)

const { t, locale } = useI18n()

const mapsHref = computed(() => safeHref(props.venue.maps_url))
const directionsHref = computed(() => safeHref(props.venue.directions_url))
const websiteHref = computed(() => safeHref(props.venue.website))
const phoneHref = computed(() => telHref(props.venue.phone))

// «A 15 min (6,4 km) de Hotel Arts»; '' sin duración.
const hotelLine = computed(() => {
  const hotel = props.venue.hotel
  if (!hotel) return ''
  const min = durationLabel(hotel.duration_minutes)
  if (!min) return ''
  const name = hotel.name || t('enrichment.title.hotel')
  const km = distanceLabel(hotel.distance_km, locale.value)
  return km
    ? t('enrichment.venue.hotelDistance', { min, km, hotel: name })
    : t('enrichment.venue.hotelDistanceNoKm', { min, hotel: name })
})

const capacityLabel = computed(() =>
  props.venue.capacity ? new Intl.NumberFormat(locale.value).format(props.venue.capacity) : ''
)

const compactLine = computed(() => [props.venue.name, hotelLine.value].filter(Boolean).join(' · '))
</script>

<template>
  <div
    v-if="variant === 'compact'"
    class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-2"
    data-test="enrichment-venue"
  >
    <span v-if="compactLine">{{ compactLine }}</span>
    <a
      v-if="mapsHref"
      :href="mapsHref"
      target="_blank"
      rel="noopener noreferrer"
      class="inline-flex items-center min-h-[44px] lg:min-h-0 font-semibold text-olive hover:text-olive-strong"
      data-test="venue-map"
    >{{ t('enrichment.map') }}</a>
    <a
      v-if="directionsHref"
      :href="directionsHref"
      target="_blank"
      rel="noopener noreferrer"
      class="inline-flex items-center min-h-[44px] lg:min-h-0 font-semibold text-olive hover:text-olive-strong"
      data-test="venue-directions"
    >{{ t('enrichment.directions') }}</a>
  </div>

  <div
    v-else
    class="flex flex-col gap-2"
    data-test="enrichment-venue"
  >
    <div
      v-if="venue.name || venue.address"
      class="flex flex-col gap-0.5"
    >
      <span
        v-if="venue.name"
        class="text-[15px] font-bold text-ink"
        data-test="venue-name"
      >{{ venue.name }}</span>
      <span
        v-if="venue.address"
        class="text-[13px] text-ink-2"
        data-test="venue-address"
      >{{ venue.address }}</span>
    </div>

    <div
      v-if="venue.phone || websiteHref || venue.capacity"
      class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[14px]"
    >
      <a
        v-if="phoneHref"
        :href="phoneHref"
        class="inline-flex items-center min-h-[44px] lg:min-h-0 text-olive hover:text-olive-strong underline underline-offset-2"
        data-test="venue-phone"
      >{{ venue.phone }}</a>
      <span
        v-else-if="venue.phone"
        class="text-ink"
        data-test="venue-phone"
      >{{ venue.phone }}</span>
      <a
        v-if="websiteHref"
        :href="websiteHref"
        target="_blank"
        rel="noopener noreferrer"
        class="inline-flex items-center min-h-[44px] lg:min-h-0 text-olive hover:text-olive-strong underline underline-offset-2"
        data-test="venue-website"
      >{{ websiteLabel(websiteHref) }}</a>
      <span
        v-if="venue.capacity"
        class="text-ink-2"
        data-test="venue-capacity"
      >{{ t('enrichment.venue.capacity', { n: capacityLabel }) }}</span>
    </div>

    <p
      v-if="hotelLine"
      class="text-[14px] text-ink"
      data-test="venue-hotel"
    >
      {{ hotelLine }}
    </p>

    <div
      v-if="mapsHref || directionsHref"
      class="flex flex-wrap gap-2"
    >
      <a
        v-if="mapsHref"
        :href="mapsHref"
        target="_blank"
        rel="noopener noreferrer"
        :class="BTN_SECONDARY_SMALL_CLASS"
        data-test="venue-map"
      >{{ t('enrichment.map') }}</a>
      <a
        v-if="directionsHref"
        :href="directionsHref"
        target="_blank"
        rel="noopener noreferrer"
        :class="BTN_SECONDARY_SMALL_CLASS"
        data-test="venue-directions"
      >{{ t('enrichment.directions') }}</a>
    </div>
  </div>
</template>
