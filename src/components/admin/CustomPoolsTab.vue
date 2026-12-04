<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed, ref, onMounted, watch, onBeforeUnmount } from 'vue'
import {
  POOL_STATES,
  useAdminCustomPools,
  type CustomPool,
  type PoolState,
  type RenewCustomPoolResponse,
} from '@/composables/useAdminCustomPools'
import CustomPoolCard from '@/components/admin/CustomPoolCard.vue'
import EditCustomPoolModal from '@/components/admin/EditCustomPoolModal.vue'
import MarkPoolPaidModal from '@/components/admin/MarkPoolPaidModal.vue'
import RenewCustomPoolModal from '@/components/admin/RenewCustomPoolModal.vue'
import AdminPagination from '@/components/admin/AdminPagination.vue'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import AdminSearchInput from '@/components/admin/AdminSearchInput.vue'
import AdminSelect from '@/components/admin/AdminSelect.vue'
import AdminState from '@/components/admin/AdminState.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import { customPoolErrorMessage } from '@/utils/customPoolErrors'

/**
 * Cupos Custom (anexo de pagos 2026-12-02, §4.2): un periodo anual del plan Custom por fila, con
 * precio y cupo por cliente, enlace de pago, activación por transferencia y renovación. Sin
 * reparto por gira: el cupo lo comparten todas las giras Custom del cliente.
 */
const { t } = useI18n()
const api = useAdminCustomPools()
const items = ref<CustomPool[]>([])
const count = ref(0)
const next = ref<string | null>(null)
const previous = ref<string | null>(null)
const loading = ref(false)
const loadError = ref('')
const search = ref('')
const stateFilter = ref<PoolState | ''>('')
const editing = ref<CustomPool | null>(null)
const showCreate = ref(false)
const markingPaid = ref<CustomPool | null>(null)
const renewing = ref<CustomPool | null>(null)
const busyUuid = ref<string | null>(null)
const actionError = ref('')
const actionInfo = ref('')

const stateOptions = computed<{ value: PoolState | ''; label: string }[]>(() => [
  { value: '', label: t('admin.common.allStatuses') },
  ...POOL_STATES.map((s) => ({ value: s, label: t(`customPlan.state.${s}`) })),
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
      url ?? { search: search.value, state: stateFilter.value || undefined }
    )
    if (id !== request) return
    items.value = data.results
    count.value = data.count
    next.value = data.next
    previous.value = data.previous
  } catch (e) {
    if (id !== request) return
    items.value = []
    loadError.value = t('admin.common.loadError', { error: customPoolErrorMessage(e, t, String(e)) })
  } finally {
    if (id === request) loading.value = false
  }
}

let debounce: ReturnType<typeof setTimeout>
watch([search, stateFilter], () => {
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

function replace(pool: CustomPool) {
  items.value = items.value.map((p) => (p.uuid === pool.uuid ? pool : p))
}

async function runAction(pool: CustomPool, fn: () => Promise<void>) {
  busyUuid.value = pool.uuid
  actionError.value = ''
  actionInfo.value = ''
  try {
    await fn()
  } catch (e) {
    actionError.value = customPoolErrorMessage(e, t, t('admin.common.saveError'), {
      fieldMessage: true,
    })
  } finally {
    busyUuid.value = null
  }
}

function requestPayment(pool: CustomPool) {
  return runAction(pool, async () => {
    const r = await api.requestPayment(pool.uuid, true)
    replace(r.pool)
    actionInfo.value = t('admin.pools.linkSent', { email: pool.user_email })
  })
}

function deactivate(pool: CustomPool) {
  return runAction(pool, async () => {
    replace(await api.update(pool.uuid, { is_active: false }))
    // Desactivar puede abrir la renovación o cambiar el estado que ven otros periodos.
    void load()
  })
}

function reactivate(pool: CustomPool) {
  return runAction(pool, async () => {
    replace(await api.update(pool.uuid, { is_active: true }))
    void load()
  })
}

function onActivated(pool: CustomPool) {
  replace(pool)
  actionInfo.value = t('admin.pools.activated', { email: pool.user_email })
  // Activar puede cambiar otros periodos del cliente (renovación disponible, giras vinculadas).
  void load()
}

function onRenewed(result: RenewCustomPoolResponse) {
  actionInfo.value = result.payment_url
    ? t('admin.pools.renewedWithLink', { email: result.user_email })
    : t('admin.pools.renewed', { email: result.user_email })
  void load()
}
</script>

<template>
  <div class="flex flex-col h-full">
    <AdminPageHeader :title="t('admin.tabs.pools')">
      <template #actions>
        <BtnPrimary
          small
          type="button"
          data-test="pool-new"
          @click="showCreate = true"
        >
          {{ t('admin.pools.new') }}
        </BtnPrimary>
      </template>
    </AdminPageHeader>

    <div class="px-4 lg:px-6 pt-3 pb-3 border-b border-line flex-shrink-0">
      <div class="flex flex-wrap gap-2">
        <AdminSearchInput
          v-model="search"
          :placeholder="t('admin.pools.searchPlaceholder')"
          :label="t('admin.pools.searchPlaceholder')"
        />
        <AdminSelect
          v-model="stateFilter"
          :options="stateOptions"
          :label="t('admin.pools.filterState')"
          data-test="pool-filter-state"
        />
      </div>
      <p
        v-if="actionError"
        class="mt-2 text-[13px] text-failed-fg"
        role="alert"
        data-test="pool-action-error"
      >
        {{ actionError }}
      </p>
      <p
        v-else-if="actionInfo"
        class="mt-2 text-[13px] text-ink-2"
        role="status"
        data-test="pool-action-info"
      >
        {{ actionInfo }}
      </p>
    </div>

    <div class="flex-1 overflow-y-auto px-3 lg:px-6 py-3 space-y-1.5">
      <AdminState
        :loading="loading"
        :error="loadError"
        :empty="items.length === 0"
        @retry="retry"
      >
        <CustomPoolCard
          v-for="pool in items"
          :key="pool.uuid"
          :pool="pool"
          :busy="busyUuid === pool.uuid"
          @edit="editing = pool"
          @request-payment="requestPayment(pool)"
          @mark-paid="markingPaid = pool"
          @renew="renewing = pool"
          @deactivate="deactivate(pool)"
          @reactivate="reactivate(pool)"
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

    <EditCustomPoolModal
      :show="showCreate || !!editing"
      :pool="editing"
      @close="showCreate = false; editing = null"
      @saved="load()"
    />
    <MarkPoolPaidModal
      :show="!!markingPaid"
      :pool="markingPaid"
      @close="markingPaid = null"
      @activated="onActivated"
    />
    <RenewCustomPoolModal
      :show="!!renewing"
      :pool="renewing"
      @close="renewing = null"
      @renewed="onRenewed"
      @failed="load()"
    />
  </div>
</template>
