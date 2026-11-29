<script setup lang="ts">
// "Volver a leer" de la revisión (F5b-2 §4.5): "¿Qué ha salido mal?" con pistas opcionales (año,
// orden de las fechas, tipo de documento, ciudad o zona y otra indicación) y el ámbito en texto
// (esta fila, las de este día o todo el documento). Sin ninguna pista el botón queda desactivado
// (`hints_required`). La vista hace la petición (espera a la cola de PATCH) y devuelve `busy` y el
// error ya traducido: al fallar, el modal sigue abierto con el error. `AppModal` no se cierra al
// pulsar fuera: X y Cancelar emiten `close` (C8).
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppModal from '@/components/ui/AppModal.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import {
  IMPORT_REEXTRACT_DOC_KINDS,
  type ImportReextractDocKind,
  type ImportReextractHints,
} from '@/composables/useImportJobs'

/** Topes del contrato (§3.6.1): `place` ≤ 80; `text` ≤ 200 en el front. */
const REEXTRACT_PLACE_MAX = 80
const REEXTRACT_TEXT_MAX = 200

type ReextractModalScope = 'row' | 'day' | 'all'

const props = withDefaults(
  defineProps<{
    show: boolean
    scope: ReextractModalScope
    /** Filas del ámbito (para "Las {n} filas de este día"). */
    rowCount?: number
    /** Años que admite la pista (los de la gira ±1). */
    years?: number[]
    busy?: boolean
    /** Error de la petición, ya traducido. */
    error?: string
  }>(),
  { rowCount: 0, years: () => [], busy: false, error: '' }
)
const emit = defineEmits<{ close: []; submit: [hints: ImportReextractHints] }>()

const { t } = useI18n()

const year = ref('')
const order = ref<'' | 'dmy' | 'mdy'>('')
const kind = ref<'' | ImportReextractDocKind>('')
const place = ref('')
const text = ref('')

// Cada vez que se abre, sin las pistas de la vez anterior.
watch(
  () => props.show,
  (open) => {
    if (!open) return
    year.value = ''
    order.value = ''
    kind.value = ''
    place.value = ''
    text.value = ''
  },
  { immediate: true }
)

const hints = computed<ImportReextractHints>(() => {
  const h: ImportReextractHints = {}
  const y = Number(year.value)
  if (year.value && Number.isInteger(y)) h.year = y
  if (order.value) h.date_order = order.value
  if (kind.value) h.doc_kind = kind.value
  const p = place.value.trim()
  if (p) h.place = p.slice(0, REEXTRACT_PLACE_MAX)
  const x = text.value.trim()
  if (x) h.text = x.slice(0, REEXTRACT_TEXT_MAX)
  return h
})

const hasHints = computed(() => Object.keys(hints.value).length > 0)
const canSubmit = computed(() => hasHints.value && !props.busy)

const scopeText = computed(() => {
  if (props.scope === 'row') return t('importer.reextract.scopeRow')
  if (props.scope === 'day') {
    return t('importer.reextract.scopeDay', { n: props.rowCount }, props.rowCount)
  }
  return t('importer.reextract.scopeAll')
})

function submit() {
  if (!canSubmit.value) return
  emit('submit', hints.value)
}

function close() {
  emit('close')
}

const FIELD =
  'w-full min-h-[44px] lg:min-h-[36px] rounded-sm border border-line-2 bg-bg-3 px-3 text-[15px] lg:text-[14px] text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive disabled:opacity-50'
const LABEL = 'flex flex-col gap-1 text-[13px] font-medium text-ink-2'
</script>

<template>
  <AppModal
    :show="show"
    @close="close"
  >
    <button
      type="button"
      class="absolute top-3 right-3 flex items-center justify-center w-[44px] h-[44px] lg:w-8 lg:h-8 rounded-sm border border-line bg-bg-2 text-ink-2 cursor-pointer hover:bg-glass-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
      :aria-label="t('common.close')"
      data-test="reextract-close"
      @click="close"
    >
      <svg
        width="11"
        height="11"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        aria-hidden="true"
      >
        <line
          x1="18"
          y1="6"
          x2="6"
          y2="18"
        /><line
          x1="6"
          y1="6"
          x2="18"
          y2="18"
        />
      </svg>
    </button>

    <form
      class="flex flex-col gap-4"
      data-test="reextract-modal"
      @submit.prevent="submit"
    >
      <div class="pr-12">
        <p class="text-[17px] font-bold text-ink">
          {{ t('importer.reextract.title') }}
        </p>
        <p
          class="mt-0.5 text-[14px] text-ink-2"
          data-test="reextract-scope"
        >
          {{ scopeText }}
        </p>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <label :class="LABEL">
          {{ t('importer.reextract.year') }}
          <select
            v-model="year"
            :class="FIELD"
            :disabled="busy"
            data-test="reextract-year"
          >
            <option value="">{{ t('importer.reextract.noHint') }}</option>
            <option
              v-for="y in years"
              :key="y"
              :value="String(y)"
            >
              {{ y }}
            </option>
          </select>
        </label>

        <label :class="LABEL">
          {{ t('importer.reextract.order') }}
          <select
            v-model="order"
            :class="FIELD"
            :disabled="busy"
            data-test="reextract-order"
          >
            <option value="">{{ t('importer.reextract.noHint') }}</option>
            <option value="dmy">{{ t('importer.dateOrder.orderNames.dmy') }}</option>
            <option value="mdy">{{ t('importer.dateOrder.orderNames.mdy') }}</option>
          </select>
        </label>

        <label :class="LABEL">
          {{ t('importer.reextract.kind') }}
          <select
            v-model="kind"
            :class="FIELD"
            :disabled="busy"
            data-test="reextract-kind"
          >
            <option value="">{{ t('importer.reextract.noHint') }}</option>
            <option
              v-for="k in IMPORT_REEXTRACT_DOC_KINDS"
              :key="k"
              :value="k"
            >
              {{ t(`importer.reextract.kinds.${k}`) }}
            </option>
          </select>
        </label>

        <label :class="LABEL">
          {{ t('importer.reextract.place') }}
          <input
            v-model="place"
            type="text"
            :maxlength="REEXTRACT_PLACE_MAX"
            :class="FIELD"
            :disabled="busy"
            autocomplete="off"
            data-test="reextract-place"
          >
        </label>
      </div>

      <label :class="LABEL">
        {{ t('importer.reextract.text') }}
        <textarea
          v-model="text"
          rows="3"
          :maxlength="REEXTRACT_TEXT_MAX"
          class="w-full rounded-sm border border-line-2 bg-bg-3 px-3 py-2 text-[15px] lg:text-[14px] text-ink resize-y focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive disabled:opacity-50"
          :disabled="busy"
          aria-describedby="reextract-text-help"
          data-test="reextract-text"
        />
        <span
          id="reextract-text-help"
          class="flex items-baseline justify-between gap-2 text-[12px] font-normal text-ink-2"
        >
          <span>{{ t('importer.reextract.textHelp') }}</span>
          <span
            class="font-time tnum shrink-0"
            data-test="reextract-count"
          >{{ t('importer.drop.pasteCount', { n: text.length, max: REEXTRACT_TEXT_MAX }) }}</span>
        </span>
      </label>

      <p class="text-[14px] text-ink">
        {{ t('importer.reextract.keepsEdits') }}
      </p>

      <p
        v-if="error"
        class="text-[13px] text-failed-fg rounded-sm bg-failed-bg px-3 py-2"
        role="alert"
        data-test="reextract-error"
      >
        {{ error }}
      </p>

      <div class="flex flex-wrap justify-end gap-2">
        <BtnSecondary
          type="button"
          data-test="reextract-cancel"
          @click="close"
        >
          {{ t('common.cancel') }}
        </BtnSecondary>
        <BtnPrimary
          type="submit"
          class="disabled:opacity-50 disabled:cursor-not-allowed"
          :disabled="!canSubmit"
          data-test="reextract-submit"
        >
          {{ busy ? t('importer.reextract.sending') : t('importer.reextract.submit') }}
        </BtnPrimary>
      </div>
    </form>
  </AppModal>
</template>
