<script setup lang="ts">
import type { DayActivity } from '@/composables/useDaySheet'
import CrewActivityCard from '@/components/crew/CrewActivityCard.vue'

// Cada fila es la card común del crew (spec day sheet y login, §5.3), con el resaltado de traslado.
defineProps<{ activities: DayActivity[]; zone: string }>()
</script>

<template>
  <ol class="list-none m-0 p-0 space-y-2">
    <li
      v-for="a in activities"
      :key="a.uuid"
    >
      <CrewActivityCard
        :activity="a"
        :zone="zone"
        variant="day"
      />
    </li>
  </ol>
</template>
