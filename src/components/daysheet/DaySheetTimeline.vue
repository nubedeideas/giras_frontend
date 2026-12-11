<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { ConfirmUiState, DayActivity } from '@/composables/useDaySheet'
import CrewActivityCard from '@/components/crew/CrewActivityCard.vue'
import DaySheetConfirm from '@/components/daysheet/DaySheetConfirm.vue'

// Cada fila es la card común del crew (spec day sheet y login, §5.3), con el resaltado de traslado.
// Plantillas v2 (§4.2): la actividad del aviso (`?a=`) va resaltada con «Este es tu aviso» y cada
// actividad con algo que confirmar (crew) o con recuento (TM) lleva su bloque de confirmación.
defineProps<{
  activities: DayActivity[]
  zone: string
  /** uuid de la actividad resaltada (`?a=`); vacío = ninguna */
  highlightUuid?: string
  /** Estado de la confirmación en curso por uuid (crew) */
  confirmStates?: Record<string, ConfirmUiState>
}>()
const emit = defineEmits<{ confirm: [uuid: string] }>()

const { t } = useI18n()
</script>

<template>
  <ol class="list-none m-0 p-0 space-y-2">
    <li
      v-for="a in activities"
      :key="a.uuid"
      :data-activity-uuid="a.uuid"
      :data-highlight="highlightUuid === a.uuid ? 'true' : undefined"
      class="scroll-mt-4 rounded"
      :class="highlightUuid === a.uuid ? 'ring-2 ring-olive' : 'ring-0'"
    >
      <p
        v-if="highlightUuid === a.uuid"
        class="px-3 pt-2 text-[11px] font-bold uppercase tracking-[1px] text-olive"
        data-testid="day-highlight-label"
      >
        {{ t('daySheet.highlight') }}
      </p>
      <CrewActivityCard
        :activity="a"
        :zone="zone"
        variant="day"
      >
        <DaySheetConfirm
          v-if="a.confirmation || a.confirmation_summary"
          :activity="a"
          :state="confirmStates?.[a.uuid]"
          @confirm="(uuid) => emit('confirm', uuid)"
        />
      </CrewActivityCard>
    </li>
  </ol>
</template>
