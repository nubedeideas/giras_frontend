<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { DateTime } from 'luxon'
import { formatPeriodDay, type CostsPeriod } from '@/utils/adminPeriod'
import {
  useCostsPeriodSection,
  type ServerPeriodInfo,
} from '@/composables/useCostsPeriodSection'
import {
  useAdminTwilioCosts,
  type AdminTwilioCostsSummary,
  type TwilioDiscrepancy,
} from '@/composables/useAdminTwilioCosts'
import { useAuthStore } from '@/stores/auth'
import { formatMoney, formatMoneyDelta } from '@/utils/money'
import { formatRelativeTime } from '@/utils/relativeTime'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import CollapsibleSection from '@/components/ui/CollapsibleSection.vue'
import AdminState from '@/components/admin/AdminState.vue'
import AdminStatCard from '@/components/admin/AdminStatCard.vue'
import TwilioCostsTourTable from '@/components/admin/TwilioCostsTourTable.vue'
import TwilioDiscrepanciesPanel from '@/components/admin/TwilioDiscrepanciesPanel.vue'

/**
 * Sección Twilio (WhatsApp) de Costes (spec panel admin v2, §4.7; periodo de la spec 2026-12-06
 * panel admin ajustes, §4.1): tarjetas, sincronización, tabla por gira y discrepancias plegables.
 * El periodo (mes o rango de días UTC) lo manda `CostsTab`. Con un backend sin bloque `period`
 * (anterior a la spec) se comporta por mes como antes.
 * `tour`: uuid de `?tour=` (enlace desde Informes), filtro inicial de discrepancias.
 * `openDiscrepancies`: despliega el bloque de discrepancias (`?tour=` o `?section=discrepancies`).
 */
const props = defineProps<{
  /** `null` hasta conocer el periodo del servidor: la primera carga va sin periodo. */
  period: CostsPeriod | null
  /** Periodo por defecto del servidor adoptado por `CostsTab` (el de la primera respuesta). */
  serverPeriod?: CostsPeriod | null
  tour?: string | null
  openDiscrepancies?: boolean
}>()
const emit = defineEmits<{
  clearTour: []
  serverPeriod: [info: ServerPeriodInfo]
  invalidPeriod: [key: string]
}>()

const { t, locale } = useI18n()
const api = useAdminTwilioCosts()
const auth = useAuthStore()
const discrepanciesPanel = ref<InstanceType<typeof TwilioDiscrepanciesPanel> | null>(null)

const tourName = computed(() => {
  if (!props.tour) return null
  const row = summary.value?.tours.find((x) => x.tour_uuid === props.tour)
  return row ? [row.artist_name, row.tour_name].filter(Boolean).join(' — ') : null
})

/** Recarga del resumen después de encolar una sincronización. */
const RELOAD_AFTER_SYNC_MS = 30_000

// ─── Discrepancias (bloque plegable, cerrado salvo que llegue `?tour=` o `?section=`) ──────

const discrepanciesOpen = ref(!!props.openDiscrepancies || !!props.tour)
watch(
  () => !!props.openDiscrepancies || !!props.tour,
  (open) => {
    if (open) discrepanciesOpen.value = true
  }
)

// ─── Resumen ──────────────────────────────────────────────────────────────────

const {
  data: summary,
  loading,
  loadError,
  load,
  retry,
} = useCostsPeriodSection<AdminTwilioCostsSummary>({
  period: () => props.period,
  serverPeriod: () => props.serverPeriod,
  fetch: (query) => api.getSummary(query),
  fallbackError: () => t('admin.costs.error'),
  onServerPeriod: (info) => emit('serverPeriod', info),
  onInvalidPeriod: (key) => emit('invalidPeriod', key),
})

/** Rango de días (solo con un backend que devuelve `period`). */
const isRange = computed(() => summary.value?.period?.kind === 'range')

const currency = computed(() => summary.value?.currency ?? 'USD')

function money(amount: string | null): string {
  return formatMoney(amount, currency.value, locale.value)
}

/** `title` con las fechas del periodo anterior (solo con bloque `period`). */
const previousTitle = computed(() => {
  const prev = summary.value?.period?.previous
  if (!prev) return ''
  return t('admin.costs.period.previousTitle', {
    from: formatPeriodDay(prev.from, locale.value),
    to: formatPeriodDay(prev.to, locale.value),
  })
})

interface Card {
  key: string
  label?: string
  value: string
  sub: string
  subTitle?: string
}

const cards = computed<Card[]>(() => {
  const s = summary.value
  if (!s) return []
  return [
    {
      key: 'totalMonth',
      label: t(isRange.value ? 'admin.costs.totalPeriod' : 'admin.costs.totalMonth'),
      value: money(s.totals.amount),
      sub: t(isRange.value ? 'admin.costs.period.vsPrevious' : 'admin.costs.vsPrevious', {
        delta: formatMoneyDelta(s.totals.amount, s.previous_month_amount, s.currency, locale.value),
      }),
      subTitle: previousTitle.value,
    },
    { key: 'messages', value: String(s.totals.messages), sub: '' },
    {
      key: 'unattributed',
      value: String(s.totals.unattributed_messages),
      sub: money(s.totals.unattributed_amount),
    },
    {
      key: 'inbound',
      value: String(s.totals.inbound_messages),
      sub: money(s.totals.inbound_amount),
    },
    { key: 'pendingPrice', value: String(s.totals.pending_price_messages), sub: '' },
    { key: 'openDiscrepancies', value: String(s.open_discrepancies.total), sub: '' },
  ]
})

// ─── Última sincronización ────────────────────────────────────────────────────

function utcShort(iso: string): string {
  const d = DateTime.fromISO(iso, { zone: 'utc' })
  return d.isValid ? `${d.setLocale(locale.value).toFormat('d LLL HH:mm')} UTC` : iso
}

const lastSync = computed(() => {
  const ls = summary.value?.last_sync
  if (!ls) return null
  const statusKey = `admin.costs.syncStatus.${ls.status}`
  return {
    text: t('admin.costs.lastSync', {
      status: t(statusKey),
      when: formatRelativeTime(ls.finished_at ?? ls.started_at, locale.value, t('admin.costs.now')),
    }),
    window: t('admin.costs.syncWindow', {
      from: utcShort(ls.window_start),
      to: utcShort(ls.window_end),
    }),
    error:
      ls.error && ls.status !== 'success' ? t('admin.costs.syncError', { error: ls.error }) : '',
    failed: ls.status === 'failed',
  }
})

const syncing = ref(false)
const syncNotice = ref<{ kind: 'ok' | 'error'; text: string } | null>(null)
let reloadTimer: ReturnType<typeof setTimeout> | null = null

async function syncNow() {
  if (syncing.value) return
  syncing.value = true
  syncNotice.value = null
  try {
    await api.triggerSync()
    syncNotice.value = { kind: 'ok', text: t('admin.costs.syncQueued') }
    if (reloadTimer) clearTimeout(reloadTimer)
    reloadTimer = setTimeout(() => {
      reloadTimer = null
      void load()
      discrepanciesPanel.value?.reload()
    }, RELOAD_AFTER_SYNC_MS)
  } catch (e) {
    // 409 y 503 llegan con su mensaje (`statusMessages` del composable).
    syncNotice.value = {
      kind: 'error',
      text: e instanceof Error && e.message ? e.message : t('admin.costs.error'),
    }
  } finally {
    syncing.value = false
  }
}

onBeforeUnmount(() => {
  if (reloadTimer) clearTimeout(reloadTimer)
})

/**
 * Al revisar una discrepancia que estaba abierta, baja el contador sin recargar. Si la revisó
 * otro superusuario antes (la respuesta trae otro email), el contador puede estar desfasado:
 * se recarga el resumen.
 */
function onAcknowledged(item: TwilioDiscrepancy, previousStatus: TwilioDiscrepancy['status']) {
  const byOther =
    !!item.acknowledged_by_email &&
    !!auth.user?.email &&
    item.acknowledged_by_email !== auth.user.email
  if (byOther) {
    void load()
    return
  }
  const s = summary.value
  if (previousStatus === 'open' && s && s.open_discrepancies.total > 0) {
    s.open_discrepancies.total--
  }
}
</script>

<template>
  <section
    class="space-y-3"
    aria-labelledby="costs-twilio-title"
    data-testid="costs-twilio"
  >
    <h2
      id="costs-twilio-title"
      class="text-[15px] font-bold text-ink"
    >
      {{ t('admin.costs.sections.twilio') }}
    </h2>
    <AdminState
      :loading="loading && !summary"
      :error="loadError"
      :skeleton-rows="3"
      @retry="retry"
    >
      <template v-if="summary">
        <div
          class="space-y-4"
          :aria-busy="loading"
        >
          <!-- Tarjetas -->
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-2">
            <AdminStatCard
              v-for="c in cards"
              :key="c.key"
              :data-testid="`card-${c.key}`"
              :label="c.label ?? t(`admin.costs.${c.key}`)"
              :value="c.value"
              :sub="loading ? '' : c.sub"
              :sub-title="c.subTitle"
              :loading="loading"
            />
          </div>

          <!-- Sincronización -->
          <div
            class="bg-bg-3 border border-line rounded-lg p-[14px_16px] flex items-start justify-between gap-3 flex-wrap"
          >
            <div
              data-testid="last-sync"
              class="min-w-0 flex flex-col gap-0.5"
            >
              <template v-if="lastSync">
                <p
                  class="text-[14px] font-semibold"
                  :class="lastSync.failed ? 'text-failed-fg' : 'text-ink'"
                >
                  {{ lastSync.text }}
                </p>
                <p class="text-[12px] text-ink-3 font-time tnum">
                  {{ lastSync.window }}
                </p>
                <p
                  v-if="lastSync.error"
                  class="text-[12px] text-failed-fg break-words"
                >
                  {{ lastSync.error }}
                </p>
              </template>
              <p
                v-else
                class="text-[14px] text-ink-2"
              >
                {{ t('admin.costs.neverSynced') }}
              </p>
              <p
                v-if="syncNotice"
                data-testid="sync-notice"
                role="status"
                class="text-[13px] mt-1"
                :class="syncNotice.kind === 'ok' ? 'text-olive' : 'text-failed-fg'"
              >
                {{ syncNotice.text }}
              </p>
            </div>
            <BtnPrimary
              data-testid="sync-now"
              type="button"
              class="disabled:opacity-50 disabled:cursor-not-allowed"
              :disabled="syncing"
              @click="syncNow"
            >
              {{ t('admin.costs.syncNow') }}
            </BtnPrimary>
          </div>

          <TwilioCostsTourTable
            :tours="summary.tours"
            :currency="summary.currency"
            :truncated="summary.tours_truncated"
            :range="isRange"
          />
        </div>
      </template>
    </AdminState>

    <CollapsibleSection
      v-model:open="discrepanciesOpen"
      :title="t('admin.costs.discrepancies.sectionTitle')"
      :count="summary?.open_discrepancies.total ?? null"
      data-testid="discrepancies-section"
    >
      <TwilioDiscrepanciesPanel
        ref="discrepanciesPanel"
        :currency="currency"
        :tour="props.tour"
        :tour-name="tourName"
        @acknowledged="onAcknowledged"
        @clear-tour="emit('clearTour')"
      />
    </CollapsibleSection>
  </section>
</template>
