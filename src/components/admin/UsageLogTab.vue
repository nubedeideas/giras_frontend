<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed, ref, onMounted, watch, onBeforeUnmount } from 'vue'
import { useAdminNotificationUsage, type NotificationUsageEntry } from '@/composables/useAdminNotificationUsage'
import type { PlanCode } from '@/composables/useAdminSubscriptions'
import UsageLogCard from '@/components/admin/UsageLogCard.vue'
import AdminPagination from '@/components/admin/AdminPagination.vue'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import AdminSearchInput from '@/components/admin/AdminSearchInput.vue'
import AdminSelect from '@/components/admin/AdminSelect.vue'
import AdminState from '@/components/admin/AdminState.vue'

const { t } = useI18n()
const api = useAdminNotificationUsage()
const items = ref<NotificationUsageEntry[]>([])
const count = ref(0)
const next = ref<string | null>(null)
const previous = ref<string | null>(null)
const loading = ref(false)
const loadError = ref('')
const search = ref('')
const planCode = ref<PlanCode | ''>('')

const PLAN_CODES: PlanCode[] = ['free', 'starter', 'premium', 'custom']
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
      url ?? { search: search.value, plan_code: planCode.value || undefined }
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

let debounce: ReturnType<typeof setTimeout>
watch([search, planCode], () => {
  clearTimeout(debounce)
  debounce = setTimeout(() => load(), 300)
})

/** «Reintentar» repite la última petición (misma página), no vuelve a la 1. */
function retry() {
  void load(lastUrl)
}

onBeforeUnmount(() => {
  clearTimeout(debounce)
  request++
})

onMounted(() => load())
</script>

<template>
  <div class="flex flex-col h-full">
    <AdminPageHeader
      :title="t('admin.tabs.usage')"
      :subtitle="t('admin.usage.subtitle')"
    />

    <div class="px-4 lg:px-6 pt-3 pb-3 border-b border-line flex-shrink-0">
      <div class="flex flex-wrap gap-2">
        <AdminSearchInput
          v-model="search"
          :placeholder="t('admin.usage.searchPlaceholder')"
          :label="t('admin.usage.searchPlaceholder')"
        />
        <AdminSelect
          v-model="planCode"
          :options="planOptions"
          :label="t('admin.usage.filterPlan')"
        />
      </div>
    </div>

    <div class="flex-1 overflow-y-auto px-3 lg:px-6 py-3 space-y-1.5">
      <AdminState
        :loading="loading"
        :error="loadError"
        :empty="items.length === 0"
        @retry="retry"
      >
        <UsageLogCard
          v-for="entry in items"
          :key="entry.uuid"
          :entry="entry"
        />
      </AdminState>
    </div>

    <AdminPagination
      :count="count"
      :next="next"
      :previous="previous"
      @next="load(next!)"
      @prev="load(previous!)"
    />
  </div>
</template>
