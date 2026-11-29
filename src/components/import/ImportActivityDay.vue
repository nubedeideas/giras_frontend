<script setup lang="ts">
// Un día del bloque Actividades (F2 §4.3): cabecera con la fecha local (`font-time tnum`), la
// ciudad y el recuento, y sus filas. Bajo cada fila, el editor desplegado (slot `expanded`, en
// escritorio) o el resolutor si le queda algo por decidir. F3: las filas cambiadas o canceladas en
// el calendario llevan siempre su resolutor (se puede cambiar de opción). F4: igual las de una hoja
// y las que se vincularán a ella (Vincular · No vincular).
// F5b-2 §4.5: con `reextractEnabled`, "Volver a leer esta fila" en cada fila que se puede releer y
// "Volver a leer las de este día" en la cabecera (con `dayIds`: todas las del día, también las de
// la otra parte de la lista).
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ImportActivityResolver from '@/components/import/ImportActivityResolver.vue'
import ImportActivityRow from '@/components/import/ImportActivityRow.vue'
import type {
  ImportActivityRow as Row,
  ImportActivityRowPatch,
  ImportCityTz,
  ImportJobSheet,
} from '@/composables/useImportJobs'
import {
  activityNeedsAction,
  activityStatus,
  formatDayLabel,
  isCalendarCancelRow,
  isCalendarChangeRow,
  isReextractableRow,
  isSheetLinkRow,
  type ActivityTypeOption,
  type ImportSourceDocument,
} from '@/utils/importReview'

const props = withDefaults(
  defineProps<{
    date: string | null
    rows: Row[]
    tourTimezone: string
    types?: ActivityTypeOption[]
    cities?: Record<string, ImportCityTz>
    saving: Set<string>
    rowErrors?: Record<string, string>
    selectedId?: string | null
    /** Documento de origen por `document_uuid` (para "Abrir documento"). */
    sourceDocuments?: Record<string, ImportSourceDocument>
    /** Título por `client_id` de todas las filas (para "Parece repetida de {title}"). */
    titles?: Record<string, string>
    /** F3: `activity_uuid` de las actividades que ya no están en el feed. */
    removedUuids?: string[]
    /** F4: hoja vinculada del job (para "Ver origen"). */
    sheet?: ImportJobSheet | null
    /** F5b-2: se puede volver a leer (job admitido y admin). */
    reextractEnabled?: boolean
    /** F5b-2: filas del día que se pueden releer (todas, no solo las de esta parte). */
    dayIds?: string[]
  }>(),
  {
    types: () => [],
    cities: () => ({}),
    rowErrors: () => ({}),
    selectedId: null,
    sourceDocuments: () => ({}),
    titles: () => ({}),
    removedUuids: () => [],
    sheet: null,
    reextractEnabled: false,
    dayIds: () => [],
  }
)
const emit = defineEmits<{
  patch: [patch: ImportActivityRowPatch]
  city: [payload: { key: string; timezone: string }]
  edit: [row: Row]
  omit: [row: Row]
  reextract: [payload: { scope: 'row' | 'day'; clientIds: string[] }]
}>()
defineSlots<{ expanded?: (props: { row: Row }) => unknown }>()

const { t, locale } = useI18n()

const label = computed(() =>
  props.date ? formatDayLabel(props.date, locale.value) : t('importer.activities.noDate')
)

/** La ciudad que más se repite en el día (las filas sin ciudad no cuentan). */
const city = computed(() => {
  const counts = new Map<string, number>()
  for (const r of props.rows) {
    const c = (r.city_key && props.cities[r.city_key]?.label) || r.city
    if (c) counts.set(c, (counts.get(c) ?? 0) + 1)
  }
  let best = ''
  let max = 0
  for (const [c, n] of counts) {
    if (n > max) {
      best = c
      max = n
    }
  }
  return best
})

const colorByCode = computed(() => new Map(props.types.map((o) => [o.code, o.color])))

function hasResolver(r: Row): boolean {
  const s = activityStatus(r)
  return (
    activityNeedsAction(r) ||
    s === 'replace' ||
    s === 'duplicate_kept' ||
    s === 'duplicate_in_draft_kept' ||
    (s === 'new' && r.match?.status === 'possible_duplicate') ||
    isCalendarChangeRow(r) ||
    isCalendarCancelRow(r) ||
    isSheetLinkRow(r)
  )
}

const removedSet = computed(() => new Set(props.removedUuids))

function isRemoved(r: Row): boolean {
  const uuid = r.match?.activity_uuid
  return isCalendarCancelRow(r) && !!uuid && removedSet.value.has(uuid)
}

/** "Volver a leer las de este día": con fecha y con más de una fila que releer. */
const showDayAction = computed(
  () => props.reextractEnabled && !!props.date && props.dayIds.length > 1
)

function onRowReextract(r: Row) {
  emit('reextract', { scope: 'row', clientIds: [r.client_id] })
}

function sourceDocument(r: Row): ImportSourceDocument | null {
  const uuid = r.source_ref?.document_uuid
  return (uuid && props.sourceDocuments[uuid]) || null
}
</script>

<template>
  <section
    class="flex flex-col gap-2"
    :data-day="date ?? 'none'"
    data-test="import-activity-day"
  >
    <header class="flex flex-wrap items-baseline justify-between gap-x-2 border-b border-line pb-1">
      <h3 class="flex items-baseline gap-2 min-w-0">
        <span
          class="text-[15px] font-semibold text-ink"
          :class="date ? 'font-time tnum' : ''"
          data-test="import-day-label"
        >{{ label }}</span>
        <span
          v-if="city"
          class="text-[13px] text-ink-2 truncate"
          data-test="import-day-city"
        >{{ city }}</span>
      </h3>
      <span class="shrink-0 flex items-baseline gap-2">
        <span
          class="text-[13px] text-ink-2"
          data-test="import-day-count"
        >{{ t('importer.activities.dayCount', { n: rows.length }, rows.length) }}</span>
        <button
          v-if="showDayAction"
          type="button"
          class="min-h-[44px] lg:min-h-0 px-1 text-[13px] font-medium text-olive hover:text-olive-strong bg-transparent border-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive rounded-sm"
          data-test="import-day-reextract"
          @click="emit('reextract', { scope: 'day', clientIds: dayIds })"
        >
          {{ t('importer.reextract.dayAction') }}
        </button>
      </span>
    </header>

    <ul class="flex flex-col gap-2">
      <ImportActivityRow
        v-for="r in rows"
        :key="r.client_id"
        :row="r"
        :tour-timezone="tourTimezone"
        :type-color="colorByCode.get(r.activity_type_code) ?? null"
        :saving="saving.has(r.client_id)"
        :error="rowErrors[r.client_id]"
        :selected="selectedId === r.client_id"
        :source-document="sourceDocument(r)"
        :removed="isRemoved(r)"
        :sheet="sheet"
        :reextractable="reextractEnabled && isReextractableRow(r)"
        @patch="emit('patch', $event)"
        @edit="emit('edit', $event)"
        @omit="emit('omit', $event)"
        @reextract="onRowReextract"
      >
        <div
          v-if="selectedId === r.client_id && $slots.expanded"
          class="mt-2 rounded-sm border border-line bg-bg-2 p-3"
          data-test="import-activity-expanded"
        >
          <slot
            name="expanded"
            :row="r"
          />
        </div>
        <template v-else-if="hasResolver(r)">
          <ImportActivityResolver
            class="mt-2"
            :row="r"
            :types="types"
            :cities="cities"
            :saving="saving.has(r.client_id)"
            :duplicate-of-title="(r.duplicate_of && titles[r.duplicate_of]) || null"
            :removed="isRemoved(r)"
            @patch="emit('patch', $event)"
            @city="emit('city', $event)"
          />
        </template>
      </ImportActivityRow>
    </ul>
  </section>
</template>
