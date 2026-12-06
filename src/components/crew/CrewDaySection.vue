<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { CrewDay } from '@/composables/useCrewPortal'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import Pill from '@/components/ui/Pill.vue'
import CrewActivityCard from '@/components/crew/CrewActivityCard.vue'
import { fullDayLabel } from '@/utils/daySheet'

/**
 * Un día de la agenda del portal: cabecera («Hoy · jueves, 4 de diciembre», enlace a la vista del
 * día) y sus cards. Los días pasados llevan `text-ink-2` y el badge «Pasado» (sin `opacity`).
 */
withDefaults(
  defineProps<{
    day: CrewDay
    token: string
    /** Zona del portal (la de la cabecera) */
    zone: string
    past?: boolean
    /** El backend deja abrir la vista del día (dentro de `range`); si no, sin enlace. */
    canOpen?: boolean
    /** Último día de la gira: pill «Fin de gira» junto al título */
    isTourEnd?: boolean
  }>(),
  { past: false, canOpen: true, isTourEnd: false }
)

const { t, locale } = useI18n()
</script>

<template>
  <section
    data-testid="crew-day"
    :data-past="past ? 'true' : undefined"
    class="mb-4"
  >
    <div class="flex items-center justify-between gap-2 mb-2">
      <div class="flex items-center gap-2 min-w-0 flex-wrap">
        <h3
          class="text-[15px] font-semibold first-letter:uppercase"
          :class="day.is_today ? 'text-olive' : past ? 'text-ink-2' : 'text-ink'"
        >
          <span v-if="day.is_today">{{ t('crewPortal.today') }} · </span><span class="font-time tnum">{{ fullDayLabel(day.date, locale) }}</span>
        </h3>
        <StatusBadge
          v-if="past"
          data-testid="crew-past-badge"
          status="off"
          :label="t('crewPortal.pastBadge')"
          size="sm"
        />
        <Pill
          v-if="isTourEnd"
          data-testid="crew-tour-end"
          variant="n"
        >
          {{ t('crewPortal.tourEnd') }}
        </Pill>
      </div>
      <RouterLink
        v-if="canOpen && day.activities.length"
        data-testid="crew-view-day"
        :to="{ name: 'crew-day', params: { token, date: day.date } }"
        class="flex-shrink-0 inline-flex items-center min-h-[44px] lg:min-h-0 px-1 text-[14px] text-olive font-medium no-underline"
      >
        {{ t('crewPortal.viewDay') }} →
      </RouterLink>
    </div>

    <p
      v-if="!day.activities.length"
      data-testid="crew-day-empty"
      class="text-[14px] text-ink-2 px-1"
    >
      {{ t('crewPortal.noActivities') }}
    </p>

    <div class="space-y-2">
      <CrewActivityCard
        v-for="a in day.activities"
        :key="a.uuid"
        :activity="a"
        :zone="zone"
        variant="portal"
      />
    </div>
  </section>
</template>
