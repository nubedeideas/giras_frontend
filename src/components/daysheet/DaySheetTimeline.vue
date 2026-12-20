<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { ConfirmUiState, DayActivity } from '@/composables/useDaySheet'
import CrewActivityCard from '@/components/crew/CrewActivityCard.vue'
import DaySheetConfirm from '@/components/daysheet/DaySheetConfirm.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import { activityChangeBadge } from '@/utils/statusBadge'
import { beforeChangeText } from '@/utils/daySheet'

// Cada fila es la card común del crew (spec day sheet y login, §5.3), con el resaltado de traslado.
// Plantillas v2 (§4.2): la actividad del aviso (`?a=`) va resaltada con «Este es tu aviso» y cada
// actividad con algo que confirmar (crew) o con recuento (TM) lleva su bloque de confirmación.
// Avisos en el momento justo (spec 2026-12-19 §7.3): las cambiadas desde el último Day Sheet llevan
// «Cambiado» y, si cambió la hora, «antes 15:00H» (o «antes mié 03/12 15:00H» si era otro día).
// Las canceladas no llevan «Cambiado»: ya salen en el bloque de canceladas y en su estado.
const props = defineProps<{
  activities: DayActivity[]
  zone: string
  /** uuid de la actividad resaltada (`?a=`); vacío = ninguna */
  highlightUuid?: string
  /** Estado de la confirmación en curso por uuid (crew) */
  confirmStates?: Record<string, ConfirmUiState>
  /** YYYY-MM-DD del Day Sheet: una hora anterior de otro día lleva la fecha corta */
  date?: string
}>()
const emit = defineEmits<{ confirm: [uuid: string] }>()

const { t, locale } = useI18n()

/** «Cambiado» en la timeline: cualquier cambio salvo la cancelación. */
function showsChange(a: DayActivity): boolean {
  return !!a.change && a.change.kind !== 'cancelled'
}

/**
 * «antes 15:00H» con la hora anterior en la zona de la actividad; si era otro día que el del Day
 * Sheet, «antes mié 03/12 15:00H». '' si no la hay (todo el día o solo el lugar).
 */
function beforeText(a: DayActivity): string {
  return beforeChangeText(
    a.change?.before_time,
    a.change?.before_date,
    props.date,
    a.timezone || props.zone,
    t,
    locale.value
  )
}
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
      <div
        v-if="a.change && showsChange(a)"
        data-testid="day-activity-change"
        :data-kind="a.change.kind"
        class="flex flex-wrap items-center gap-2 px-1 pb-1"
      >
        <StatusBadge
          :status="activityChangeBadge()"
          :label="t('daySheet.changed')"
          size="sm"
        />
        <span
          v-if="beforeText(a)"
          data-testid="day-activity-before"
          class="font-time tnum text-[13px] text-ink-2"
        >{{ beforeText(a) }}</span>
      </div>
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
