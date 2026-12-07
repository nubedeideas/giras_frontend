<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter, type LocationQuery } from 'vue-router'
import { DateTime } from 'luxon'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import CostsPeriodPicker from '@/components/admin/costs/CostsPeriodPicker.vue'
import TwilioCostsSection from '@/components/admin/costs/TwilioCostsSection.vue'
import AiCostsSection from '@/components/admin/costs/AiCostsSection.vue'
import ChartmetricSection from '@/components/admin/costs/ChartmetricSection.vue'
import type { ServerPeriodInfo } from '@/composables/useCostsPeriodSection'
import {
  hasPeriodQuery,
  parsePeriodQuery,
  periodKey,
  periodQuery,
  type CostsPeriod,
} from '@/utils/adminPeriod'

/**
 * Pestaña «Costes» del Panel Admin (spec 2026-12-04 panel admin v2, §4.7; periodo de la spec
 * 2026-12-06 panel admin ajustes, §4.1): un único selector de periodo (mes o rango de días UTC)
 * que manda en las tres secciones. Cada sección carga por su cuenta, con su guardia de respuesta
 * obsoleta y su reintento: un error en una no tapa las otras. `tour` / `openDiscrepancies` llegan
 * de `?tour=` y `?section=discrepancies` (solo Twilio).
 *
 * El periodo vive en la URL (`?month=AAAA-MM` o `?from&to`) para poder compartir el enlace. Sin
 * nada en la URL, las secciones arrancan sin periodo y la primera respuesta fija el del servidor
 * (mes en curso), no el del reloj del cliente. El día del servidor (`period.today`) es la base de
 * los atajos y el tope del selector. Un periodo no válido en la URL se descarta (mes del servidor)
 * con un aviso; si el backend lo rechaza (400, p. ej. fechas futuras), igual.
 */
defineProps<{ tour?: string | null; openDiscrepancies?: boolean }>()
const emit = defineEmits<{ clearTour: [] }>()

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

const PERIOD_PARAMS = ['month', 'from', 'to']

/** `null` hasta conocer el periodo del servidor (si la URL no trae uno válido). */
const period = ref<CostsPeriod | null>(parsePeriodQuery(route.query))
/** Periodo por defecto del servidor (la primera respuesta sin periodo). */
const serverPeriod = ref<CostsPeriod | null>(null)
const serverToday = ref<string | null>(null)
const serverMonth = ref<string | null>(null)
/** La URL traía un periodo no válido o el backend lo rechazó. */
const invalidNotice = ref(hasPeriodQuery(route.query) && !period.value)

function withoutPeriod(query: LocationQuery): LocationQuery {
  const rest = { ...query }
  for (const key of PERIOD_PARAMS) delete rest[key]
  return rest
}

function replaceQuery(query: LocationQuery) {
  void router.replace({ path: route.path, query })
}

onMounted(() => {
  if (invalidNotice.value) replaceQuery(withoutPeriod(route.query))
})

// Atrás/adelante o un enlace dentro de la pestaña: la URL manda.
watch(
  () => periodKey(parsePeriodQuery(route.query)),
  (key) => {
    const parsed = parsePeriodQuery(route.query)
    if (parsed && key !== periodKey(period.value)) period.value = parsed
  }
)

function setPeriod(value: CostsPeriod) {
  invalidNotice.value = false
  if (periodKey(value) === periodKey(period.value)) return
  period.value = value
  replaceQuery({ ...withoutPeriod(route.query), ...periodQuery(value) })
}

function onServerPeriod(info: ServerPeriodInfo) {
  if (info.today && !serverToday.value) {
    serverToday.value = info.today
    serverMonth.value = info.today.slice(0, 7)
  }
  if (!info.isDefault || serverPeriod.value) return
  serverPeriod.value = info.period
  if (!serverMonth.value && info.period.kind === 'month') serverMonth.value = info.period.month
  if (period.value === null) period.value = info.period
}

/** 400 del backend con el periodo actual: vuelve al mes del servidor y lo avisa. */
function onInvalidPeriod(key: string) {
  if (key !== periodKey(period.value)) return
  invalidNotice.value = true
  period.value = serverPeriod.value
  replaceQuery(withoutPeriod(route.query))
}

/**
 * Modelo del selector. Hasta conocer el periodo del servidor, etiqueta provisional con el mes UTC
 * del reloj; si el usuario cambia antes de la primera respuesta, su periodo manda y las respuestas
 * sin periodo se descartan por obsoletas.
 */
const pickerPeriod = computed<CostsPeriod>({
  get: () => period.value ?? { kind: 'month', month: DateTime.utc().toFormat('yyyy-MM') },
  set: setPeriod,
})
</script>

<template>
  <div class="flex flex-col h-full">
    <AdminPageHeader
      :title="t('admin.tabs.costs')"
      :subtitle="t('admin.costs.subtitle')"
      :subtitle-short="t('admin.costs.subtitleShort')"
    >
      <template #actions>
        <CostsPeriodPicker
          v-model="pickerPeriod"
          :today="serverToday"
          :max-month="serverMonth"
        />
      </template>
    </AdminPageHeader>

    <div class="flex-1 min-h-0 overflow-y-auto">
      <div class="px-4 lg:px-6 py-4 space-y-8 max-w-6xl">
        <p
          v-if="invalidNotice"
          role="status"
          data-testid="costs-invalid-period"
          class="bg-pending-bg text-pending-fg rounded p-3 text-[13px]"
        >
          {{ t('admin.costs.invalidPeriod') }}
        </p>
        <TwilioCostsSection
          :period="period"
          :server-period="serverPeriod"
          :tour="tour"
          :open-discrepancies="openDiscrepancies"
          @server-period="onServerPeriod"
          @invalid-period="onInvalidPeriod"
          @clear-tour="emit('clearTour')"
        />
        <AiCostsSection
          :period="period"
          :server-period="serverPeriod"
          @server-period="onServerPeriod"
          @invalid-period="onInvalidPeriod"
        />
        <ChartmetricSection
          :period="period"
          :server-period="serverPeriod"
          @server-period="onServerPeriod"
          @invalid-period="onInvalidPeriod"
        />
      </div>
    </div>
  </div>
</template>
