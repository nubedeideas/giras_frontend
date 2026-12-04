<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed, ref, onMounted, watch, onBeforeUnmount } from 'vue'
import { useRoute } from 'vue-router'
import {
  useAdminPayments,
  type AdminPaymentListItem,
  type PaymentKind,
} from '@/composables/useAdminPayments'
import { PROVIDER_CODES, type PaymentProviderCode } from '@/composables/useAdminPaymentProviders'
import PaymentCard from '@/components/admin/PaymentCard.vue'
import RefundPaymentModal from '@/components/admin/RefundPaymentModal.vue'
import AdminPagination from '@/components/admin/AdminPagination.vue'
import AdminSearchInput from '@/components/admin/AdminSearchInput.vue'
import AdminSelect from '@/components/admin/AdminSelect.vue'
import AdminState from '@/components/admin/AdminState.vue'

/**
 * Lista de pagos de Facturación (spec 2026-12-04 panel admin v2, §4.5): histórico completo con sus
 * filtros, `?search=` y reembolso. No depende del mes de `BillingTab`: va en su scroll, sin
 * cabecera propia.
 */
/** `refunded`: un reembolso cambia el resumen del mes; `BillingTab` lo recarga. */
const emit = defineEmits<{ refunded: [] }>()

const { t } = useI18n()
const api = useAdminPayments()
const items = ref<AdminPaymentListItem[]>([])
const count = ref(0)
const next = ref<string | null>(null)
const previous = ref<string | null>(null)
const loading = ref(false)
const loadError = ref('')
// `?search=` (enlace del aviso de pago al Super Admin, F7): abre Pagos filtrado por el email.
const route = useRoute()
const querySearch = route?.query.search
const search = ref(typeof querySearch === 'string' ? querySearch.trim().slice(0, 200) : '')
const status = ref('')
const currency = ref('')
const provider = ref<PaymentProviderCode | ''>('')
/** '' = todos, 'true' = solo de prueba, 'false' = solo reales. */
const isTest = ref<'' | 'true' | 'false'>('')
/** '' = todos; `tour_plan` = plan de gira; `custom_pool` = plan Custom anual. */
const kind = ref<PaymentKind | ''>('')
const KINDS: PaymentKind[] = ['tour_plan', 'custom_pool']
const refunding = ref<AdminPaymentListItem | null>(null)

const PAYMENT_STATUSES = ['completed', 'pending', 'failed', 'refunded']
const statusOptions = computed(() => [
  { value: '', label: t('admin.common.allStatuses') },
  ...PAYMENT_STATUSES.map((s) => ({ value: s, label: t(`admin.paymentStatus.${s}`) })),
])
const providerOptions = computed<{ value: PaymentProviderCode | ''; label: string }[]>(() => [
  { value: '', label: t('admin.payments.allProviders') },
  ...PROVIDER_CODES.map((c) => ({ value: c, label: t(`admin.payments.providers.${c}`) })),
])
const testOptions = computed<{ value: '' | 'true' | 'false'; label: string }[]>(() => [
  { value: '', label: t('admin.payments.allModes') },
  { value: 'false', label: t('admin.payments.onlyLive') },
  { value: 'true', label: t('admin.payments.onlyTest') },
])
const kindOptions = computed<{ value: PaymentKind | ''; label: string }[]>(() => [
  { value: '', label: t('admin.payments.allKinds') },
  ...KINDS.map((k) => ({ value: k, label: t(`admin.payments.kind.${k}`) })),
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
        currency: currency.value || undefined,
        provider: provider.value || undefined,
        is_test: isTest.value === '' ? undefined : isTest.value === 'true',
        kind: kind.value || undefined,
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

let debounce: ReturnType<typeof setTimeout>
watch([search, status, currency, provider, isTest, kind], () => {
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

function onRefunded() {
  void load()
  emit('refunded')
}

onMounted(() => load())
</script>

<template>
  <section
    class="flex flex-col"
    data-testid="payments-list"
    :aria-label="t('admin.payments.title')"
  >
    <div class="px-4 lg:px-6 pt-3 pb-3 border-y border-line bg-bg-3">
      <h2 class="text-[11px] font-bold text-ink-2 tracking-[1px] uppercase mb-2">
        {{ t('admin.payments.title') }}
      </h2>
      <div class="flex flex-wrap gap-2">
        <AdminSearchInput
          v-model="search"
          :placeholder="t('admin.payments.searchPlaceholder')"
          :label="t('admin.payments.searchPlaceholder')"
        />
        <AdminSelect
          v-model="status"
          :options="statusOptions"
          :label="t('admin.payments.filterStatus')"
        />
        <AdminSelect
          v-model="provider"
          :options="providerOptions"
          :label="t('admin.payments.filterProvider')"
          data-test="filter-provider"
        />
        <AdminSelect
          v-model="isTest"
          :options="testOptions"
          :label="t('admin.payments.filterTest')"
          data-test="filter-test"
        />
        <AdminSelect
          v-model="kind"
          :options="kindOptions"
          :label="t('admin.payments.filterKind')"
          data-test="filter-kind"
        />
      </div>
    </div>

    <div class="px-3 lg:px-6 py-3 space-y-1.5">
      <AdminState
        :loading="loading"
        :error="loadError"
        :empty="items.length === 0"
        @retry="retry"
      >
        <PaymentCard
          v-for="p in items"
          :key="p.uuid"
          :payment="p"
          @refund="refunding = p"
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

    <RefundPaymentModal
      :show="!!refunding"
      :payment="refunding"
      @close="refunding = null"
      @refunded="onRefunded"
    />
  </section>
</template>
