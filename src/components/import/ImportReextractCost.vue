<script setup lang="ts">
// Coste de las relecturas de un documento, solo para el Super Admin (topes de gasto de F5b-2). El
// backend omite los importes y el historial si quien pide no es superuser: sin esas claves (o sin
// `is_superuser` en la sesión) no se pinta nada. Importes en USD con 3 decimales.
import { computed, ref } from 'vue'
import { DateTime } from 'luxon'
import { useI18n } from 'vue-i18n'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import type { ImportJobReextract, ImportReextractHistoryEntry } from '@/composables/useImportJobs'
import { useAuthStore } from '@/stores/auth'
import type { BadgeStatus } from '@/utils/statusBadge'

const props = defineProps<{ reextract: ImportJobReextract | null | undefined; timezone: string }>()

const { t, locale } = useI18n()
const auth = useAuthStore()

const visible = computed(
  () => !!auth.user?.is_superuser && typeof props.reextract?.total_cost_usd === 'number'
)
const history = computed(() => props.reextract?.history ?? [])
const open = ref(false)

function usd(n: number | null | undefined): string {
  return typeof n === 'number' && Number.isFinite(n)
    ? t('importer.reextractCost.usd', { amount: n.toFixed(3) })
    : '—'
}

function when(iso: string): string {
  const dt = DateTime.fromISO(iso, { zone: 'utc' }).setZone(props.timezone)
  return dt.isValid ? dt.setLocale(locale.value).toFormat('d LLL HH:mm') : '—'
}

function scopeText(h: ImportReextractHistoryEntry): string {
  return h.scope === 'all'
    ? t('importer.reextract.scopeAll')
    : t('importer.reextractCost.rows', { n: h.rows_requested }, h.rows_requested)
}

const OUTCOME: Record<ImportReextractHistoryEntry['outcome'], BadgeStatus> = {
  ok: 'sent',
  truncated: 'pending',
  failed: 'failed',
}

function outcomeStatus(h: ImportReextractHistoryEntry): BadgeStatus {
  return OUTCOME[h.outcome] ?? 'off'
}

function outcomeLabel(h: ImportReextractHistoryEntry): string {
  return h.outcome in OUTCOME ? t(`importer.reextractCost.outcome.${h.outcome}`) : '—'
}
</script>

<template>
  <section
    v-if="visible"
    class="rounded border border-line bg-bg-2 px-4 py-3 flex flex-col gap-2"
    data-test="import-reextract-cost"
  >
    <h2 class="text-[11px] font-bold text-ink-2 tracking-[1px] uppercase">
      {{ t('importer.reextractCost.title') }}
    </h2>
    <dl class="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-1 text-[13px]">
      <div class="flex sm:flex-col justify-between gap-2">
        <dt class="text-ink-2">
          {{ t('importer.reextractCost.last') }}
        </dt>
        <dd
          class="font-time tnum text-ink"
          data-test="reextract-cost-last"
        >
          {{ usd(reextract?.last_cost_usd) }}
        </dd>
      </div>
      <div class="flex sm:flex-col justify-between gap-2">
        <dt class="text-ink-2">
          {{ t('importer.reextractCost.total') }}
        </dt>
        <dd
          class="font-time tnum text-ink"
          data-test="reextract-cost-total"
        >
          {{ usd(reextract?.total_cost_usd) }}
        </dd>
      </div>
      <div class="flex sm:flex-col justify-between gap-2">
        <dt class="text-ink-2">
          {{ t('importer.reextractCost.left') }}
        </dt>
        <dd
          class="font-time tnum text-ink"
          data-test="reextract-cost-left"
        >
          {{ usd(reextract?.budget_left_usd) }}
          <span
            v-if="typeof reextract?.budget_usd === 'number'"
            class="text-ink-2"
          >/ {{ usd(reextract?.budget_usd) }}</span>
        </dd>
      </div>
    </dl>

    <template v-if="history.length">
      <button
        type="button"
        class="self-start inline-flex items-center gap-1 min-h-[44px] lg:min-h-0 px-1 text-[13px] font-medium text-olive hover:text-olive-strong bg-transparent border-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive rounded-sm"
        :aria-expanded="open"
        data-test="reextract-cost-toggle"
        @click="open = !open"
      >
        {{ t('importer.reextractCost.history', { n: history.length }) }}
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          class="transition-transform"
          :class="open ? 'rotate-180' : 'rotate-0'"
          aria-hidden="true"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
      <ul
        v-if="open"
        class="flex flex-col divide-y divide-line-soft"
        data-test="reextract-cost-history"
      >
        <li
          v-for="h in history"
          :key="h.id"
          class="py-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[13px] text-ink"
          :data-history="h.id"
        >
          <span class="font-time tnum text-ink-2">{{ when(h.at) }}</span>
          <span>{{ scopeText(h) }}</span>
          <span class="text-ink-2">{{ t('importer.reextractCost.calls', { n: h.calls }, h.calls) }}</span>
          <span class="font-time tnum">{{ usd(h.cost_usd) }}</span>
          <span class="font-time text-ink-2 truncate max-w-[200px]">{{ h.model }}</span>
          <StatusBadge
            size="sm"
            :status="outcomeStatus(h)"
            :label="outcomeLabel(h)"
          />
        </li>
      </ul>
    </template>
  </section>
</template>
