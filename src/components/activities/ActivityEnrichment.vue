<script setup lang="ts">
import { computed } from 'vue'
import type { ActivityEnrichment } from '@/types/enrichment'
import { enrichmentHasContent } from '@/utils/enrichment'
import EnrichmentFlight from './EnrichmentFlight.vue'
import EnrichmentTransfer from './EnrichmentTransfer.vue'
import EnrichmentVenue from './EnrichmentVenue.vue'
import EnrichmentHotel from './EnrichmentHotel.vue'

/**
 * Bloque enriquecido por tipo (spec actividades-detalle-enriquecido §5.2). Lo usan el detalle de
 * la actividad (`full`) y las cards del crew (`compact`). Sin nada que pintar, no se renderiza.
 */
const props = withDefaults(
  defineProps<{
    enrichment: ActivityEnrichment
    variant?: 'full' | 'compact'
    /** Zona de referencia: las horas en otra zona llevan su abreviatura. */
    zone?: string
  }>(),
  { variant: 'full', zone: undefined }
)

const visible = computed(() => enrichmentHasContent(props.enrichment))
</script>

<template>
  <div
    v-if="visible"
    :data-kind="enrichment.kind"
    data-test="activity-enrichment"
  >
    <EnrichmentFlight
      v-if="enrichment.kind === 'flight' && enrichment.flight"
      :flight="enrichment.flight"
      :variant="variant"
      :zone="zone"
    />
    <EnrichmentTransfer
      v-else-if="enrichment.kind === 'transfer' && enrichment.transfer"
      :transfer="enrichment.transfer"
      :variant="variant"
    />
    <EnrichmentVenue
      v-else-if="enrichment.kind === 'venue' && enrichment.venue"
      :venue="enrichment.venue"
      :variant="variant"
    />
    <EnrichmentHotel
      v-else-if="enrichment.kind === 'hotel' && enrichment.hotel"
      :hotel="enrichment.hotel"
      :variant="variant"
    />
  </div>
</template>
