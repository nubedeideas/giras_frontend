<script setup lang="ts">
// Bloque Actividades de la revisión (F2 §4.3): primero "Por resolver (n)" y después "Listas (n)",
// las dos agrupadas por día (`ImportActivityDay`). En móvil las listas van plegadas mientras quede
// algo por resolver. Mientras se recalculan los supuestos, la lista queda bloqueada.
// F5a §4.2: en móvil la vista une las filas por resolver de equipo y actividades en una sola lista;
// con `section` se pinta solo una de las dos partes (`pending` sin su cabecera, `ready` plegada).
// F5b-2 §4.5: con `reextractEnabled`, acciones "Volver a leer" por fila y por día (`reextract`).
// Propuestas, fase 1 §4.3: entre "Por resolver" y "Listas", la sección "Propuestas de Giras (n)" con
// las propuestas que no piden acción (también las omitidas). Las que piden acción (check-ins por
// definir) van en "Por resolver". Acciones en bloque (`patchMany`): Descartar todas · Recuperar todas
// · Omitir los check-ins por definir; desactivadas mientras se guarda cualquier fila. Se emite el
// cálculo de los parches (no la lista): la vista lo hace al salir el PATCH, con el job vigente.
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import ImportActivityDay from '@/components/import/ImportActivityDay.vue'
import type {
  ImportActivityRow,
  ImportActivityRowPatch,
  ImportCityTz,
  ImportJobSheet,
} from '@/composables/useImportJobs'
import { useIsMobile } from '@/composables/useIsMobile'
import {
  activityNeedsAction,
  groupActivitiesByDay,
  isRuleProposal,
  proposalRestorePatches,
  proposalSkipPatches,
  reextractableIds,
  undefinedCheckinSkipPatches,
  type ActivityTypeOption,
  type ImportSourceDocument,
  type ProposalBulkBuilder,
} from '@/utils/importReview'

const props = withDefaults(
  defineProps<{
    rows: ImportActivityRow[]
    tourTimezone: string
    types?: ActivityTypeOption[]
    cities?: Record<string, ImportCityTz>
    saving: Set<string>
    rowErrors?: Record<string, string>
    onlyPending?: boolean
    selectedId?: string | null
    /** Documento de origen por `document_uuid` (para "Abrir documento"). */
    sourceDocuments?: Record<string, ImportSourceDocument>
    /** Un PATCH de supuestos en curso: la lista se bloquea con "Recalculando…". */
    recalculating?: boolean
    /** F3: `activity_uuid` de las actividades que ya no están en el feed (`detected.ical.removed`). */
    removedUuids?: string[]
    /** F4: hoja vinculada del job (para "Ver origen"). */
    sheet?: ImportJobSheet | null
    /** F5a: `pending` = solo "Por resolver" (sin cabecera); `ready` = solo "Listas". */
    section?: 'all' | 'pending' | 'ready'
    /** F5b-2: se puede volver a leer (job admitido y admin). */
    reextractEnabled?: boolean
    /** Propuestas: error del último envío en bloque (ya traducido). */
    proposalsError?: string
  }>(),
  {
    types: () => [],
    cities: () => ({}),
    rowErrors: () => ({}),
    onlyPending: false,
    selectedId: null,
    sourceDocuments: () => ({}),
    recalculating: false,
    removedUuids: () => [],
    sheet: null,
    section: 'all',
    reextractEnabled: false,
    proposalsError: '',
  }
)
const emit = defineEmits<{
  patch: [patch: ImportActivityRowPatch]
  city: [payload: { key: string; timezone: string }]
  edit: [row: ImportActivityRow]
  omit: [row: ImportActivityRow]
  reextract: [payload: { scope: 'row' | 'day'; clientIds: string[] }]
  /** Acción en bloque: la vista calcula los parches al enviar, con el job de ese momento. */
  patchMany: [build: ProposalBulkBuilder]
}>()
defineSlots<{ expanded?: (props: { row: ImportActivityRow }) => unknown }>()

const { t } = useI18n()
const { isMobile } = useIsMobile()

const titles = computed(() => Object.fromEntries(props.rows.map((r) => [r.client_id, r.title])))
const pendingRows = computed(() => props.rows.filter(activityNeedsAction))
const readyRows = computed(() =>
  props.onlyPending ? [] : props.rows.filter((r) => !activityNeedsAction(r) && !isRuleProposal(r))
)
const showPending = computed(() => props.section !== 'ready' && pendingRows.value.length > 0)
const showReady = computed(() => props.section !== 'pending' && readyRows.value.length > 0)

// ─── Propuestas de Giras ──────────────────────────────────────────────────────

const proposalRows = computed(() => props.rows.filter(isRuleProposal))
/** Las de la sección: sin las que piden acción (están en "Por resolver"), con las omitidas. */
const proposalListRows = computed(() =>
  props.onlyPending ? [] : proposalRows.value.filter((r) => !activityNeedsAction(r))
)
const showProposals = computed(
  () => props.section !== 'pending' && !props.onlyPending && proposalRows.value.length > 0
)
const proposalDays = computed(() =>
  groupActivitiesByDay(proposalListRows.value, props.tourTimezone)
)
/** Propuestas que se crearán (sin `skip`), también las pendientes. */
const proposalsToCreate = computed(
  () => proposalRows.value.filter((r) => r.action !== 'skip').length
)
const skipAllPatches = computed(() => proposalSkipPatches(props.rows))
const restoreAllPatches = computed(() => proposalRestorePatches(props.rows))
const undefinedCheckinPatches = computed(() => undefinedCheckinSkipPatches(props.rows))
const undefinedCheckins = computed(() => undefinedCheckinPatches.value.length)
/** Cualquier fila guardándose bloquea el bloque: un PATCH en curso puede cambiar las propuestas. */
const proposalsBusy = computed(() => props.saving.size > 0)

function skipUndefinedCheckins() {
  if (undefinedCheckinPatches.value.length) emit('patchMany', undefinedCheckinSkipPatches)
}

/**
 * La alerta del envío en bloque sale una sola vez. En móvil (`section` `pending` y `ready` a la
 * vez), con check-ins por definir va en "Por resolver" (donde está su botón); si no, en la sección.
 */
const showPendingProposalsError = computed(
  () => props.section === 'pending' && !!props.proposalsError && undefinedCheckins.value > 0
)
const showProposalsError = computed(
  () => !!props.proposalsError && !(props.section === 'ready' && undefinedCheckins.value > 0)
)
/** Sin filas que pintar: en la parte "Por resolver" no se dice nada (la vista ya lo cuenta). */
const showEmpty = computed(() => {
  if (props.section === 'pending') return false
  if (props.section === 'ready') return !props.rows.length
  return !props.rows.length || (props.onlyPending && !pendingRows.value.length)
})
const pendingDays = computed(() => groupActivitiesByDay(pendingRows.value, props.tourTimezone))
const readyDays = computed(() => groupActivitiesByDay(readyRows.value, props.tourTimezone))

/**
 * Filas que se pueden releer por día, con todas las filas (las de "Por resolver" y las "Listas"):
 * "Volver a leer las de este día" relee el día entero.
 */
const dayIds = computed(() => {
  const map = new Map<string, string[]>()
  if (!props.reextractEnabled) return map
  for (const d of groupActivitiesByDay(props.rows, props.tourTimezone)) {
    if (d.date) map.set(d.date, reextractableIds(d.rows))
  }
  return map
})

function idsOf(date: string | null): string[] {
  return (date && dayIds.value.get(date)) || []
}

// Móvil: plegadas mientras quede algo por resolver; el usuario puede abrirlas. Escritorio: abiertas.
const readyOpenChoice = ref<boolean | null>(null)
const readyOpen = computed(
  () => readyOpenChoice.value ?? (!isMobile.value || pendingRows.value.length === 0)
)
const proposalsOpenChoice = ref<boolean | null>(null)
const proposalsOpen = computed(
  () => proposalsOpenChoice.value ?? (!isMobile.value || pendingRows.value.length === 0)
)

const LINK_BTN =
  'min-h-[44px] lg:min-h-0 px-1 text-left text-[13px] font-medium text-olive hover:text-olive-strong bg-transparent border-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive rounded-sm disabled:opacity-50 disabled:cursor-not-allowed'
const ALERT = 'text-[13px] text-failed-fg bg-failed-bg rounded-sm px-3 py-2'
</script>

<template>
  <div
    class="relative flex flex-col gap-4"
    :aria-busy="recalculating"
    data-test="import-activity-list"
  >
    <div
      v-if="recalculating"
      class="absolute inset-0 z-10 flex items-start justify-center pt-6"
      data-test="import-activities-recalculating"
    >
      <span
        class="inline-flex items-center gap-2 rounded-full border border-line bg-bg-3 px-3 py-1.5 text-[13px] font-medium text-ink shadow-[0_4px_16px_var(--shadow-sm)]"
        role="status"
      >
        <span
          class="w-3.5 h-3.5 rounded-full border-2 border-line-2 border-t-olive animate-spin"
          aria-hidden="true"
        />
        {{ t('importer.assumptions.recalculating') }}
      </span>
    </div>

    <div
      class="flex flex-col gap-4"
      :class="recalculating ? 'pointer-events-none select-none' : ''"
      :inert="recalculating || undefined"
    >
      <p
        v-if="showEmpty"
        class="text-[14px] text-ink-2 py-4"
        data-test="import-activities-empty"
      >
        {{ onlyPending ? t('importer.activities.emptyFilter') : t('importer.activities.empty') }}
      </p>

      <!-- Por resolver -->
      <div
        v-if="showPending"
        class="flex flex-col gap-3"
        data-test="import-activities-pending"
      >
        <div
          v-if="section !== 'pending' || undefinedCheckins > 0"
          class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1"
        >
          <p
            v-if="section !== 'pending'"
            class="text-[14px] font-semibold text-failed-fg"
          >
            {{ t('importer.activities.pending', { n: pendingRows.length }) }}
          </p>
          <button
            v-if="undefinedCheckins > 0"
            type="button"
            :class="LINK_BTN"
            :disabled="proposalsBusy"
            data-test="import-skip-undefined-checkins"
            @click="skipUndefinedCheckins"
          >
            {{ t('importer.proposals.skipUndefinedCheckins', { n: undefinedCheckins }) }}
          </button>
        </div>
        <p
          v-if="showPendingProposalsError"
          :class="ALERT"
          role="alert"
          data-test="import-pending-proposals-error"
        >
          {{ proposalsError }}
        </p>
        <ImportActivityDay
          v-for="d in pendingDays"
          :key="`p-${d.date ?? 'none'}`"
          :date="d.date"
          :rows="d.rows"
          :tour-timezone="tourTimezone"
          :types="types"
          :cities="cities"
          :saving="saving"
          :row-errors="rowErrors"
          :selected-id="selectedId"
          :source-documents="sourceDocuments"
          :titles="titles"
          :removed-uuids="removedUuids"
          :sheet="sheet"
          :reextract-enabled="reextractEnabled"
          :day-ids="idsOf(d.date)"
          @patch="emit('patch', $event)"
          @city="emit('city', $event)"
          @edit="emit('edit', $event)"
          @omit="emit('omit', $event)"
          @reextract="emit('reextract', $event)"
        >
          <template
            v-if="$slots.expanded"
            #expanded="{ row }"
          >
            <slot
              name="expanded"
              :row="row"
            />
          </template>
        </ImportActivityDay>
      </div>

      <!-- Propuestas de Giras -->
      <div
        v-if="showProposals"
        class="flex flex-col gap-3"
        data-test="import-proposals"
      >
        <div class="flex flex-col gap-1">
          <button
            type="button"
            class="flex items-center justify-between gap-2 min-h-[44px] lg:min-h-[36px] text-left text-[14px] font-semibold text-ink bg-transparent border-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive rounded-sm"
            :aria-expanded="proposalsOpen"
            data-test="import-proposals-toggle"
            @click="proposalsOpenChoice = !proposalsOpen"
          >
            <span>{{ t('importer.proposals.title', { n: proposalsToCreate }) }}</span>
            <svg
              width="14"
              height="14"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              class="transition-transform text-ink-2"
              :class="proposalsOpen ? 'rotate-180' : 'rotate-0'"
              aria-hidden="true"
            >
              <polyline points="6 9 12 15 18 9" />
            </svg>
          </button>
          <p class="text-[13px] text-ink-2">
            {{ t('importer.proposals.help') }}
          </p>
          <div class="flex flex-wrap items-center gap-x-3">
            <button
              v-if="skipAllPatches.length"
              type="button"
              :class="LINK_BTN"
              :disabled="proposalsBusy"
              data-test="import-proposals-discard-all"
              @click="emit('patchMany', proposalSkipPatches)"
            >
              {{ t('importer.proposals.discardAll', { n: skipAllPatches.length }) }}
            </button>
            <button
              v-else-if="restoreAllPatches.length"
              type="button"
              :class="LINK_BTN"
              :disabled="proposalsBusy"
              data-test="import-proposals-restore-all"
              @click="emit('patchMany', proposalRestorePatches)"
            >
              {{ t('importer.proposals.restoreAll', { n: restoreAllPatches.length }) }}
            </button>
          </div>
          <template v-if="undefinedCheckins > 0">
            <p
              class="text-[13px] text-ink-2"
              data-test="import-proposals-undefined-hint"
            >
              {{ t('importer.proposals.undefinedCheckinsHint', { n: undefinedCheckins }, undefinedCheckins) }}
            </p>
            <div>
              <button
                type="button"
                :class="LINK_BTN"
                :disabled="proposalsBusy"
                data-test="import-proposals-skip-undefined"
                @click="skipUndefinedCheckins"
              >
                {{ t('importer.proposals.skipUndefinedCheckins', { n: undefinedCheckins }) }}
              </button>
            </div>
          </template>
          <p
            v-if="showProposalsError"
            :class="ALERT"
            role="alert"
            data-test="import-proposals-error"
          >
            {{ proposalsError }}
          </p>
        </div>
        <template v-if="proposalsOpen">
          <ImportActivityDay
            v-for="d in proposalDays"
            :key="`g-${d.date ?? 'none'}`"
            :date="d.date"
            :rows="d.rows"
            :tour-timezone="tourTimezone"
            :types="types"
            :cities="cities"
            :saving="saving"
            :row-errors="rowErrors"
            :selected-id="selectedId"
            :source-documents="sourceDocuments"
            :titles="titles"
            :removed-uuids="removedUuids"
            :sheet="sheet"
            :reextract-enabled="reextractEnabled"
            :day-ids="[]"
            @patch="emit('patch', $event)"
            @city="emit('city', $event)"
            @edit="emit('edit', $event)"
            @omit="emit('omit', $event)"
            @reextract="emit('reextract', $event)"
          >
            <template
              v-if="$slots.expanded"
              #expanded="{ row }"
            >
              <slot
                name="expanded"
                :row="row"
              />
            </template>
          </ImportActivityDay>
        </template>
      </div>

      <!-- Listas -->
      <div
        v-if="showReady"
        class="flex flex-col gap-3"
        data-test="import-activities-ready"
      >
        <button
          type="button"
          class="flex items-center justify-between gap-2 min-h-[44px] lg:min-h-[36px] text-left text-[14px] font-semibold text-ink bg-transparent border-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive rounded-sm"
          :aria-expanded="readyOpen"
          data-test="import-activities-ready-toggle"
          @click="readyOpenChoice = !readyOpen"
        >
          <span>{{ t('importer.activities.ready', { n: readyRows.length }) }}</span>
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="transition-transform text-ink-2"
            :class="readyOpen ? 'rotate-180' : 'rotate-0'"
            aria-hidden="true"
          >
            <polyline points="6 9 12 15 18 9" />
          </svg>
        </button>
        <template v-if="readyOpen">
          <ImportActivityDay
            v-for="d in readyDays"
            :key="`r-${d.date ?? 'none'}`"
            :date="d.date"
            :rows="d.rows"
            :tour-timezone="tourTimezone"
            :types="types"
            :cities="cities"
            :saving="saving"
            :row-errors="rowErrors"
            :selected-id="selectedId"
            :source-documents="sourceDocuments"
            :titles="titles"
            :removed-uuids="removedUuids"
            :sheet="sheet"
            :reextract-enabled="reextractEnabled"
            :day-ids="idsOf(d.date)"
            @patch="emit('patch', $event)"
            @city="emit('city', $event)"
            @edit="emit('edit', $event)"
            @omit="emit('omit', $event)"
            @reextract="emit('reextract', $event)"
          >
            <template
              v-if="$slots.expanded"
              #expanded="{ row }"
            >
              <slot
                name="expanded"
                :row="row"
              />
            </template>
          </ImportActivityDay>
        </template>
      </div>
    </div>
  </div>
</template>
