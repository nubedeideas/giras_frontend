<script setup lang="ts">
import { computed } from 'vue'
import { Translation, useI18n } from 'vue-i18n'
import type { HotelEnrichment } from '@/types/enrichment'
import { BTN_SECONDARY_SMALL_CLASS } from '@/components/ui/btnClasses'
import { checkInLabel, safeHref } from '@/utils/enrichment'

const props = withDefaults(
  defineProps<{ hotel: HotelEnrichment; variant?: 'full' | 'compact' }>(),
  { variant: 'full' }
)

const { t } = useI18n()

const mapsHref = computed(() => safeHref(props.hotel.maps_url))
const directionsHref = computed(() => safeHref(props.hotel.directions_url))
const checkInTime = computed(() => checkInLabel(props.hotel.check_in_time))
</script>

<template>
  <div
    v-if="variant === 'compact'"
    class="flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink-2"
    data-test="enrichment-hotel"
  >
    <span
      v-if="hotel.name || checkInTime"
      data-test="hotel-compact-line"
    >
      <template v-if="hotel.name">{{ hotel.name }}</template>
      <template v-if="hotel.name && checkInTime"> · </template>
      <Translation
        v-if="checkInTime"
        keypath="enrichment.hotel.checkIn"
        tag="span"
      >
        <template #time>
          <span class="font-time tnum">{{ checkInTime }}</span>
        </template>
      </Translation>
    </span>
    <a
      v-if="mapsHref"
      :href="mapsHref"
      target="_blank"
      rel="noopener noreferrer"
      class="inline-flex items-center min-h-[44px] lg:min-h-0 font-semibold text-olive hover:text-olive-strong"
      data-test="hotel-map"
    >{{ t('enrichment.map') }}</a>
    <a
      v-if="directionsHref"
      :href="directionsHref"
      target="_blank"
      rel="noopener noreferrer"
      class="inline-flex items-center min-h-[44px] lg:min-h-0 font-semibold text-olive hover:text-olive-strong"
      data-test="hotel-directions"
    >{{ t('enrichment.directions') }}</a>
  </div>

  <div
    v-else
    class="flex flex-col gap-2"
    data-test="enrichment-hotel"
  >
    <div
      v-if="hotel.name || hotel.address"
      class="flex flex-col gap-0.5"
    >
      <span
        v-if="hotel.name"
        class="text-[15px] font-bold text-ink"
        data-test="hotel-name"
      >{{ hotel.name }}</span>
      <span
        v-if="hotel.address"
        class="text-[13px] text-ink-2"
        data-test="hotel-address"
      >{{ hotel.address }}</span>
    </div>

    <div
      v-if="checkInTime || hotel.confirmation_number"
      class="flex flex-col gap-0.5 text-[14px] text-ink"
    >
      <Translation
        v-if="checkInTime"
        keypath="enrichment.hotel.checkIn"
        tag="span"
        data-test="hotel-checkin"
      >
        <template #time>
          <span class="font-time tnum">{{ checkInTime }}</span>
        </template>
      </Translation>
      <span
        v-if="hotel.confirmation_number"
        data-test="hotel-confirmation"
      ><span class="text-ink-2">{{ t('enrichment.hotel.confirmation') }}:</span> <span class="font-time tnum">{{ hotel.confirmation_number }}</span></span>
    </div>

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
        data-test="hotel-map"
      >{{ t('enrichment.map') }}</a>
      <a
        v-if="directionsHref"
        :href="directionsHref"
        target="_blank"
        rel="noopener noreferrer"
        :class="BTN_SECONDARY_SMALL_CLASS"
        data-test="hotel-directions"
      >{{ t('enrichment.directions') }}</a>
    </div>
  </div>
</template>
