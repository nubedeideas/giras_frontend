<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { DateTime } from 'luxon'
import { useAdminCosts, type AdminChartmetricUsage } from '@/composables/useAdminCosts'
import { formatMoney } from '@/utils/money'
import { dailySeries, formatCount, formatCountDelta, formatShare } from '@/utils/adminCosts'
import AdminState from '@/components/admin/AdminState.vue'
import AdminStatCard from '@/components/admin/AdminStatCard.vue'
import TrackingSinceNote from '@/components/admin/costs/TrackingSinceNote.vue'

/**
 * Sección Chartmetric de Costes (spec panel admin v2, §4.7): tarjetas del mes, tabla por endpoint
 * y serie diaria con barras CSS. El mes (`AAAA-MM`, UTC) lo manda `CostsTab`; carga independiente.
 */
/** `month`: `null` hasta conocer el mes del servidor (primera carga sin `?month=`). */
const props = defineProps<{ month: string | null; serverMonth?: string | null }>()
const emit = defineEmits<{ serverMonth: [month: string] }>()

const { t, locale } = useI18n()
const api = useAdminCosts()

const data = ref<AdminChartmetricUsage | null>(null)
const loading = ref(false)
const loadError = ref('')
let request = 0
/** Mes de la última petición: «Reintentar» repite esa. */
let lastMonth: string | undefined = props.month ?? undefined

/** `target` sin valor = sin `?month=` (mes en curso del servidor, UTC). */
async function load(target: string | undefined = props.month ?? undefined) {
  const id = ++request
  lastMonth = target
  loading.value = true
  loadError.value = ''
  try {
    const res = await api.chartmetric(target)
    if (id !== request) return
    data.value = res
    if (target === undefined) emit('serverMonth', res.month)
  } catch (e) {
    if (id !== request) return
    data.value = null
    loadError.value =
      e instanceof Error && e.message ? e.message : t('admin.costs.chartmetric.error')
  } finally {
    if (id === request) loading.value = false
  }
}

watch(
  () => props.month,
  (m) => {
    if (!m) return
    // `CostsTab` acaba de adoptar el mes del servidor: la petición sin `month` ya es (o será) de
    // ese mes y no se repite; si falló, «Reintentar» pedirá ya ese mes. Otro mes (elegido por el
    // usuario) sí carga.
    if (lastMonth === undefined && m === props.serverMonth) {
      lastMonth = m
      return
    }
    void load(m)
  }
)
onMounted(() => load())
onBeforeUnmount(() => {
  request++
})

function retry() {
  void load(lastMonth)
}

const usd = (amount: string | null | undefined) => formatMoney(amount, 'USD', locale.value)
const count = (n: number) => formatCount(n, locale.value)

/** Sin token en el entorno y sin nada registrado: solo el aviso. */
const notConfigured = computed(
  () => !!data.value && !loading.value && !data.value.configured && data.value.totals.calls === 0
)

const cardsLoading = computed(() => loading.value || !data.value)

const cards = computed(() => {
  const s = data.value
  if (!s) {
    return (['calls', 'errors', 'rateLimited', 'costPerCall'] as const).map((key) => ({
      key,
      value: '',
      sub: '',
      tone: 'default' as const,
    }))
  }
  const x = s.totals
  const feeMissing = s.monthly_fee_usd === null
  return [
    {
      key: 'calls' as const,
      value: count(x.calls),
      sub: t('admin.costs.vsPrevious', {
        delta: formatCountDelta(x.calls, s.previous_month_calls, locale.value),
      }),
      tone: 'default' as const,
    },
    {
      key: 'errors' as const,
      value: count(x.errors),
      sub: '',
      tone: x.errors > 0 ? ('negative' as const) : ('default' as const),
    },
    {
      key: 'rateLimited' as const,
      value: count(x.rate_limited),
      sub: '',
      tone: x.rate_limited > 0 ? ('negative' as const) : ('default' as const),
    },
    {
      key: 'costPerCall' as const,
      value:
        feeMissing || s.cost_per_call_usd === null
          ? '—'
          : // 4 decimales: 0,0149 no puede salir como 0,01.
            formatMoney(s.cost_per_call_usd, 'USD', locale.value, 4),
      sub: feeMissing
        ? t('admin.costs.chartmetric.feeMissing')
        : t('admin.costs.chartmetric.feeSub', { fee: usd(s.monthly_fee_usd) }),
      tone: 'default' as const,
    },
  ]
})

const endpoints = computed(() => {
  const s = data.value
  if (!s) return []
  return [...s.by_endpoint].sort((a, b) => b.calls - a.calls)
})

const bars = computed(() => (data.value ? dailySeries(data.value.month, data.value.daily) : []))

function dayLabel(date: string): string {
  const d = DateTime.fromISO(date, { zone: 'utc' })
  return d.isValid ? d.setLocale(locale.value).toFormat('d LLL') : date
}

function barTitle(date: string, calls: number): string {
  return t('admin.costs.chartmetric.dailyBar', { date: dayLabel(date), n: count(calls) }, calls)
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
            :label="t(`admin.costs.chartmetric.${c.key}`)"
            :value="c.value"
            :sub="cardsLoading ? '' : c.sub"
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
          {{ t('admin.costs.chartmetric.noCalls') }}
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
              {{ t('admin.costs.chartmetric.daily') }}
            </p>
            <div
              class="flex items-end gap-px h-28"
              aria-hidden="true"
              data-testid="chartmetric-daily-bars"
            >
              <div
                v-for="bar in bars"
                :key="bar.date"
                class="flex-1 min-w-0 h-full flex items-end"
                :title="barTitle(bar.date, bar.calls)"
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
              <span>{{ dayLabel(bars[0].date) }}</span>
              <span>{{ dayLabel(bars[bars.length - 1].date) }}</span>
            </div>
            <!-- Los mismos datos para lectores de pantalla. -->
            <table
              class="sr-only"
              data-testid="chartmetric-daily-table"
            >
              <caption>{{ t('admin.costs.chartmetric.daily') }}</caption>
              <thead>
                <tr>
                  <th scope="col">
                    {{ t('admin.costs.chartmetric.columns.day') }}
                  </th>
                  <th scope="col">
                    {{ t('admin.costs.chartmetric.columns.calls') }}
                  </th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="bar in bars"
                  :key="bar.date"
                >
                  <th scope="row">
                    {{ dayLabel(bar.date) }}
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
