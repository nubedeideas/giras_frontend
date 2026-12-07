<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { DateTime } from 'luxon'
import { useAdminBilling, type AdminBillingSummary } from '@/composables/useAdminBilling'
import { formatMoney, formatMoneyDelta } from '@/utils/money'
import MonthPicker from '@/components/ui/MonthPicker.vue'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import AdminState from '@/components/admin/AdminState.vue'
import AdminStatCard from '@/components/admin/AdminStatCard.vue'
import PaymentsList from '@/components/admin/PaymentsList.vue'

/**
 * Pestaña «Facturación» del Panel Admin (spec 2026-12-04 panel admin v2, §4.5): resumen del mes
 * (UTC) con ingresos en EUR y costes en USD, sin tipo de cambio ni beneficio calculado, y debajo
 * el histórico de pagos, que no depende del mes elegido.
 */
const { t, locale } = useI18n()
const api = useAdminBilling()

const MONTH_FORMAT = 'yyyy-MM'
/** Valor provisional para el selector; la primera respuesta lo fija al mes del servidor. */
const month = ref(DateTime.utc().toFormat(MONTH_FORMAT))

const summary = ref<AdminBillingSummary | null>(null)
const loading = ref(false)
const loadError = ref('')
let request = 0
/**
 * Mes de la última petición (`undefined` = sin `month`, el mes en curso del servidor):
 * «Reintentar» repite esa, no la del selector.
 */
let lastMonth: string | undefined
/** `month` se acaba de fijar desde la respuesta: el `watch` no debe volver a cargar. */
let syncingFromServer = false

/** `target` sin valor = sin `?month=` (mes en curso del servidor). */
async function load(target?: string) {
  const id = ++request
  lastMonth = target
  loading.value = true
  loadError.value = ''
  try {
    const data = await api.summary(target)
    if (id !== request) return
    summary.value = data
    if (data.month && data.month !== month.value) {
      syncingFromServer = true
      month.value = data.month
    }
  } catch (e) {
    if (id !== request) return
    summary.value = null
    loadError.value = e instanceof Error && e.message ? e.message : t('admin.billing.error')
  } finally {
    if (id === request) loading.value = false
  }
}

watch(month, () => {
  if (syncingFromServer) {
    syncingFromServer = false
    return
  }
  void load(month.value)
})
// Primera carga sin `month`: el mes por defecto es el del servidor (UTC), no el del reloj del
// cliente, que podría ir adelantado y pedir un mes futuro (400 `invalid_month`).
onMounted(() => load())
onBeforeUnmount(() => {
  request++
})

function retry() {
  void load(lastMonth)
}

// ── Formato ──────────────────────────────────────────────────────────────────

const incomeCurrency = computed(() => summary.value?.income_currency ?? 'EUR')
const costsCurrency = computed(() => summary.value?.costs_currency ?? 'USD')

const eur = (amount: string | null | undefined) =>
  formatMoney(amount, incomeCurrency.value, locale.value)
const usd = (amount: string | null | undefined) =>
  formatMoney(amount, costsCurrency.value, locale.value)

/** Fecha de inicio del registro (UTC), «3 dic 2026». */
function utcDate(iso: string): string {
  const d = DateTime.fromISO(iso, { zone: 'utc' })
  return d.isValid ? d.setLocale(locale.value).toFormat('d LLL yyyy') : iso
}

// ── Tarjetas ─────────────────────────────────────────────────────────────────

/** Mientras no hay resumen (primera carga) o se cambia de mes, las tarjetas van en esqueleto. */
const cardsLoading = computed(() => loading.value || !summary.value)

const incomeCard = computed(() => {
  const s = summary.value
  if (!s) return { value: '', sub: '' }
  return {
    value: eur(s.income.net),
    sub: [
      t('admin.billing.gross', { amount: eur(s.income.gross) }),
      t('admin.billing.refunded', { amount: eur(s.income.refunded) }),
    ].join(' · '),
  }
})

const costsCard = computed(() => {
  const c = summary.value?.costs
  if (!c) return { value: '', sub: '' }
  return {
    value: usd(c.total_usd),
    sub: t('admin.billing.costsSub', {
      twilio: usd(c.twilio.amount_usd),
      ai: usd(c.gemini.amount_usd),
      chartmetric: usd(c.chartmetric.amount_usd),
      infra: usd(c.infra.amount_usd),
    }),
  }
})

const resultCard = computed(() => {
  const s = summary.value
  if (!s) return { income: '', costs: '', sub: '' }
  return {
    income: eur(s.income.net),
    costs: usd(s.costs.total_usd),
    sub: t('admin.billing.vsPrevious', {
      income: formatMoneyDelta(
        s.income.net,
        s.previous.income_net,
        incomeCurrency.value,
        locale.value
      ),
      costs: formatMoneyDelta(
        s.costs.total_usd,
        s.previous.costs_total_usd,
        costsCurrency.value,
        locale.value
      ),
    }),
  }
})

/**
 * Texto de la tarjeta de IA. `tracking_since` es la primera fila `live`, pero `calls` y
 * `amount_usd` incluyen también las filas `backfill`, anteriores a esa fecha: si hay llamadas en
 * el mes, se muestran siempre; «Registro desde…» va de sufijo cuando la fecha cae dentro del mes
 * y sola solo cuando no hay llamadas y el registro empezó después del mes.
 */
function geminiSub(s: AdminBillingSummary): string {
  const g = s.costs.gemini
  const calls = t('admin.billing.cost.calls', { n: g.calls }, g.calls)
  if (!g.tracking_since) return g.calls > 0 ? calls : t('admin.billing.cost.noTracking')
  const since = DateTime.fromISO(g.tracking_since, { zone: 'utc' })
  const start = DateTime.fromFormat(s.month, MONTH_FORMAT, { zone: 'utc' })
  if (!since.isValid || !start.isValid) return calls
  const end = start.plus({ months: 1 })
  const sinceText = t('admin.billing.cost.trackingSince', { date: utcDate(g.tracking_since) })
  if (since > start && since < end) return `${calls} · ${sinceText}`
  if (since >= end && g.calls === 0) return sinceText
  return calls
}

const COST_KEYS = ['twilio', 'gemini', 'chartmetric', 'infra'] as const

const breakdown = computed(() => {
  const s = summary.value
  // Sin resumen (primera carga): las 4 tarjetas en esqueleto.
  if (!s) return COST_KEYS.map((key) => ({ key, value: '', sub: '' }))
  const c = s.costs
  return [
    {
      key: 'twilio',
      value: usd(c.twilio.amount_usd),
      sub: [
        t('admin.billing.cost.messages', { n: c.twilio.messages }, c.twilio.messages),
        // «0 pendientes de precio» no aporta: solo se muestra si hay alguno.
        c.twilio.pending_price_messages > 0
          ? t(
              'admin.billing.cost.pendingPrice',
              { n: c.twilio.pending_price_messages },
              c.twilio.pending_price_messages
            )
          : '',
      ]
        .filter(Boolean)
        .join(', '),
    },
    { key: 'gemini', value: usd(c.gemini.amount_usd), sub: geminiSub(s) },
    {
      key: 'chartmetric',
      value: usd(c.chartmetric.amount_usd),
      sub: c.chartmetric.configured
        ? t('admin.billing.cost.calls', { n: c.chartmetric.calls }, c.chartmetric.calls)
        : t('admin.billing.cost.feeNotConfigured'),
    },
    {
      key: 'infra',
      value: usd(c.infra.amount_usd),
      sub: c.infra.configured
        ? t('admin.billing.cost.fixedMonthly')
        : t('admin.billing.cost.notConfigured'),
    },
  ]
})

// ── Avisos ───────────────────────────────────────────────────────────────────

const unconvertedText = computed(() => {
  const list = summary.value?.income.unconverted ?? []
  if (!list.length) return ''
  return t('admin.billing.unconverted', {
    list: list.map((u) => formatMoney(u.amount, u.currency, locale.value)).join(', '),
  })
})

const testExcluded = computed(() => summary.value?.income.test_payments_excluded ?? 0)

/** Mes sin ningún movimiento (ni pagos, ni de prueba, ni costes). */
const isEmpty = computed(() => {
  const s = summary.value
  if (!s || loading.value) return false
  const i = s.income
  return (
    i.payments === 0 &&
    i.refunded_payments === 0 &&
    i.test_payments_excluded === 0 &&
    i.unconverted.length === 0 &&
    Number(s.costs.total_usd) === 0
  )
})
</script>

<template>
  <div class="flex flex-col h-full">
    <AdminPageHeader
      :title="t('admin.billing.title')"
      :subtitle="t('admin.billing.subtitle')"
      :subtitle-short="t('admin.billing.subtitleShort')"
    >
      <template #actions>
        <span
          class="text-[12px] text-ink-3"
          data-testid="billing-utc-note"
        >{{ t('admin.billing.utcNote') }}</span>
        <MonthPicker v-model="month" />
      </template>
    </AdminPageHeader>

    <div class="flex-1 min-h-0 overflow-y-auto">
      <section
        class="px-4 lg:px-6 py-4 space-y-3 max-w-6xl"
        data-testid="billing-summary"
        :aria-busy="loading"
      >
        <AdminState
          :error="loadError"
          @retry="retry"
        >
          <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <AdminStatCard
              data-testid="billing-income"
              :label="t('admin.billing.income')"
              :value="incomeCard.value"
              :sub="cardsLoading ? '' : incomeCard.sub"
              :loading="cardsLoading"
            />
            <AdminStatCard
              data-testid="billing-costs"
              :label="t('admin.billing.costs')"
              :value="costsCard.value"
              :sub="cardsLoading ? '' : costsCard.sub"
              :loading="cardsLoading"
            />
            <AdminStatCard
              data-testid="billing-result"
              :label="t('admin.billing.result')"
              value=""
              :sub="cardsLoading ? '' : resultCard.sub"
              :loading="cardsLoading"
            >
              <template #value>
                <p class="flex items-baseline justify-between gap-2 min-w-0">
                  <span class="text-[13px] text-ink-2">{{ t('admin.billing.resultIncome') }}</span>
                  <span
                    data-testid="billing-result-income"
                    class="text-[18px] font-bold font-time tnum text-ink truncate"
                  >{{ resultCard.income }}</span>
                </p>
                <p class="flex items-baseline justify-between gap-2 min-w-0">
                  <span class="text-[13px] text-ink-2">{{ t('admin.billing.resultCosts') }}</span>
                  <span
                    data-testid="billing-result-costs"
                    class="text-[18px] font-bold font-time tnum text-ink truncate"
                  >{{ resultCard.costs }}</span>
                </p>
              </template>
            </AdminStatCard>
          </div>

          <div class="grid grid-cols-2 lg:grid-cols-4 gap-2 mt-2">
            <AdminStatCard
              v-for="c in breakdown"
              :key="c.key"
              :data-testid="`billing-cost-${c.key}`"
              :label="t(`admin.billing.cost.${c.key}`)"
              :value="c.value"
              :sub="cardsLoading ? '' : c.sub"
              :loading="cardsLoading"
            />
          </div>

          <div
            v-if="!loading && summary"
            class="mt-3 space-y-2"
          >
            <p
              v-if="unconvertedText"
              data-testid="billing-unconverted"
              role="status"
              class="bg-pending-bg text-pending-fg rounded p-3 text-[13px]"
            >
              {{ unconvertedText }}
            </p>
            <p
              v-if="testExcluded > 0"
              data-testid="billing-test-excluded"
              class="text-[13px] text-ink-2"
            >
              {{ t('admin.billing.testExcluded', { n: testExcluded }, testExcluded) }}
            </p>
            <p class="text-[12px] text-ink-3">
              {{ t('admin.billing.refundNote') }}
            </p>
            <AdminState
              v-if="isEmpty"
              empty
              :empty-text="t('admin.billing.empty')"
            />
          </div>
        </AdminState>
      </section>

      <PaymentsList @refunded="load(lastMonth)" />
    </div>
  </div>
</template>
