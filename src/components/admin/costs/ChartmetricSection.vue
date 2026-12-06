<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAdminCosts, type AdminChartmetricUsage } from '@/composables/useAdminCosts'
import { formatMoney } from '@/utils/money'
import { dailySeries, formatCount, formatCountDelta, formatShare } from '@/utils/adminCosts'
import {
  bucketDaily,
  formatPeriodDay,
  type BucketUnit,
  type CostsPeriod,
  type PeriodBar,
} from '@/utils/adminPeriod'
import {
  useCostsPeriodSection,
  type ServerPeriodInfo,
} from '@/composables/useCostsPeriodSection'
import AdminState from '@/components/admin/AdminState.vue'
import AdminStatCard from '@/components/admin/AdminStatCard.vue'
import TrackingSinceNote from '@/components/admin/costs/TrackingSinceNote.vue'

/**
 * Sección Chartmetric de Costes (spec panel admin v2, §4.7; periodo de la spec 2026-12-06 panel
 * admin ajustes, §4.1): tarjetas del periodo, tabla por endpoint y serie con barras CSS (por día,
 * semana o mes según el largo, `bucketDaily`). El periodo lo manda `CostsTab`; carga independiente.
 * La cuota mensual se prorratea por días en un rango (`fee_usd`); `monthly_fee_usd` está obsoleto.
 */
const props = defineProps<{
  /** `null` hasta conocer el periodo del servidor (primera carga sin periodo). */
  period: CostsPeriod | null
  serverPeriod?: CostsPeriod | null
}>()
const emit = defineEmits<{ serverPeriod: [info: ServerPeriodInfo]; invalidPeriod: [key: string] }>()

const { t, locale } = useI18n()
const api = useAdminCosts()

const { data, loading, loadError, retry } = useCostsPeriodSection<AdminChartmetricUsage>({
  period: () => props.period,
  serverPeriod: () => props.serverPeriod,
  fetch: (query) => api.chartmetric(query),
  fallbackError: () => t('admin.costs.chartmetric.error'),
  onServerPeriod: (info) => emit('serverPeriod', info),
  onInvalidPeriod: (key) => emit('invalidPeriod', key),
})

const isRange = computed(() => data.value?.period?.kind === 'range')

const usd = (amount: string | null | undefined) => formatMoney(amount, 'USD', locale.value)
const count = (n: number) => formatCount(n, locale.value)

/** Sin token en el entorno y sin nada registrado: solo el aviso. */
const notConfigured = computed(
  () => !!data.value && !loading.value && !data.value.configured && data.value.totals.calls === 0
)

const cardsLoading = computed(() => loading.value || !data.value)

/** `title` con las fechas del periodo anterior. */
const previousTitle = computed(() => {
  const prev = data.value?.period?.previous
  if (!prev) return ''
  return t('admin.costs.period.previousTitle', {
    from: formatPeriodDay(prev.from, locale.value),
    to: formatPeriodDay(prev.to, locale.value),
  })
})

type CardKey = 'calls' | 'errors' | 'rateLimited' | 'costPerCall'
interface Card {
  key: CardKey
  label: string
  value: string
  sub: string
  subTitle: string
  tone: 'default' | 'negative'
}

/**
 * Tarjeta de coste por llamada: «Cuota sin configurar» solo sin cuota en el entorno
 * (`fee_configured_usd` nulo); con cuota y nada imputado (`fee_usd` 0, p. ej. un mes pasado sin
 * llamadas), «Sin cuota imputada»; en un rango, la cuota se prorratea por días.
 */
function feeCard(s: AdminChartmetricUsage): Pick<Card, 'value' | 'sub'> {
  if (s.fee_configured_usd === null) {
    return { value: '—', sub: t('admin.costs.chartmetric.feeMissing') }
  }
  if (s.fee_usd === null || Number(s.fee_usd) === 0) {
    return { value: '—', sub: t('admin.costs.chartmetric.noFeeImputed') }
  }
  return {
    value:
      s.cost_per_call_usd === null
        ? '—'
        : // 4 decimales: 0,0149 no puede salir como 0,01.
          formatMoney(s.cost_per_call_usd, 'USD', locale.value, 4),
    sub: isRange.value
      ? t('admin.costs.chartmetric.feeProrated', { fee: usd(s.fee_configured_usd) })
      : t('admin.costs.chartmetric.feeSub', { fee: usd(s.fee_usd) }),
  }
}

const cards = computed<Card[]>(() => {
  const s = data.value
  if (!s) {
    return (['calls', 'errors', 'rateLimited', 'costPerCall'] as const).map((key) => ({
      key,
      label: t(`admin.costs.chartmetric.${key}`),
      value: '',
      sub: '',
      subTitle: '',
      tone: 'default' as const,
    }))
  }
  const x = s.totals
  return [
    {
      key: 'calls',
      label: t(
        isRange.value ? 'admin.costs.chartmetric.callsPeriod' : 'admin.costs.chartmetric.calls'
      ),
      value: count(x.calls),
      sub: t(isRange.value ? 'admin.costs.period.vsPrevious' : 'admin.costs.vsPrevious', {
        delta: formatCountDelta(x.calls, s.previous_month_calls, locale.value),
      }),
      subTitle: previousTitle.value,
      tone: 'default',
    },
    {
      key: 'errors',
      label: t('admin.costs.chartmetric.errors'),
      value: count(x.errors),
      sub: '',
      subTitle: '',
      tone: x.errors > 0 ? 'negative' : 'default',
    },
    {
      key: 'rateLimited',
      label: t('admin.costs.chartmetric.rateLimited'),
      value: count(x.rate_limited),
      sub: '',
      subTitle: '',
      tone: x.rate_limited > 0 ? 'negative' : 'default',
    },
    {
      key: 'costPerCall',
      label: t('admin.costs.chartmetric.costPerCall'),
      ...feeCard(s),
      subTitle: '',
      tone: 'default',
    },
  ]
})

const endpoints = computed(() => {
  const s = data.value
  if (!s) return []
  return [...s.by_endpoint].sort((a, b) => b.calls - a.calls)
})

/**
 * Serie del periodo: por día hasta 62 días, por semana ISO hasta 186 y por mes el resto. En el
 * periodo en curso se corta en hoy (UTC, del servidor) para no pintar días futuros vacíos.
 */
const series = computed<{ unit: BucketUnit; bars: PeriodBar[] }>(() => {
  const s = data.value
  if (!s) return { unit: 'day', bars: [] }
  const p = s.period
  if (p) {
    const to = p.today && p.today < p.to ? p.today : p.to
    return bucketDaily(s.daily, p.from, to < p.from ? p.from : to)
  }
  // Backend sin bloque `period`: la serie del mes como antes.
  const days = s.month ? dailySeries(s.month, s.daily) : []
  return {
    unit: 'day',
    bars: days.map((d) => ({ from: d.date, to: d.date, calls: d.calls, pct: d.pct })),
  }
})
const bars = computed(() => series.value.bars)

const SERIES_TITLE: Record<BucketUnit, string> = {
  day: 'admin.costs.chartmetric.daily',
  week: 'admin.costs.chartmetric.weekly',
  month: 'admin.costs.chartmetric.monthly',
}
const SERIES_COLUMN: Record<BucketUnit, string> = {
  day: 'admin.costs.chartmetric.columns.day',
  week: 'admin.costs.chartmetric.columns.week',
  month: 'admin.costs.chartmetric.columns.month',
}

function barLabel(bar: PeriodBar): string {
  const unit = series.value.unit
  if (unit === 'month') return formatPeriodDay(bar.from, locale.value, 'LLL yyyy')
  if (unit === 'week' && bar.from !== bar.to) {
    const a = formatPeriodDay(bar.from, locale.value, 'd LLL')
    const b = formatPeriodDay(bar.to, locale.value, 'd LLL')
    return `${a} – ${b}`
  }
  return formatPeriodDay(bar.from, locale.value, 'd LLL')
}

function barTitle(bar: PeriodBar): string {
  return t(
    'admin.costs.chartmetric.dailyBar',
    { date: barLabel(bar), n: count(bar.calls) },
    bar.calls
  )
}

const th = 'font-semibold py-1.5 px-2 whitespace-nowrap'
const num = 'py-2 px-2 text-right font-time tnum whitespace-nowrap'
const box = 'bg-bg-3 border border-line rounded-lg p-[14px_16px] min-w-0'
const eyebrow = 'text-[11px] font-bold text-ink-2 tracking-[1px] uppercase mb-2.5'
</script>

<template>
  <section
    class="space-y-3"
    aria-labelledby="costs-chartmetric-title"
    data-testid="costs-chartmetric"
  >
    <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2
        id="costs-chartmetric-title"
        class="text-[15px] font-bold text-ink"
      >
        {{ t('admin.costs.sections.chartmetric') }}
      </h2>
      <TrackingSinceNote
        v-if="data?.tracking_since"
        keypath="admin.costs.chartmetric.trackingSince"
        :date="data.tracking_since"
      />
    </div>

    <AdminState
      :loading="loading && !data"
      :error="loadError"
      :empty="notConfigured"
      :empty-text="t('admin.costs.chartmetric.notConfigured')"
      :skeleton-rows="3"
      @retry="retry"
    >
      <div
        class="space-y-3"
        :aria-busy="loading"
      >
        <p
          v-if="data && !data.configured && !loading"
          data-testid="chartmetric-not-configured-note"
          role="status"
          class="bg-pending-bg text-pending-fg rounded p-3 text-[13px]"
        >
          {{ t('admin.costs.chartmetric.notConfigured') }}
        </p>

        <div class="grid grid-cols-2 lg:grid-cols-4 gap-2">
          <AdminStatCard
            v-for="c in cards"
            :key="c.key"
            :data-testid="`chartmetric-card-${c.key}`"
            :label="c.label"
            :value="c.value"
            :sub="cardsLoading ? '' : c.sub"
            :sub-title="c.subTitle"
            :tone="c.tone"
            :loading="cardsLoading"
          />
        </div>

        <AdminState
          v-if="loading || !data"
          loading
          :skeleton-rows="2"
        />
        <p
          v-else-if="data.totals.calls === 0"
          data-testid="chartmetric-no-calls"
          class="text-center py-6 text-ink-2 text-[14px]"
        >
          {{
            t(isRange ? 'admin.costs.chartmetric.noCallsPeriod' : 'admin.costs.chartmetric.noCalls')
          }}
        </p>
        <div
          v-else
          class="grid grid-cols-1 xl:grid-cols-2 gap-3"
        >
          <!-- Por endpoint -->
          <div :class="box">
            <p :class="eyebrow">
              {{ t('admin.costs.chartmetric.byEndpoint') }}
            </p>
            <div class="overflow-x-auto -mx-2">
              <table
                class="w-full text-[13px] min-w-[480px]"
                data-testid="chartmetric-by-endpoint"
              >
                <thead>
                  <tr class="text-[11px] text-ink-2 uppercase tracking-[0.5px]">
                    <th
                      scope="col"
                      :class="[th, 'text-left']"
                    >
                      {{ t('admin.costs.chartmetric.columns.endpoint') }}
                    </th>
                    <th
                      scope="col"
                      :class="[th, 'text-right']"
                    >
                      {{ t('admin.costs.chartmetric.columns.calls') }}
                    </th>
                    <th
                      scope="col"
                      :class="[th, 'text-right']"
                    >
                      {{ t('admin.costs.chartmetric.columns.errors') }}
                    </th>
                    <th
                      scope="col"
                      :class="[th, 'text-right']"
                    >
                      {{ t('admin.costs.chartmetric.columns.rateLimited') }}
                    </th>
                    <th
                      scope="col"
                      :class="[th, 'text-right']"
                    >
                      {{ t('admin.costs.chartmetric.share') }}
                    </th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-line">
                  <tr
                    v-for="row in endpoints"
                    :key="row.endpoint"
                    data-testid="chartmetric-endpoint-row"
                  >
                    <th
                      scope="row"
                      class="py-2 px-2 text-left font-normal text-ink break-all"
                    >
                      {{ row.endpoint }}
                    </th>
                    <td :class="[num, 'text-ink']">
                      {{ count(row.calls) }}
                    </td>
                    <td :class="[num, row.errors > 0 ? 'text-failed-fg' : 'text-ink-2']">
                      {{ count(row.errors) }}
                    </td>
                    <td :class="[num, row.rate_limited > 0 ? 'text-failed-fg' : 'text-ink-2']">
                      {{ count(row.rate_limited) }}
                    </td>
                    <td
                      :class="[num, 'text-ink-2']"
                      data-testid="chartmetric-endpoint-share"
                    >
                      {{ formatShare(row.calls, data.totals.calls, locale) }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>

          <!-- Por día -->
          <div :class="box">
            <p :class="eyebrow">
              {{ t(SERIES_TITLE[series.unit]) }}
            </p>
            <div
              class="flex items-end gap-px h-28"
              aria-hidden="true"
              data-testid="chartmetric-daily-bars"
            >
              <div
                v-for="bar in bars"
                :key="bar.from"
                class="flex-1 min-w-0 h-full flex items-end"
                :title="barTitle(bar)"
              >
                <div
                  data-testid="chartmetric-daily-bar"
                  class="w-full rounded-t-sm"
                  :class="bar.calls > 0 ? 'bg-olive' : 'bg-line'"
                  :style="{ height: bar.calls > 0 ? `${Math.max(bar.pct, 2)}%` : '1px' }"
                />
              </div>
            </div>
            <div
              v-if="bars.length"
              class="flex justify-between mt-1 text-[12px] text-ink-3 font-time tnum"
              aria-hidden="true"
            >
              <span>{{ barLabel(bars[0]) }}</span>
              <span>{{ barLabel(bars[bars.length - 1]) }}</span>
            </div>
            <!-- Los mismos datos para lectores de pantalla. -->
            <table
              class="sr-only"
              data-testid="chartmetric-daily-table"
            >
              <caption>{{ t(SERIES_TITLE[series.unit]) }}</caption>
              <thead>
                <tr>
                  <th scope="col">
                    {{ t(SERIES_COLUMN[series.unit]) }}
                  </th>
                  <th scope="col">
                    {{ t('admin.costs.chartmetric.columns.calls') }}
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="bar in bars"
                  :key="bar.from"
                >
                  <th scope="row">
                    {{ barLabel(bar) }}
                  </th>
                  <td>{{ bar.calls }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </AdminState>
  </section>
</template>
