<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ref, onMounted, watch, onBeforeUnmount } from 'vue'
import { useAdminPlans, type Plan } from '@/composables/useAdminPlans'
import PlanCard from '@/components/admin/PlanCard.vue'
import EditPlanModal from '@/components/admin/EditPlanModal.vue'
import AdminPagination from '@/components/admin/AdminPagination.vue'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import AdminSearchInput from '@/components/admin/AdminSearchInput.vue'
import AdminState from '@/components/admin/AdminState.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'

const { t } = useI18n()
const api = useAdminPlans()
const items = ref<Plan[]>([])
const count = ref(0)
const next = ref<string | null>(null)
const previous = ref<string | null>(null)
const loading = ref(false)
const loadError = ref('')
const search = ref('')
const editing = ref<Plan | null>(null)
const showCreate = ref(false)

let request = 0
/** URL de la última carga (página N); `undefined` = primera página con los filtros actuales. */
let lastUrl: string | undefined

async function load(url?: string) {
  const id = ++request
  lastUrl = url
  loading.value = true
  loadError.value = ''
  try {
    const data = await api.list(url ?? { search: search.value })
    if (id !== request) return
    items.value = data.results.sort((a, b) => a.display_order - b.display_order)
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
watch(search, () => {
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
      :title="t('admin.tabs.plans')"
      :subtitle="t('admin.plans.hint')"
      :subtitle-short="t('admin.plans.hintShort')"
    >
      <template #actions>
        <BtnPrimary
          small
          type="button"
          @click="showCreate = true"
        >
          {{ t('admin.plans.new') }}
        </BtnPrimary>
      </template>
    </AdminPageHeader>

    <div class="px-4 lg:px-6 pt-3 pb-3 border-b border-line flex-shrink-0">
      <AdminSearchInput
        v-model="search"
        :placeholder="t('admin.plans.searchPlaceholder')"
        :label="t('admin.plans.searchPlaceholder')"
      />
    </div>

    <div class="flex-1 overflow-y-auto px-3 lg:px-6 py-3 space-y-1.5">
      <AdminState
        :loading="loading"
        :error="loadError"
        :empty="items.length === 0"
        @retry="retry"
      >
        <PlanCard
          v-for="plan in items"
          :key="plan.uuid"
          :plan="plan"
          @edit="editing = plan"
          @deleted="load()"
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

    <EditPlanModal
      :show="showCreate || !!editing"
      :plan="editing"
      @close="showCreate = false; editing = null"
      @saved="load()"
    />
  </div>
</template>
