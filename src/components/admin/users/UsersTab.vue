<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import AdminPagination from '@/components/admin/AdminPagination.vue'
import AdminSearchInput from '@/components/admin/AdminSearchInput.vue'
import AdminSelect from '@/components/admin/AdminSelect.vue'
import AdminState from '@/components/admin/AdminState.vue'
import AdminUserRow from '@/components/admin/users/AdminUserRow.vue'
import AdminUserDetail from '@/components/admin/users/AdminUserDetail.vue'
import DetailPane from '@/components/ui/DetailPane.vue'
import MobileDetailOverlay from '@/components/ui/MobileDetailOverlay.vue'
import {
  ADMIN_USER_ORDERINGS,
  ADMIN_USER_SCOPES,
  ADMIN_USERS_PAGE_SIZE,
  useAdminUsers,
  type AdminUserListItem,
  type AdminUserOrdering,
  type AdminUserScope,
} from '@/composables/useAdminUsers'
import { useAdminPlans, type Plan } from '@/composables/useAdminPlans'
import type { PlanCode } from '@/composables/useAdminSubscriptions'
import { useIsMobile } from '@/composables/useIsMobile'
import { parseUsersQuery } from '@/utils/adminUsers'

/**
 * Pestaña «Usuarios» del Panel Admin (spec 2026-12-06 panel admin ajustes, §4.3): clientes (o
 * todos) con lo pagado de por vida en EUR, sus giras como dueño y los costes en USD. Filtros y
 * usuario abierto en la query (`?search&scope&plan&ordering&has_payments&user`) para enlazar
 * desde Logs de uso. Lista + detalle (panel derecho en escritorio, overlay en móvil).
 */
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const api = useAdminUsers()
const plansApi = useAdminPlans()
const { isMobile } = useIsMobile()

const filters = computed(() => parseUsersQuery(route.query))

/** Reescribe la query sin entrada nueva en el historial; vacío o `undefined` la quita. */
function setQuery(patch: Record<string, string | undefined>) {
  const query: LocationQueryRaw = { ...route.query, tab: 'users' }
  for (const [k, v] of Object.entries(patch)) {
    if (v) query[k] = v
    else delete query[k]
  }
  void router.replace({ path: '/admin', query })
}

// ── Filtros ──────────────────────────────────────────────────────────────────
const ORDER_KEYS: Record<AdminUserOrdering, string> = {
  email: 'email',
  '-paid': 'paid',
  '-last_payment': 'lastPayment',
  '-tours': 'tours',
}
const SCOPE_KEYS: Record<AdminUserScope, string> = { clients: 'scopeClients', all: 'scopeAll' }

const plans = ref<Plan[]>([])

const scopeOptions = computed(() =>
  ADMIN_USER_SCOPES.map((s) => ({ value: s, label: t(`admin.users.${SCOPE_KEYS[s]}`) }))
)
const planOptions = computed<{ value: PlanCode | ''; label: string }[]>(() => [
  { value: '', label: t('admin.common.allPlans') },
  ...plans.value.map((p) => ({ value: p.code, label: p.name })),
])
const orderingOptions = computed(() =>
  ADMIN_USER_ORDERINGS.map((o) => ({ value: o, label: t(`admin.users.order.${ORDER_KEYS[o]}`) }))
)

// Los valores por defecto (clientes, email) no se escriben en la query.
const scope = computed({
  get: () => filters.value.scope,
  set: (v: AdminUserScope) => setQuery({ scope: v === 'clients' ? undefined : v }),
})
const plan = computed({
  get: () => filters.value.plan,
  set: (v: PlanCode | '') => setQuery({ plan: v || undefined }),
})
const ordering = computed({
  get: () => filters.value.ordering,
  set: (v: AdminUserOrdering) => setQuery({ ordering: v === 'email' ? undefined : v }),
})
function toggleOnlyPaying() {
  setQuery({ has_payments: filters.value.hasPayments ? undefined : 'true' })
}

const searchInput = ref(filters.value.search)
let debounce: ReturnType<typeof setTimeout> | undefined
watch(searchInput, (q) => {
  clearTimeout(debounce)
  debounce = setTimeout(() => setQuery({ search: q.trim() || undefined }), 300)
})
watch(
  () => filters.value.search,
  (v) => {
    if (v !== searchInput.value.trim()) searchInput.value = v
  }
)

// ── Lista ────────────────────────────────────────────────────────────────────
const items = ref<AdminUserListItem[]>([])
const count = ref(0)
const next = ref<string | null>(null)
const previous = ref<string | null>(null)
const loading = ref(false)
const loadError = ref('')

let request = 0
/** URL de la última carga (página N); `undefined` = primera página con los filtros actuales. */
let lastUrl: string | undefined

async function load(url?: string) {
  const id = ++request
  lastUrl = url
  loading.value = true
  loadError.value = ''
  if (!url) {
    // Primera página de un filtro nuevo: las URLs de paginación del filtro anterior ya no valen.
    next.value = null
    previous.value = null
  }
  const f = filters.value
  try {
    const data = await api.list(
      url ?? {
        search: f.search || undefined,
        scope: f.scope,
        plan: f.plan || undefined,
        has_payments: f.hasPayments,
        ordering: f.ordering,
      }
    )
    if (id !== request) return
    items.value = data.results
    count.value = data.count
    next.value = data.next
    previous.value = data.previous
  } catch (e) {
    if (id !== request) return
    console.error('[UsersTab] lista', e)
    items.value = []
    count.value = 0
    next.value = null
    previous.value = null
    // Nunca el mensaje crudo: un 400 `invalid_value` o un backend sin la ruta dan el mismo texto.
    loadError.value = t('admin.users.error')
  } finally {
    if (id === request) loading.value = false
  }
}

function retry() {
  void load(lastUrl)
}

const listKey = computed(() => {
  const f = filters.value
  return JSON.stringify([f.search, f.scope, f.plan, f.ordering, f.hasPayments])
})
watch(listKey, () => void load())

async function loadPlans() {
  try {
    const data = await plansApi.list()
    plans.value = data.results
  } catch (e) {
    console.error('[UsersTab] planes', e)
    plans.value = []
  }
}

// ── Selección (`?user=`) ─────────────────────────────────────────────────────
const selected = computed(() => filters.value.user || null)

function select(uuid: string) {
  if (uuid !== selected.value) setQuery({ user: uuid })
}

function closeDetail() {
  setQuery({ user: undefined })
}

onMounted(() => {
  void load()
  void loadPlans()
})

onBeforeUnmount(() => {
  clearTimeout(debounce)
  request++
})
</script>

<template>
  <div class="flex flex-col h-full">
    <AdminPageHeader
      :title="t('admin.users.title')"
      :subtitle="t('admin.users.subtitle')"
    />

    <div class="flex-1 min-h-0 flex">
      <!-- Lista -->
      <section
        class="flex flex-col min-h-0 w-full lg:w-[520px] xl:w-[600px] lg:flex-shrink-0 lg:border-r lg:border-line"
        :aria-label="t('admin.users.title')"
      >
        <div class="flex-1 overflow-y-auto px-3 lg:px-4 pt-4">
          <div
            class="flex flex-wrap items-center gap-2 mb-3"
            data-testid="admin-users-filters"
          >
            <AdminSearchInput
              v-model="searchInput"
              :placeholder="t('admin.users.search')"
              :label="t('admin.users.search')"
            />
            <AdminSelect
              v-model="scope"
              :options="scopeOptions"
              :label="t('admin.users.scope')"
              data-testid="admin-users-scope"
            />
            <AdminSelect
              v-model="plan"
              :options="planOptions"
              :label="t('admin.users.plan')"
              data-testid="admin-users-plan"
            />
            <AdminSelect
              v-model="ordering"
              :options="orderingOptions"
              :label="t('admin.users.ordering')"
              data-testid="admin-users-ordering"
            />
            <button
              type="button"
              role="switch"
              :aria-checked="filters.hasPayments"
              class="inline-flex items-center gap-2 min-h-[44px] lg:min-h-[36px] px-1 bg-transparent border-none cursor-pointer rounded-sm text-[13px] text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
              data-testid="admin-users-only-paying"
              @click="toggleOnlyPaying"
            >
              <span
                class="w-10 h-6 rounded-full border transition-colors flex items-center px-0.5"
                :class="
                  filters.hasPayments
                    ? 'bg-acid border-olive justify-end'
                    : 'bg-bg-4 border-line-2 justify-start'
                "
                aria-hidden="true"
              >
                <span class="w-4 h-4 rounded-full bg-bg-3 border border-line-2" />
              </span>
              {{ t('admin.users.onlyPaying') }}
            </button>
          </div>

          <div class="pb-3">
            <AdminState
              :loading="loading"
              :error="loadError"
              :empty="items.length === 0"
              :empty-text="t('admin.users.empty')"
              @retry="retry"
            >
              <ul
                class="flex flex-col gap-1"
                data-testid="admin-users-list"
              >
                <li
                  v-for="user in items"
                  :key="user.uuid"
                >
                  <AdminUserRow
                    :user="user"
                    :selected="selected === user.uuid"
                    @select="select"
                  />
                </li>
              </ul>
            </AdminState>
          </div>
        </div>

        <AdminPagination
          :count="count"
          :next="next"
          :previous="previous"
          :page-size="ADMIN_USERS_PAGE_SIZE"
          :disabled="loading"
          @next="load(next!)"
          @prev="load(previous!)"
        />
      </section>

      <!-- Detalle: panel derecho en escritorio -->
      <DetailPane
        v-if="!isMobile"
        class="flex-1"
      >
        <AdminUserDetail
          v-if="selected"
          :key="selected"
          :uuid="selected"
        />
        <div
          v-else
          class="flex-1 flex items-center justify-center px-6 text-center text-[14px] text-ink-2"
          data-testid="admin-users-select-hint"
        >
          {{ t('admin.users.selectUser') }}
        </div>
      </DetailPane>
    </div>

    <!-- Detalle: overlay a pantalla completa en móvil -->
    <MobileDetailOverlay
      v-if="isMobile"
      :show="!!selected"
      @close="closeDetail"
    >
      <AdminUserDetail
        v-if="selected"
        :key="selected"
        :uuid="selected"
      />
    </MobileDetailOverlay>
  </div>
</template>
