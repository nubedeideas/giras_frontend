<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAdminCosts, type AdminAiCosts } from '@/composables/useAdminCosts'
import { formatMoney, formatMoneyDelta } from '@/utils/money'
import { aiFeatureKey, formatCount, formatPricePerM } from '@/utils/adminCosts'
import AdminState from '@/components/admin/AdminState.vue'
import AdminStatCard from '@/components/admin/AdminStatCard.vue'
import TrackingSinceNote from '@/components/admin/costs/TrackingSinceNote.vue'

/**
 * Sección IA (Gemini) de Costes (spec panel admin v2, §4.7): tarjetas del mes, tablas por
 * función, por modelo y top 20 giras. El mes (`AAAA-MM`, UTC) lo manda `CostsTab`; la carga es
 * independiente de las otras secciones (un error aquí no las tapa).
 */
/** `month`: `null` hasta conocer el mes del servidor (primera carga sin `?month=`). */
const props = defineProps<{ month: string | null; serverMonth?: string | null }>()
const emit = defineEmits<{ serverMonth: [month: string] }>()

const { t, locale } = useI18n()
const api = useAdminCosts()

const TOP_TOURS = 20

const data = ref<AdminAiCosts | null>(null)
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
    const res = await api.ai(target)
    if (id !== request) return
    data.value = res
    if (target === undefined) emit('serverMonth', res.month)
  } catch (e) {
    if (id !== request) return
    data.value = null
    loadError.value = e instanceof Error && e.message ? e.message : t('admin.costs.ai.error')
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

/**
 * Sin registro todavía (`tracking_since` nulo) y sin llamadas en el mes. Si hay llamadas de
 * backfill (anteriores a la primera fila `live`), se pintan aunque `tracking_since` sea nulo.
 */
const notTracking = computed(
  () => !!data.value && !loading.value && !data.value.tracking_since && data.value.totals.calls === 0
)

const cards = computed(() => {
  const s = data.value
  if (!s) {
    return (['cost', 'calls', 'tokens'] as const).map((key) => ({ key, value: '', sub: '' }))
  }
  const x = s.totals
  return [
    {
      key: 'cost' as const,
      value: usd(x.cost_usd),
      sub: t('admin.costs.vsPrevious', {
        delta: formatMoneyDelta(x.cost_usd, s.previous_month_cost_usd, 'USD', locale.value),
      }),
    },
    {
      key: 'calls' as const,
      value: count(x.calls),
      sub: t('admin.costs.ai.failedCalls', { n: count(x.failed_calls) }, x.failed_calls),
    },
    {
      key: 'tokens' as const,
      value: count(x.input_tokens + x.output_tokens + x.thoughts_tokens),
      // El razonamiento (`thoughts`) se cobra como salida: va sumado a la salida.
      sub: t('admin.costs.ai.tokensSub', {
        input: count(x.input_tokens),
        cached: count(x.cached_tokens),
        output: count(x.output_tokens + x.thoughts_tokens),
      }),
    },
  ]
})

const cardsLoading = computed(() => loading.value || !data.value)
const topTours = computed(() => (data.value?.top_tours ?? []).slice(0, TOP_TOURS))

const th = 'font-semibold py-1.5 px-2 whitespace-nowrap'
const num = 'py-2 px-2 text-right font-time tnum whitespace-nowrap'
const box = 'bg-bg-3 border border-line rounded-lg p-[14px_16px] min-w-0'
const eyebrow = 'text-[11px] font-bold text-ink-2 tracking-[1px] uppercase mb-2.5'
</script>

<template>
  <section
    class="space-y-3"
    aria-labelledby="costs-ai-title"
    data-testid="costs-ai"
  >
    <div class="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
      <h2
        id="costs-ai-title"
        class="text-[15px] font-bold text-ink"
      >
        {{ t('admin.costs.sections.ai') }}
      </h2>
      <TrackingSinceNote
        v-if="data?.tracking_since"
        keypath="admin.costs.ai.trackingSince"
        :date="data.tracking_since"
      />
    </div>

    <AdminState
      :loading="loading && !data"
      :error="loadError"
      :empty="notTracking"
      :empty-text="t('admin.costs.ai.empty')"
      :skeleton-rows="3"
      @retry="retry"
    >
      <div
        class="space-y-3"
        :aria-busy="loading"
      >
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <AdminStatCard
            v-for="c in cards"
            :key="c.key"
            :data-testid="`ai-card-${c.key}`"
            :label="t(`admin.costs.ai.${c.key}`)"
            :value="c.value"
            :sub="cardsLoading ? '' : c.sub"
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
          data-testid="ai-no-calls"
          class="text-center py-6 text-ink-2 text-[14px]"
        >
          {{ t('admin.costs.ai.noCalls') }}
        </p>
        <template v-else>
          <div class="grid grid-cols-1 xl:grid-cols-2 gap-3">
            <!-- Por función -->
            <div :class="box">
              <p :class="eyebrow">
                {{ t('admin.costs.ai.byFeature') }}
              </p>
              <div class="overflow-x-auto -mx-2">
                <table
                  class="w-full text-[13px] min-w-[420px]"
                  data-testid="ai-by-feature"
                >
                  <thead>
                    <tr class="text-[11px] text-ink-2 uppercase tracking-[0.5px]">
                      <th
                        scope="col"
                        :class="[th, 'text-left']"
                      >
                        {{ t('admin.costs.ai.columns.feature') }}
                      </th>
                      <th
                        scope="col"
                        :class="[th, 'text-right']"
                      >
                        {{ t('admin.costs.ai.columns.calls') }}
                      </th>
                      <th
                        scope="col"
                        :class="[th, 'text-right']"
                      >
                        {{ t('admin.costs.ai.columns.tokens') }}
                      </th>
                      <th
                        scope="col"
                        :class="[th, 'text-right']"
                      >
                        {{ t('admin.costs.ai.columns.cost') }}
                      </th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-line">
                    <tr
                      v-for="row in data.by_feature"
                      :key="row.feature"
                      data-testid="ai-feature-row"
                      :data-feature="row.feature"
                    >
                      <th
                        scope="row"
                        class="py-2 px-2 text-left font-normal text-ink"
                      >
                        {{ t(`admin.costs.ai.features.${aiFeatureKey(row.feature)}`) }}
                      </th>
                      <td :class="[num, 'text-ink']">
                        {{ count(row.calls) }}
                      </td>
                      <td :class="[num, 'text-ink-2']">
                        {{ count(row.total_tokens) }}
                      </td>
                      <td :class="[num, 'text-ink']">
                        {{ usd(row.cost_usd) }}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            <!-- Por modelo -->
            <div :class="box">
              <p :class="eyebrow">
                {{ t('admin.costs.ai.byModel') }}
              </p>
              <div class="overflow-x-auto -mx-2">
                <table
                  class="w-full text-[13px] min-w-[420px]"
                  data-testid="ai-by-model"
                >
                  <thead>
                    <tr class="text-[11px] text-ink-2 uppercase tracking-[0.5px]">
                      <th
                        scope="col"
                        :class="[th, 'text-left']"
                      >
                        {{ t('admin.costs.ai.columns.model') }}
                      </th>
                      <th
                        scope="col"
                        :class="[th, 'text-right']"
                      >
                        {{ t('admin.costs.ai.columns.calls') }}
                      </th>
                      <th
                        scope="col"
                        :class="[th, 'text-right']"
                      >
                        {{ t('admin.costs.ai.columns.cost') }}
                      </th>
                    </tr>
                  </thead>
                  <tbody class="divide-y divide-line">
                    <tr
                      v-for="row in data.by_model"
                      :key="row.model"
                      data-testid="ai-model-row"
                    >
                      <th
                        scope="row"
                        class="py-2 px-2 text-left font-normal"
                      >
                        <span class="block text-ink break-all">{{ row.model }}</span>
                        <span
                          class="block text-[12px] text-ink-3 font-time tnum"
                          data-testid="ai-model-price"
                        >{{
                          t('admin.costs.ai.price', {
                            in: formatPricePerM(row.price_input_per_m, locale),
                            out: formatPricePerM(row.price_output_per_m, locale),
                          })
                        }}</span>
                      </th>
                      <td :class="[num, 'text-ink align-top']">
                        {{ count(row.calls) }}
                      </td>
                      <td :class="[num, 'text-ink align-top']">
                        {{ usd(row.cost_usd) }}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          <!-- Top giras -->
          <div :class="box">
            <p :class="eyebrow">
              {{ t('admin.costs.ai.topTours') }}
            </p>
            <p
              v-if="!topTours.length"
              data-testid="ai-top-tours-empty"
              class="text-[14px] text-ink-2"
            >
              {{ t('admin.costs.ai.noTours') }}
            </p>
            <div
              v-else
              class="overflow-x-auto -mx-2"
            >
              <table
                class="w-full text-[13px] min-w-[560px]"
                data-testid="ai-top-tours"
              >
                <thead>
                  <tr class="text-[11px] text-ink-2 uppercase tracking-[0.5px]">
                    <th
                      scope="col"
                      :class="[th, 'text-left']"
                    >
                      {{ t('admin.costs.ai.columns.tour') }}
                    </th>
                    <th
                      scope="col"
                      :class="[th, 'text-left']"
                    >
                      {{ t('admin.costs.ai.columns.owner') }}
                    </th>
                    <th
                      scope="col"
                      :class="[th, 'text-right']"
                    >
                      {{ t('admin.costs.ai.columns.calls') }}
                    </th>
                    <th
                      scope="col"
                      :class="[th, 'text-right']"
                    >
                      {{ t('admin.costs.ai.columns.cost') }}
                    </th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-line">
                  <tr
                    v-for="row in topTours"
                    :key="row.tour_uuid"
                    data-testid="ai-tour-row"
                  >
                    <th
                      scope="row"
                      class="py-2 px-2 text-left font-normal max-w-[280px]"
                    >
                      <span class="block font-semibold text-ink truncate">{{ row.tour_name }}</span>
                      <span
                        v-if="row.artist_name"
                        class="block text-ink-2 truncate"
                      >{{ row.artist_name }}</span>
                    </th>
                    <td class="py-2 px-2 text-left text-ink-2 max-w-[240px] truncate">
                      {{ row.owner_email ?? '—' }}
                    </td>
                    <td :class="[num, 'text-ink']">
                      {{ count(row.calls) }}
                    </td>
                    <td :class="[num, 'text-ink']">
                      {{ usd(row.cost_usd) }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </template>
      </div>
    </AdminState>
  </section>
</template>
