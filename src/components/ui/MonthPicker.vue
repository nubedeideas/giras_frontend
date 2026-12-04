<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { DateTime } from 'luxon'

/**
 * Selector de mes `AAAA-MM` con ‹ ›. `max` (por defecto, el mes UTC en curso) limita el avance:
 * los meses futuros no se pueden elegir. Lo usan Costes y Facturación del Panel Admin.
 */
const model = defineModel<string>({ required: true })
const props = defineProps<{ max?: string }>()

const { t, locale } = useI18n()

const FORMAT = 'yyyy-MM'
const maxMonth = computed(() => props.max ?? DateTime.utc().toFormat(FORMAT))

/** Mes actual del modelo; uno no válido se trata como `max`. */
const current = computed(() => {
  const dt = DateTime.fromFormat(model.value ?? '', FORMAT, { zone: 'utc' })
  return dt.isValid ? dt : DateTime.fromFormat(maxMonth.value, FORMAT, { zone: 'utc' })
})

// `AAAA-MM` se ordena bien como texto.
const canGoNext = computed(() => current.value.toFormat(FORMAT) < maxMonth.value)
const label = computed(() => current.value.setLocale(locale.value).toFormat('LLLL yyyy'))

function prev() {
  model.value = current.value.minus({ months: 1 }).toFormat(FORMAT)
}

function next() {
  if (!canGoNext.value) return
  model.value = current.value.plus({ months: 1 }).toFormat(FORMAT)
}

const BTN =
  'w-11 h-11 lg:w-7 lg:h-7 flex items-center justify-center rounded-full border-none bg-transparent text-ink-2 text-[18px] leading-none cursor-pointer hover:text-ink hover:bg-glass-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive disabled:opacity-40 disabled:cursor-not-allowed'
</script>

<template>
  <div
    class="inline-flex items-center gap-1 bg-bg-3 border border-line rounded-full p-1"
    role="group"
    :aria-label="t('common.monthPicker.label')"
    data-testid="month-picker"
  >
    <button
      type="button"
      data-testid="month-prev"
      :class="BTN"
      :aria-label="t('common.monthPicker.prev')"
      @click="prev"
    >
      <span aria-hidden="true">‹</span>
    </button>
    <span
      data-testid="month-label"
      class="font-time tnum text-[14px] font-medium text-ink px-2 min-w-[132px] text-center"
      aria-live="polite"
    >{{ label }}</span>
    <button
      type="button"
      data-testid="month-next"
      :class="BTN"
      :aria-label="t('common.monthPicker.next')"
      :disabled="!canGoNext"
      @click="next"
    >
      <span aria-hidden="true">›</span>
    </button>
  </div>
</template>
