<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { DateTime } from 'luxon'
import MonthPicker from '@/components/ui/MonthPicker.vue'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import TwilioCostsSection from '@/components/admin/costs/TwilioCostsSection.vue'
import AiCostsSection from '@/components/admin/costs/AiCostsSection.vue'
import ChartmetricSection from '@/components/admin/costs/ChartmetricSection.vue'

/**
 * Pestaña «Costes» del Panel Admin (spec 2026-12-04 panel admin v2, §4.7): un único selector de
 * mes (UTC, como la factura de Twilio) que manda en las tres secciones. Cada sección carga por su
 * cuenta, con su guardia de respuesta obsoleta y su reintento: un error en una no tapa las otras.
 * `tour` / `openDiscrepancies` llegan de `?tour=` y `?section=discrepancies` (solo Twilio).
 *
 * Mes inicial: el del servidor, no el del reloj del cliente (que podría ir adelantado y pedir un
 * mes futuro, 400 `invalid_month`). Las tres secciones arrancan sin `?month=`; la primera
 * respuesta fija `month` y `serverMonth` (tope del selector) y las secciones no vuelven a cargar.
 */
defineProps<{ tour?: string | null; openDiscrepancies?: boolean }>()
const emit = defineEmits<{ clearTour: [] }>()

const { t } = useI18n()

const MONTH_FORMAT = 'yyyy-MM'

/** `null` hasta la primera respuesta (mes del servidor). */
const month = ref<string | null>(null)
const serverMonth = ref<string | null>(null)

function onServerMonth(value: string) {
  if (serverMonth.value || !value) return
  serverMonth.value = value
  if (month.value === null) month.value = value
}

/**
 * Etiqueta provisional del selector hasta conocer el mes del servidor. Si el usuario navega antes
 * de la primera respuesta, ese mes manda y las respuestas sin `month` se descartan por obsoletas.
 */
const pickerMonth = computed({
  get: () => month.value ?? DateTime.utc().toFormat(MONTH_FORMAT),
  set: (value: string) => {
    month.value = value
  },
})
</script>

<template>
  <div class="flex flex-col h-full">
    <AdminPageHeader
      :title="t('admin.tabs.costs')"
      :subtitle="t('admin.costs.subtitle')"
    >
      <template #actions>
        <MonthPicker
          v-model="pickerMonth"
          :max="serverMonth ?? undefined"
        />
      </template>
    </AdminPageHeader>

    <div class="flex-1 min-h-0 overflow-y-auto">
      <div class="px-4 lg:px-6 py-4 space-y-8 max-w-6xl">
        <TwilioCostsSection
          :month="month"
          :server-month="serverMonth"
          :tour="tour"
          :open-discrepancies="openDiscrepancies"
          @server-month="onServerMonth"
          @clear-tour="emit('clearTour')"
        />
        <AiCostsSection
          :month="month"
          :server-month="serverMonth"
          @server-month="onServerMonth"
        />
        <ChartmetricSection
          :month="month"
          :server-month="serverMonth"
          @server-month="onServerMonth"
        />
      </div>
    </div>
  </div>
</template>
