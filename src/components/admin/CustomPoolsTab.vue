<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ref, onMounted, watch } from 'vue'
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

let request = 0

async function load(url?: string) {
  const id = ++request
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
    loadError.value = customPoolErrorMessage(e, t, String(e))
  } finally {
    if (id === request) loading.value = false
  }
}

let debounce: ReturnType<typeof setTimeout>
watch([search, stateFilter], () => {
  clearTimeout(debounce)
  debounce = setTimeout(() => load(), 300)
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
    <div class="px-4 pt-4 pb-3 border-b border-line flex-shrink-0">
      <div class="flex items-center justify-between mb-3">
        <p class="text-base font-bold text-ink tracking-[-0.2px]">
          {{ t('admin.pools.title') }}
        </p>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 px-3.5 py-[7px] min-h-[44px] lg:min-h-0 rounded-sm bg-acid text-ink text-[13px] font-bold cursor-pointer"
          data-test="pool-new"
          @click="showCreate = true"
        >
          {{ t('admin.pools.new') }}
        </button>
      </div>
      <div class="flex flex-wrap gap-2">
        <div
          class="flex-1 min-w-[200px] flex items-center gap-[7px] bg-glass border border-line rounded-sm px-[11px] py-[7px]"
        >
          <svg
            width="12"
            height="12"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            class="text-ink-2 flex-shrink-0"
            aria-hidden="true"
          >
            <circle
              cx="11"
              cy="11"
              r="8"
            /><line
              x1="21"
              y1="21"
              x2="16.65"
              y2="16.65"
            />
          </svg>
          <input
            v-model="search"
            :placeholder="t('admin.pools.searchPlaceholder')"
            class="flex-1 bg-transparent border-none outline-none text-ink text-[14px] placeholder:text-ink-4"
          >
        </div>
        <select
          v-model="stateFilter"
          :aria-label="t('admin.pools.filterState')"
          class="bg-glass border border-line rounded-sm px-3 py-1.5 min-h-[44px] lg:min-h-0 text-[13px] text-ink-2 outline-none cursor-pointer"
          data-test="pool-filter-state"
        >
          <option value="">
            {{ t('admin.common.allStatuses') }}
          </option>
          <option
            v-for="s in POOL_STATES"
            :key="s"
            :value="s"
          >
            {{ t(`customPlan.state.${s}`) }}
          </option>
        </select>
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

    <div class="flex-1 overflow-y-auto px-3 py-2 space-y-1.5">
      <div
        v-if="loading"
        class="flex justify-center py-8"
      >
        <svg
          class="animate-spin text-ink-2"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
        >
          <circle
            cx="12"
            cy="12"
            r="10"
            stroke="currentColor"
            stroke-width="3"
            stroke-dasharray="40 22"
            stroke-linecap="round"
          />
        </svg>
      </div>
      <div
        v-else-if="loadError"
        class="text-center py-8 space-y-2"
      >
        <p class="text-failed-fg text-[14px]">
          {{ t('admin.common.loadError', { error: loadError }) }}
        </p>
        <button
          type="button"
          class="px-3 py-1.5 min-h-[44px] lg:min-h-0 rounded-sm text-[13px] font-medium bg-glass border border-line text-ink-2 hover:bg-glass-hover cursor-pointer"
          @click="load()"
        >
          {{ t('admin.providers.retry') }}
        </button>
      </div>
      <p
        v-else-if="items.length === 0"
        class="text-center py-8 text-ink-2 text-[14px]"
      >
        {{ t('admin.common.noResults') }}
      </p>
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
