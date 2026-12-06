<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import AdminPagination from '@/components/admin/AdminPagination.vue'
import AdminSearchInput from '@/components/admin/AdminSearchInput.vue'
import AdminSelect from '@/components/admin/AdminSelect.vue'
import AdminState from '@/components/admin/AdminState.vue'
import AdminStatCard from '@/components/admin/AdminStatCard.vue'
import AdminTourRow from '@/components/admin/tours/AdminTourRow.vue'
import AdminTourDetail from '@/components/admin/tours/AdminTourDetail.vue'
import DetailPane from '@/components/ui/DetailPane.vue'
import MobileDetailOverlay from '@/components/ui/MobileDetailOverlay.vue'
import {
  ADMIN_TOURS_PAGE_SIZE,
  useAdminTours,
  type AdminTourListItem,
  type AdminTourOrdering,
  type AdminTourOwner,
  type AdminTourPauseResponse,
  type AdminTourResumeResponse,
  type AdminTourStateFilter,
  type AdminTourStats,
} from '@/composables/useAdminTours'
import { useAdminPlans, type Plan } from '@/composables/useAdminPlans'
import { useAdminUsers } from '@/composables/useAdminUsers'
import type { PlanCode } from '@/composables/useAdminSubscriptions'
import { useIsMobile } from '@/composables/useIsMobile'
import { ApiError } from '@/utils/apiClient'
import { groupToursByOwner } from '@/utils/adminTours'

/**
 * Pestaña «Giras activas» del Panel Admin (spec 2026-12-04 panel admin v2, §4.4): cifras de
 * cabecera, filtros, lista agrupada por usuario y detalle (panel derecho en escritorio, overlay
 * en móvil, como Contactos). La gira abierta vive en `?tour=` (spec 2026-12-06 §4.4) para poder
 * enlazarla desde Usuarios aunque no esté en la página ni en el filtro actual.
 */
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const api = useAdminTours()
const plansApi = useAdminPlans()
const usersApi = useAdminUsers()
const { isMobile } = useIsMobile()

// ── Filtros ──────────────────────────────────────────────────────────────────
const STATES: AdminTourStateFilter[] = ['active', 'paused', 'ended', 'draft', 'cancelled', 'all']
const ORDERINGS: { value: AdminTourOrdering; key: string }[] = [
  { value: 'owner_email', key: 'owner' },
  { value: 'end_date', key: 'endAsc' },
  { value: '-end_date', key: 'endDesc' },
  { value: '-whatsapp_scheduled', key: 'scheduled' },
]

const search = ref('')
const state = ref<AdminTourStateFilter>('active')
const plan = ref<PlanCode | ''>('')
const owner = ref('')
const ordering = ref<AdminTourOrdering>('owner_email')

const plans = ref<Plan[]>([])
/** Dueños conocidos (de las páginas cargadas y de la búsqueda de usuarios), por uuid. */
const knownOwners = ref<Record<string, AdminTourOwner>>({})

const stateOptions = computed(() =>
  STATES.map((s) => ({ value: s, label: t(`admin.tours.state.${s}`) }))
)
const planOptions = computed<{ value: PlanCode | ''; label: string }[]>(() => [
  { value: '', label: t('admin.common.allPlans') },
  ...plans.value.map((p) => ({ value: p.code, label: p.name })),
])
const ownerOptions = computed(() => [
  { value: '', label: t('admin.tours.allOwners') },
  ...Object.values(knownOwners.value)
    .sort((a, b) => a.email.localeCompare(b.email))
    .map((o) => ({ value: o.uuid, label: o.email })),
])
const orderingOptions = computed(() =>
  ORDERINGS.map((o) => ({ value: o.value, label: t(`admin.tours.ordering.${o.key}`) }))
)

function rememberOwners(list: AdminTourOwner[]) {
  if (!list.length) return
  const next = { ...knownOwners.value }
  for (const o of list) next[o.uuid] = o
  knownOwners.value = next
}

// ── Lista ────────────────────────────────────────────────────────────────────
const items = ref<AdminTourListItem[]>([])
const count = ref(0)
const next = ref<string | null>(null)
const previous = ref<string | null>(null)
const loading = ref(false)
const loadError = ref('')

const grouped = computed(() => ordering.value === 'owner_email')

function groupCountLabel(n: number): string {
  return t('admin.tours.groupCount', { n }, n)
}
const groups = computed(() => groupToursByOwner(items.value))

let request = 0
/** URL de la última carga (página N); `undefined` = primera página con los filtros actuales. */
let lastUrl: string | undefined

async function load(url?: string, { silent = false } = {}) {
  const id = ++request
  lastUrl = url
  if (!silent) loading.value = true
  loadError.value = ''
  if (!url && !silent) {
    // Primera página de un filtro nuevo: las URLs de paginación del filtro anterior ya no valen.
    next.value = null
    previous.value = null
  }
  try {
    const data = await api.list(
      url ?? {
        state: state.value,
        search: search.value.trim() || undefined,
        plan: plan.value || undefined,
        owner: owner.value || undefined,
        ordering: ordering.value,
      }
    )
    if (id !== request) return
    items.value = data.results
    count.value = data.count
    next.value = data.next
    previous.value = data.previous
    rememberOwners(data.results.map((r) => r.owner))
  } catch (e) {
    if (id !== request) return
    if (silent) {
      // Recarga tras una acción: se conservan los datos. Si la página dejó de existir (la gira
      // salió del filtro y la página quedó vacía), se va a la anterior o a la primera.
      if (url && e instanceof ApiError && e.status === 404) {
        void load(previous.value ?? undefined, { silent: true })
      } else {
        console.error('[ToursTab] recarga', e)
      }
      return
    }
    items.value = []
    count.value = 0
    next.value = null
    previous.value = null
    loadError.value = t('admin.common.loadError', {
      error: e instanceof Error ? e.message : String(e),
    })
  } finally {
    if (id === request) loading.value = false
  }
}

/** «Reintentar» repite la última petición (misma página), no vuelve a la 1. */
function retry() {
  void load(lastUrl)
}

// ── Cifras de cabecera ───────────────────────────────────────────────────────
const stats = ref<AdminTourStats | null>(null)
const statsLoading = ref(false)
let statsRequest = 0

async function loadStats() {
  const id = ++statsRequest
  statsLoading.value = true
  try {
    const data = await api.stats()
    if (id !== statsRequest) return
    stats.value = data
  } catch (e) {
    if (id !== statsRequest) return
    console.error('[ToursTab] cifras', e)
    stats.value = null
  } finally {
    if (id === statsRequest) statsLoading.value = false
  }
}

function statValue(key: keyof AdminTourStats): string | number {
  return stats.value ? stats.value[key] : '—'
}

async function loadPlans() {
  try {
    const data = await plansApi.list()
    plans.value = data.results
  } catch (e) {
    console.error('[ToursTab] planes', e)
    plans.value = []
  }
}

let userSearchRequest = 0
async function searchOwners(query: string) {
  const id = ++userSearchRequest
  if (!query.trim()) return
  try {
    const users = await usersApi.search(query)
    if (id !== userSearchRequest) return
    rememberOwners(users.map((u) => ({ uuid: u.uuid, email: u.email, full_name: u.full_name })))
  } catch (e) {
    console.error('[ToursTab] búsqueda de usuarios', e)
  }
}

let debounce: ReturnType<typeof setTimeout> | undefined
watch(search, (q) => {
  clearTimeout(debounce)
  debounce = setTimeout(() => {
    void load()
    void searchOwners(q)
  }, 300)
})
watch([state, plan, owner, ordering], () => {
  clearTimeout(debounce)
  void load()
})

// ── Selección y detalle ──────────────────────────────────────────────────────
const selected = computed(() =>
  typeof route.query.tour === 'string' && route.query.tour ? route.query.tour : null
)

/** Reescribe `tour` en la query sin entrada nueva en el historial; `null` la quita. */
function setTour(uuid: string | null) {
  const query: LocationQueryRaw = { ...route.query }
  if (uuid) query.tour = uuid
  else delete query.tour
  void router.replace({ path: route.path, query })
}

function select(uuid: string) {
  if (uuid !== selected.value) setTour(uuid)
}

function closeDetail() {
  setTour(null)
}

/** Tras pausar, reanudar o cambiar el plan: recarga la página actual y las cifras. */
function onDetailChanged() {
  void load(lastUrl, { silent: true })
  void loadStats()
}

/**
 * Pausa o reanudación en vuelo: se recarga al responder aunque el detalle ya se haya desmontado
 * (se eligió otra fila). Con `changed: false` no cambió nada y no hace falta.
 */
function onActionStarted(pending: Promise<AdminTourPauseResponse | AdminTourResumeResponse>) {
  pending
    .then((res) => {
      if (res.changed) onDetailChanged()
    })
    .catch(() => undefined)
}

onMounted(() => {
  void load()
  void loadStats()
  void loadPlans()
})

onBeforeUnmount(() => {
  clearTimeout(debounce)
  request++
  statsRequest++
  userSearchRequest++
})
</script>

<template>
  <div class="flex flex-col h-full">
    <AdminPageHeader
      :title="t('admin.tours.title')"
      :subtitle="t('admin.tours.subtitle')"
    />

    <div class="flex-1 min-h-0 flex">
      <!-- Lista -->
      <section
        class="flex flex-col min-h-0 w-full lg:w-[520px] xl:w-[600px] lg:flex-shrink-0 lg:border-r lg:border-line"
        :aria-label="t('admin.tours.title')"
      >
        <div class="flex-1 overflow-y-auto px-3 lg:px-4 pt-4">
          <div
            class="grid grid-cols-2 gap-2 mb-4"
            data-testid="admin-tours-stats"
          >
            <AdminStatCard
              :label="t('admin.tours.stats.active')"
              :value="statValue('active')"
              :loading="statsLoading && !stats"
            />
            <AdminStatCard
              :label="t('admin.tours.stats.paused')"
              :value="statValue('paused')"
              :loading="statsLoading && !stats"
            />
            <AdminStatCard
              :label="t('admin.tours.stats.whatsappScheduled')"
              :value="statValue('whatsapp_scheduled')"
              :loading="statsLoading && !stats"
            />
            <AdminStatCard
              :label="t('admin.tours.stats.exceeding')"
              :value="statValue('exceeding_quota')"
              :tone="stats && stats.exceeding_quota > 0 ? 'negative' : 'default'"
              :loading="statsLoading && !stats"
            />
          </div>

          <div class="flex flex-wrap gap-2 mb-3">
            <AdminSearchInput
              v-model="search"
              :placeholder="t('admin.tours.searchPlaceholder')"
              :label="t('admin.tours.searchPlaceholder')"
            />
            <AdminSelect
              v-model="state"
              :options="stateOptions"
              :label="t('admin.tours.filterState')"
              data-testid="admin-tours-state"
            />
            <AdminSelect
              v-model="plan"
              :options="planOptions"
              :label="t('admin.tours.filterPlan')"
              data-testid="admin-tours-plan"
            />
            <AdminSelect
              v-model="owner"
              :options="ownerOptions"
              :label="t('admin.tours.filterOwner')"
              data-testid="admin-tours-owner"
            />
            <AdminSelect
              v-model="ordering"
              :options="orderingOptions"
              :label="t('admin.tours.filterOrdering')"
              data-testid="admin-tours-ordering"
            />
          </div>

          <div class="pb-3">
            <AdminState
              :loading="loading"
              :error="loadError"
              :empty="items.length === 0"
              :empty-text="t('admin.tours.empty')"
              @retry="retry"
            >
              <template v-if="grouped">
                <div
                  v-for="(group, gi) in groups"
                  :key="`${group.owner.uuid}-${gi}`"
                  class="mb-3"
                  data-testid="admin-tours-group"
                >
                  <div class="flex items-baseline gap-2 px-1 pb-1.5 pt-1">
                    <p class="flex-1 min-w-0 truncate text-[13px] text-ink">
                      <span
                        v-if="group.owner.full_name"
                        class="font-semibold"
                      >{{ group.owner.full_name }} · </span>
                      <span class="text-ink-2">{{ group.owner.email }}</span>
                    </p>
                    <p
                      class="flex-shrink-0 text-[12px] text-ink-2 font-time tnum"
                      data-testid="admin-tours-group-count"
                    >
                      {{ groupCountLabel(group.items.length) }}
                    </p>
                  </div>
                  <ul class="flex flex-col gap-1">
                    <li
                      v-for="tour in group.items"
                      :key="tour.uuid"
                    >
                      <AdminTourRow
                        :tour="tour"
                        :selected="selected === tour.uuid"
                        @select="select"
                      />
                    </li>
                  </ul>
                </div>
              </template>
              <ul
                v-else
                class="flex flex-col gap-1"
              >
                <li
                  v-for="tour in items"
                  :key="tour.uuid"
                >
                  <AdminTourRow
                    :tour="tour"
                    :selected="selected === tour.uuid"
                    show-owner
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
          :page-size="ADMIN_TOURS_PAGE_SIZE"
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
        <AdminTourDetail
          v-if="selected"
          :key="selected"
          :uuid="selected"
          @changed="onDetailChanged"
          @action-started="onActionStarted"
        />
        <div
          v-else
          class="flex-1 flex items-center justify-center px-6 text-center text-[14px] text-ink-2"
          data-testid="admin-tours-select-hint"
        >
          {{ t('admin.tours.selectTour') }}
        </div>
      </DetailPane>
    </div>

    <!-- Detalle: overlay a pantalla completa en móvil -->
    <MobileDetailOverlay
      v-if="isMobile"
      :show="!!selected"
      @close="closeDetail"
    >
      <AdminTourDetail
        v-if="selected"
        :uuid="selected"
        @changed="onDetailChanged"
        @action-started="onActionStarted"
      />
    </MobileDetailOverlay>
  </div>
</template>
