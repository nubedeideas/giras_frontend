<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { DateTime } from 'luxon'

/**
 * Selector de mes `AAAA-MM` con ‹ ›. `max` (por defecto, el mes UTC en curso) limita el avance:
 * los meses futuros no se pueden elegir. Lo usan Costes y Facturación del Panel Admin.
 * `disabled` bloquea ‹ y › (p. ej. mientras no se conoce el mes del servidor).
 */
const model = defineModel<string>({ required: true })
const props = defineProps<{ max?: string; disabled?: boolean }>()

const { t, locale } = useI18n()

const FORMAT = 'yyyy-MM'
/**
 * Mes UTC en curso, reactivo: un `computed` sobre `DateTime.utc()` se quedaría congelado y, con la
 * pestaña abierta al cambiar de mes, «›» seguiría deshabilitado. Se refresca cada minuto y al
 * pasar el puntero o el foco por el selector.
 */
const nowMonth = ref(DateTime.utc().toFormat(FORMAT))
function refreshNow() {
  nowMonth.value = DateTime.utc().toFormat(FORMAT)
}
const REFRESH_MS = 60_000
let timer: ReturnType<typeof setInterval> | null = null
onMounted(() => {
  timer = setInterval(refreshNow, REFRESH_MS)
})
onBeforeUnmount(() => {
  if (timer) clearInterval(timer)
})

const maxMonth = computed(() => props.max ?? nowMonth.value)

/** Mes actual del modelo; uno no válido se trata como `max`. */
const current = computed(() => {
  const dt = DateTime.fromFormat(model.value ?? '', FORMAT, { zone: 'utc' })
  return dt.isValid ? dt : DateTime.fromFormat(maxMonth.value, FORMAT, { zone: 'utc' })
})

// `AAAA-MM` se ordena bien como texto.
const canGoNext = computed(() => current.value.toFormat(FORMAT) < maxMonth.value)
const label = computed(() => current.value.setLocale(locale.value).toFormat('LLLL yyyy'))

function prev() {
  if (props.disabled) return
  refreshNow()
  model.value = current.value.minus({ months: 1 }).toFormat(FORMAT)
}

function next() {
  refreshNow()
  if (props.disabled || !canGoNext.value) return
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
    @pointerenter="refreshNow"
    @focusin="refreshNow"
  >
    <button
      type="button"
      data-testid="month-prev"
      :class="BTN"
      :aria-label="t('common.monthPicker.prev')"
      :disabled="disabled"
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
      :disabled="disabled || !canGoNext"
      @click="next"
    >
      <span aria-hidden="true">›</span>
    </button>
  </div>
</template>
