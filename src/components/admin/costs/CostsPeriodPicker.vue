<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AdminSelect from '@/components/admin/AdminSelect.vue'
import MonthPicker from '@/components/ui/MonthPicker.vue'
import {
  formatPeriodDay,
  isPeriodDay,
  monthBounds,
  periodPreset,
  presetRange,
  rangeError,
  type CostsPeriod,
  type PeriodPreset,
} from '@/utils/adminPeriod'

/**
 * Selector de periodo de Costes (spec 2026-12-06 panel admin ajustes, §4.1): Mes (con el
 * `MonthPicker`, tope = mes del servidor), Últimos 30 días, Últimos 90 días, Este año o
 * Personalizado (dos fechas, máximo 366 días). Los atajos salen del día del servidor (`today`,
 * `period.today` de la primera respuesta), nunca del reloj del navegador: hasta tenerlo solo está
 * activo «Mes», y con el `MonthPicker` deshabilitado (su tope es el mes del navegador). Un rango personalizado inválido se marca en línea y no se emite.
 */
const model = defineModel<CostsPeriod>({ required: true })
const props = defineProps<{
  /** Día UTC del servidor (`AAAA-MM-DD`); `null` hasta la primera respuesta. */
  today: string | null
  /** Mes del servidor: tope del `MonthPicker`. */
  maxMonth: string | null
}>()

const { t, locale } = useI18n()

const PRESETS: PeriodPreset[] = ['month', 'last30', 'last90', 'ytd', 'custom']

/** El usuario eligió «Personalizado»: se mantiene aunque el rango coincida con un atajo. */
const pinnedCustom = ref(false)
const preset = ref<PeriodPreset>(periodPreset(model.value, props.today))

const from = ref('')
const to = ref('')

function syncInputs(period: CostsPeriod) {
  if (period.kind === 'range') {
    from.value = period.from
    to.value = period.to
    return
  }
  const bounds = monthBounds(period.month)
  if (!bounds) return
  from.value = bounds.from
  to.value = props.today && bounds.to > props.today ? props.today : bounds.to
}
syncInputs(model.value)

watch([model, () => props.today], ([period]) => {
  syncInputs(period)
  if (pinnedCustom.value && period.kind === 'range') return
  pinnedCustom.value = false
  preset.value = periodPreset(period, props.today)
})

const options = computed(() =>
  PRESETS.map((value) => ({
    value,
    label: t(`admin.costs.period.presets.${value}`),
    disabled: value !== 'month' && !props.today,
  }))
)

const presetModel = computed<PeriodPreset>({
  get: () => preset.value,
  set: (value) => {
    if (value !== 'month' && !props.today) return
    preset.value = value
    pinnedCustom.value = value === 'custom'
    if (value === 'month') {
      const current = model.value
      const month = current.kind === 'month' ? current.month : current.to.slice(0, 7)
      model.value = { kind: 'month', month }
    } else if (value === 'custom') {
      // Las fechas parten del periodo actual; se emite al cambiar alguna.
      syncInputs(model.value)
    } else if (props.today) {
      model.value = { kind: 'range', ...presetRange(value, props.today) }
    }
  },
})

const monthModel = computed<string>({
  get: () => (model.value.kind === 'month' ? model.value.month : model.value.to.slice(0, 7)),
  set: (month) => {
    model.value = { kind: 'month', month }
  },
})

const error = computed(() =>
  isPeriodDay(from.value) && isPeriodDay(to.value)
    ? rangeError(from.value, to.value, props.today)
    : null
)

function onDate(which: 'from' | 'to', event: Event) {
  const value = (event.target as HTMLInputElement).value
  if (which === 'from') from.value = value
  else to.value = value
  if (!isPeriodDay(from.value) || !isPeriodDay(to.value) || error.value) return
  const current = model.value
  if (current.kind === 'range' && current.from === from.value && current.to === to.value) return
  model.value = { kind: 'range', from: from.value, to: to.value }
}

/** Fechas del atajo elegido, para que se vea qué periodo es. */
const presetLabel = computed(() => {
  const p = model.value
  if (p.kind !== 'range') return ''
  return `${formatPeriodDay(p.from, locale.value)} – ${formatPeriodDay(p.to, locale.value)}`
})

const dateInput =
  'bg-bg-3 border border-line rounded-sm px-3 py-1.5 min-h-[44px] lg:min-h-0 lg:h-9 text-[13px] text-ink font-time tnum outline-none focus-visible:border-olive focus-visible:ring-2 focus-visible:ring-olive'
</script>

<template>
  <div
    class="flex flex-wrap items-center gap-2"
    data-testid="costs-period-picker"
  >
    <AdminSelect
      v-model="presetModel"
      :options="options"
      :label="t('admin.costs.period.label')"
      data-testid="period-preset"
    />
    <MonthPicker
      v-if="preset === 'month'"
      v-model="monthModel"
      :max="maxMonth ?? undefined"
      :disabled="!today"
    />
    <template v-else-if="preset === 'custom'">
      <input
        type="date"
        :value="from"
        :max="to || today || undefined"
        :aria-label="t('admin.costs.period.from')"
        :aria-invalid="!!error"
        :class="dateInput"
        data-testid="period-from"
        @change="onDate('from', $event)"
      >
      <input
        type="date"
        :value="to"
        :min="from || undefined"
        :max="today ?? undefined"
        :aria-label="t('admin.costs.period.to')"
        :aria-invalid="!!error"
        :class="dateInput"
        data-testid="period-to"
        @change="onDate('to', $event)"
      >
    </template>
    <span
      v-else
      class="font-time tnum text-[13px] text-ink-2"
      data-testid="period-range-label"
    >{{ presetLabel }}</span>
    <p
      v-if="preset === 'custom' && error"
      role="alert"
      class="basis-full text-[13px] text-failed-fg"
      data-testid="period-error"
    >
      {{ t(`admin.costs.period.${error}`) }}
    </p>
  </div>
</template>
