<script setup lang="ts">
// Sincronización F3 (spec 2026-12-19, §6.3): bloque plegado y de solo lectura «Aplicado
// automáticamente ({n})» con las filas que el backend aplicó solas (`auto_applied`): cambios de hora
// o lugar de actividades ya vinculadas. Va fuera de «Por resolver» y «Listas» y no tiene acciones.
// `count` es el recuento del job (`result.auto_applied`); si falta, se cuentan las filas.
import { computed, ref, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ImportActivityRow } from '@/composables/useImportJobs'
import { clockLabel } from '@/utils/clock'
import { formatDayLabel } from '@/utils/importReview'

const props = withDefaults(
  defineProps<{
    rows: ImportActivityRow[]
    count?: number | null
  }>(),
  { count: null }
)

const { t, locale } = useI18n()
const open = ref(false)
const panelId = useId()

const total = computed(() =>
  typeof props.count === 'number' && props.count > 0 ? props.count : props.rows.length
)

/** Orden del servidor (`scheduled_at`); sin fecha al final. */
const items = computed(() =>
  props.rows.map((r) => ({
    id: r.client_id,
    title: r.title,
    day: r.date ? formatDayLabel(r.date, locale.value) : t('importer.activities.noDate'),
    // `start_time` ya es la hora local de la fila (en su `timezone`): solo se formatea.
    time: r.all_day
      ? t('importer.activities.allDay')
      : r.start_time
        ? clockLabel(`2000-01-01T${r.start_time}`)
        : '',
    place: r.location_name || r.destination_name || '',
  }))
)
</script>

<template>
  <section
    class="rounded-lg border border-line bg-bg-3"
    data-test="import-auto-applied"
  >
    <h2 class="m-0">
      <button
        type="button"
        class="flex w-full min-h-[44px] items-center justify-between gap-3 px-4 py-2 text-left text-[15px] font-semibold text-ink bg-transparent border-none cursor-pointer rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
        :aria-expanded="open"
        :aria-controls="panelId"
        data-test="import-auto-applied-toggle"
        @click="open = !open"
      >
        <span>{{ t('importer.autoApplied.title', { n: total }) }}</span>
        <span
          class="text-[14px] font-normal text-ink-2 transition-transform duration-200"
          :class="open ? 'rotate-180' : 'rotate-0'"
          aria-hidden="true"
        >▾</span>
      </button>
    </h2>
    <div
      v-show="open"
      :id="panelId"
      class="flex flex-col gap-2 px-4 pb-4"
      data-test="import-auto-applied-panel"
    >
      <p class="text-[13px] text-ink-2">
        {{ t('importer.autoApplied.help') }}
      </p>
      <ul
        v-if="items.length"
        class="flex flex-col divide-y divide-line"
      >
        <li
          v-for="item in items"
          :key="item.id"
          class="flex flex-col gap-0.5 py-2 sm:flex-row sm:items-baseline sm:gap-3"
          :data-row="item.id"
          data-test="import-auto-applied-row"
        >
          <span class="shrink-0 font-time tnum text-[13px] text-ink-2 sm:w-36">
            {{ item.day }}<template v-if="item.time"> · {{ item.time }}</template>
          </span>
          <span class="min-w-0 text-[14px] text-ink">
            {{ item.title }}
            <span
              v-if="item.place"
              class="text-ink-2"
            > · {{ item.place }}</span>
          </span>
        </li>
      </ul>
    </div>
  </section>
</template>
