<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed, ref, onMounted, watch, onBeforeUnmount } from 'vue'
import { useAdminAllowlist, type AllowedEmail, type AllowlistStatus } from '@/composables/useAdminAllowlist'
import AllowlistCard from '@/components/admin/AllowlistCard.vue'
import CreateAllowedEmailModal from '@/components/admin/CreateAllowedEmailModal.vue'
import AdminPagination from '@/components/admin/AdminPagination.vue'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import AdminSearchInput from '@/components/admin/AdminSearchInput.vue'
import AdminSelect from '@/components/admin/AdminSelect.vue'
import AdminState from '@/components/admin/AdminState.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'

const { t } = useI18n()
const api = useAdminAllowlist()
const items = ref<AllowedEmail[]>([])
const count = ref(0)
const next = ref<string | null>(null)
const previous = ref<string | null>(null)
const loading = ref(false)
const loadError = ref('')
const search = ref('')
const status = ref<AllowlistStatus | ''>('')
const showCreate = ref(false)

const STATUSES: AllowlistStatus[] = ['pending', 'approved', 'revoked']
const statusOptions = computed<{ value: AllowlistStatus | ''; label: string }[]>(() => [
  { value: '', label: t('admin.common.allStatuses') },
  ...STATUSES.map((s) => ({ value: s, label: t(`admin.allowlistStatus.${s}`) })),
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
    const data = await api.list(url ?? { search: search.value, status: status.value || undefined })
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
watch([search, status], () => {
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
      :title="t('admin.tabs.allowlist')"
      :subtitle="t('admin.allowlist.title')"
    >
      <template #actions>
        <BtnPrimary
          small
          type="button"
          @click="showCreate = true"
        >
          {{ t('admin.allowlist.invite') }}
        </BtnPrimary>
      </template>
    </AdminPageHeader>

    <div class="px-4 lg:px-6 pt-3 pb-3 border-b border-line flex-shrink-0">
      <div class="flex flex-wrap gap-2">
        <AdminSearchInput
          v-model="search"
          :placeholder="t('admin.allowlist.searchPlaceholder')"
          :label="t('admin.allowlist.searchPlaceholder')"
        />
        <AdminSelect
          v-model="status"
          :options="statusOptions"
          :label="t('admin.allowlist.filterStatus')"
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
        <AllowlistCard
          v-for="item in items"
          :key="item.uuid"
          :item="item"
          @refresh="load()"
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

    <CreateAllowedEmailModal
      :show="showCreate"
      @close="showCreate = false"
      @created="load()"
    />
  </div>
</template>
