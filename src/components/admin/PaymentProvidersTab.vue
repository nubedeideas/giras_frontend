<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import PaymentProviderCard from '@/components/admin/PaymentProviderCard.vue'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import AdminState from '@/components/admin/AdminState.vue'
import {
  useAdminPaymentProviders,
  type ProviderList,
  type ProviderView,
} from '@/composables/useAdminPaymentProviders'

/** Pestaña «Procesadores» del panel Super Admin (spec 2026-12-02 pagos, §4.2). */
const { t } = useI18n()
const api = useAdminPaymentProviders()

const data = ref<ProviderList | null>(null)
const loading = ref(false)
const loadError = ref('')
let request = 0

async function load() {
  const id = ++request
  loading.value = true
  loadError.value = ''
  try {
    const list = await api.list()
    if (id !== request) return
    data.value = list
  } catch (e) {
    if (id !== request) return
    loadError.value = e instanceof Error && e.message ? e.message : t('admin.providers.loadError')
  } finally {
    if (id === request) loading.value = false
  }
}

const activeView = computed(
  () => data.value?.providers.find((p) => p.provider === data.value?.active_provider) ?? null
)

/** Lista completa tras activar; vista de un procesador tras guardar o probar. */
function onChanged(payload: ProviderList | ProviderView) {
  // Una carga en curso ya no debe pisar el cambio recién hecho.
  request++
  loading.value = false
  if ('providers' in payload) {
    data.value = payload
    return
  }
  if (!data.value) return
  data.value = {
    ...data.value,
    providers: data.value.providers.map((p) => (p.provider === payload.provider ? payload : p)),
  }
}

onMounted(load)
</script>

<template>
  <div class="flex flex-col h-full">
    <AdminPageHeader
      :title="t('admin.tabs.providers')"
      :subtitle="t('admin.providers.title')"
    />

    <div class="flex-1 overflow-y-auto px-3 lg:px-6 py-3 space-y-3">
      <AdminState
        :loading="loading && !data"
        :error="data ? '' : loadError"
        @retry="load"
      >
        <template v-if="data">
          <div
            v-if="activeView?.mode === 'test'"
            class="bg-pending-bg rounded-lg px-3 py-2.5 flex flex-wrap items-center gap-2"
            role="status"
            data-test="providers-test-banner"
          >
            <StatusBadge
              status="pending"
              :label="t('admin.providers.testModeBadge')"
              size="sm"
            />
            <p class="text-[13px] text-pending-fg">
              {{ t('admin.providers.testModeBanner', { provider: activeView.label }) }}
            </p>
          </div>
          <p
            v-if="data.active_source === 'default'"
            class="bg-bg-3 border border-line rounded px-3 py-2.5 text-[13px] text-ink-2"
            data-test="providers-default-source"
          >
            {{ t('admin.providers.defaultSource') }}
          </p>

          <PaymentProviderCard
            v-for="p in data.providers"
            :key="p.provider"
            :provider="p"
            @changed="onChanged"
          />
        </template>
      </AdminState>
    </div>
  </div>
</template>
