<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed, ref, onMounted, watch, onBeforeUnmount } from 'vue'
import {
  useAdminSubscriptions,
  type Subscription,
  type SubscriptionStatus,
  type PlanCode,
  type SubscriptionStats,
} from '@/composables/useAdminSubscriptions'
import SubscriptionCard from '@/components/admin/SubscriptionCard.vue'
import SubscriptionStatsPanel from '@/components/admin/SubscriptionStatsPanel.vue'
import ChangeSubscriptionPlanModal from '@/components/admin/ChangeSubscriptionPlanModal.vue'
import AdminPagination from '@/components/admin/AdminPagination.vue'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import AdminSearchInput from '@/components/admin/AdminSearchInput.vue'
import AdminSelect from '@/components/admin/AdminSelect.vue'
import AdminState from '@/components/admin/AdminState.vue'

const { t } = useI18n()
const api = useAdminSubscriptions()
const items = ref<Subscription[]>([])
const count = ref(0)
const next = ref<string | null>(null)
const previous = ref<string | null>(null)
const loading = ref(false)
const loadError = ref('')
const search = ref('')
const status = ref<SubscriptionStatus | ''>('')
const planCode = ref<PlanCode | ''>('')
const changingPlan = ref<Subscription | null>(null)
const stats = ref<SubscriptionStats | null>(null)

const STATUSES: SubscriptionStatus[] = ['pending', 'active', 'cancelled']
const PLAN_CODES: PlanCode[] = ['free', 'starter', 'premium', 'custom']
const statusOptions = computed<{ value: SubscriptionStatus | ''; label: string }[]>(() => [
  { value: '', label: t('admin.common.allStatuses') },
  ...STATUSES.map((s) => ({ value: s, label: t(`admin.subscriptionStatus.${s}`) })),
])
const planOptions = computed<{ value: PlanCode | ''; label: string }[]>(() => [
  { value: '', label: t('admin.common.allPlans') },
  ...PLAN_CODES.map((c) => ({ value: c, label: t(`admin.plan.${c}`) })),
])

let request = 0
/** URL de la última carga (página N); `undefined` = primera página con los filtros actuales. */
let lastUrl: string | undefined

async function load(url?: string) {
  const id = ++request
  lastUrl = url
  loading.value = true
  loadError.value = ''
  try {
    const data = await api.list(
      url ?? {
        search: search.value,
        status: status.value || undefined,
        plan__code: planCode.value || undefined,
      }
    )
    if (id !== request) return
    items.value = data.results
    count.value = data.count
    next.value = data.next
    previous.value = data.previous
  } catch (e) {
    if (id !== request) return
    items.value = []
    loadError.value = t('admin.common.loadError', { error: e instanceof Error ? e.message : String(e) })
  } finally {
    if (id === request) loading.value = false
  }
}

async function loadStats() {
  try {
    stats.value = await api.stats()
  } catch (e) {
    console.error('[SubscriptionsTab] estadísticas', e)
    stats.value = null
  }
}

let debounce: ReturnType<typeof setTimeout>
watch([search, status, planCode], () => {
  clearTimeout(debounce)
  debounce = setTimeout(() => load(), 300)
})

function refreshAll() {
  load()
  loadStats()
}

/** «Reintentar» repite la última petición (misma página), no vuelve a la 1. */
function retry() {
  void load(lastUrl)
}

onBeforeUnmount(() => {
  clearTimeout(debounce)
  request++
})

onMounted(() => {
  load()
  loadStats()
})
</script>

<template>
  <div class="flex flex-col h-full">
    <AdminPageHeader
      :title="t('admin.tabs.tours')"
      :subtitle="t('admin.subscriptions.subtitle')"
    />

    <div class="flex-1 overflow-y-auto px-3 lg:px-6 pt-4">
      <SubscriptionStatsPanel
        v-if="stats"
        :stats="stats"
      />

      <div class="mb-3">
        <p class="text-[11px] font-bold text-ink-2 tracking-[1px] uppercase mb-2">
          {{ t('admin.subscriptions.title') }}
        </p>
        <div class="flex flex-wrap gap-2">
          <AdminSearchInput
            v-model="search"
            :placeholder="t('admin.subscriptions.searchPlaceholder')"
            :label="t('admin.subscriptions.searchPlaceholder')"
          />
          <AdminSelect
            v-model="status"
            :options="statusOptions"
            :label="t('admin.subscriptions.filterStatus')"
          />
          <AdminSelect
            v-model="planCode"
            :options="planOptions"
            :label="t('admin.subscriptions.filterPlan')"
          />
        </div>
      </div>

      <div class="space-y-1.5 pb-3">
        <AdminState
          :loading="loading"
          :error="loadError"
          :empty="items.length === 0"
          @retry="retry"
        >
          <SubscriptionCard
            v-for="s in items"
            :key="s.uuid"
            :subscription="s"
            @refresh="refreshAll"
            @change-plan="changingPlan = s"
          />
        </AdminState>
      </div>
    </div>

    <AdminPagination
      :count="count"
      :next="next"
      :previous="previous"
      @next="load(next!)"
      @prev="load(previous!)"
    />

    <ChangeSubscriptionPlanModal
      :show="!!changingPlan"
      :subscription="changingPlan"
      @close="changingPlan = null"
      @saved="refreshAll"
    />
  </div>
</template>
