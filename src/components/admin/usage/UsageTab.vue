<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter, type LocationQueryRaw } from 'vue-router'
import AdminPageHeader from '@/components/admin/AdminPageHeader.vue'
import AdminPagination from '@/components/admin/AdminPagination.vue'
import AdminSearchInput from '@/components/admin/AdminSearchInput.vue'
import AdminSelect from '@/components/admin/AdminSelect.vue'
import AdminState from '@/components/admin/AdminState.vue'
import UsageUsersTable from '@/components/admin/usage/UsageUsersTable.vue'
import UsageUserTours from '@/components/admin/usage/UsageUserTours.vue'
import UsageSendsList from '@/components/admin/usage/UsageSendsList.vue'
import {
  ADMIN_USAGE_CHANNELS,
  ADMIN_USAGE_ORIGINS,
  ADMIN_USAGE_SENDS_PAGE_SIZE,
  useAdminUsage,
  type AdminSendRow,
  type AdminUsageChannel,
  type AdminUsageOrigin,
  type AdminUsageTourRow,
  type AdminUsageUser,
  type AdminUsageUserRow,
} from '@/composables/useAdminUsage'
import { defaultUsageRange, isUsageDay, parseUsageQuery, usageRangeError } from '@/utils/adminUsage'

/**
 * Pestaña «Logs de uso» del Panel Admin (spec 2026-12-04 panel admin v2, §4.6). Los filtros
 * viven en la query (`?from&to&channel&origin&search&user&tour`) para poder compartir el enlace.
 * Nivel 1: usuarios; nivel 2 (`?user=`): sus giras; debajo, siempre, los envíos filtrados.
 * Rango en días UTC, por defecto los últimos 30.
 */
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const api = useAdminUsage()

/** Rango por defecto fijado al montar: no se mueve aunque cambie el día con la pestaña abierta. */
const defaults = defaultUsageRange()

const filters = computed(() => parseUsageQuery(route.query, defaults))
const rangeError = computed(() => usageRangeError(filters.value.from, filters.value.to))
const rangeErrorText = computed(() => {
  if (rangeError.value === 'tooLong') return t('admin.usage.rangeTooLong')
  if (rangeError.value === 'inverted') return t('admin.usage.rangeInverted')
  return ''
})

/** Reescribe la query sin entrada nueva en el historial; vacío o `undefined` la quita. */
function setQuery(patch: Record<string, string | undefined>) {
  const query: LocationQueryRaw = { ...route.query }
  for (const [k, v] of Object.entries(patch)) {
    if (v) query[k] = v
    else delete query[k]
  }
  void router.replace({ path: route.path, query })
}

// ── Filtros ──────────────────────────────────────────────────────────────────
const channelOptions = computed<{ value: AdminUsageChannel | ''; label: string }[]>(() => [
  { value: '', label: t('admin.usage.channels.all') },
  ...ADMIN_USAGE_CHANNELS.map((c) => ({ value: c, label: t(`admin.usage.channels.${c}`) })),
])
const originOptions = computed<{ value: AdminUsageOrigin | ''; label: string }[]>(() => [
  { value: '', label: t('admin.usage.origins.all') },
  ...ADMIN_USAGE_ORIGINS.map((o) => ({ value: o, label: t(`admin.usage.origins.${o}`) })),
])

const channel = computed({
  get: () => filters.value.channel,
  set: (v: AdminUsageChannel | '') => setQuery({ channel: v || undefined }),
})
const origin = computed({
  get: () => filters.value.origin,
  set: (v: AdminUsageOrigin | '') => setQuery({ origin: v || undefined }),
})

function onDate(key: 'from' | 'to', event: Event) {
  const value = (event.target as HTMLInputElement).value
  // Un campo vaciado vuelve al valor por defecto; uno a medio escribir no cambia nada.
  if (!value) setQuery({ [key]: undefined })
  else if (isUsageDay(value)) setQuery({ [key]: value })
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

/** Filtros comunes a las tres llamadas. */
const common = computed(() => ({
  from: filters.value.from,
  to: filters.value.to,
  channel: filters.value.channel || undefined,
  origin: filters.value.origin || undefined,
}))

// ── Nivel 1 (usuarios) y nivel 2 (giras del usuario) ────────────────────────
const users = ref<AdminUsageUserRow[]>([])
const truncated = ref(false)
const tours = ref<AdminUsageTourRow[]>([])
const tourUser = ref<AdminUsageUser | null>(null)
const levelLoading = ref(false)
const levelError = ref('')
/** Usuarios vistos en el nivel 1: la miga de pan tiene el email antes de que lleguen sus giras. */
const knownUsers = ref<Record<string, AdminUsageUser>>({})
let levelRequest = 0

const userUuid = computed(() => filters.value.user)

async function loadLevel() {
  const id = ++levelRequest
  if (rangeError.value) {
    levelLoading.value = false
    levelError.value = ''
    users.value = []
    tours.value = []
    return
  }
  levelLoading.value = true
  levelError.value = ''
  try {
    if (userUuid.value) {
      const data = await api.userTours(userUuid.value, common.value)
      if (id !== levelRequest) return
      tours.value = data.results
      tourUser.value = data.user
    } else {
      const data = await api.users({
        ...common.value,
        search: filters.value.search || undefined,
      })
      if (id !== levelRequest) return
      users.value = data.results
      truncated.value = data.truncated
      const next = { ...knownUsers.value }
      for (const r of data.results) next[r.user.uuid] = r.user
      knownUsers.value = next
    }
  } catch (e) {
    if (id !== levelRequest) return
    users.value = []
    tours.value = []
    truncated.value = false
    levelError.value =
      e instanceof Error && e.message
        ? e.message
        : t(userUuid.value ? 'admin.usage.errors.tours' : 'admin.usage.errors.users')
  } finally {
    if (id === levelRequest) levelLoading.value = false
  }
}

const levelKey = computed(() =>
  JSON.stringify([common.value, userUuid.value, userUuid.value ? '' : filters.value.search])
)
watch(levelKey, () => void loadLevel())

const breadcrumbUser = computed(() => {
  const uuid = userUuid.value
  if (!uuid) return null
  if (tourUser.value?.uuid === uuid) return tourUser.value
  return knownUsers.value[uuid] ?? null
})

function openUser(user: AdminUsageUser) {
  knownUsers.value = { ...knownUsers.value, [user.uuid]: user }
  setQuery({ user: user.uuid, tour: undefined })
}

function backToUsers() {
  setQuery({ user: undefined, tour: undefined })
}

function toggleTour(uuid: string) {
  setQuery({ tour: filters.value.tour === uuid ? undefined : uuid })
}

// ── Envíos ───────────────────────────────────────────────────────────────────
const sends = ref<AdminSendRow[]>([])
const sendsCount = ref(0)
const sendsNext = ref<string | null>(null)
const sendsPrevious = ref<string | null>(null)
const sendsLoading = ref(false)
const sendsError = ref('')
let sendsRequest = 0
/** URL de la última página pedida; `undefined` = primera página con los filtros actuales. */
let lastSendsUrl: string | undefined

async function loadSends(url?: string) {
  const id = ++sendsRequest
  lastSendsUrl = url
  if (rangeError.value) {
    sendsLoading.value = false
    sendsError.value = ''
    sends.value = []
    sendsCount.value = 0
    sendsNext.value = null
    sendsPrevious.value = null
    return
  }
  sendsLoading.value = true
  sendsError.value = ''
  if (!url) {
    // Primera página de un filtro nuevo: las URLs de paginación del filtro anterior ya no valen.
    sendsNext.value = null
    sendsPrevious.value = null
  }
  try {
    const data = await api.sends(
      url ?? {
        ...common.value,
        user: filters.value.user || undefined,
        tour: filters.value.tour || undefined,
      }
    )
    if (id !== sendsRequest) return
    sends.value = data.results
    sendsCount.value = data.count
    sendsNext.value = data.next
    sendsPrevious.value = data.previous
  } catch (e) {
    if (id !== sendsRequest) return
    sends.value = []
    sendsCount.value = 0
    sendsNext.value = null
    sendsPrevious.value = null
    sendsError.value = e instanceof Error && e.message ? e.message : t('admin.usage.errors.sends')
  } finally {
    if (id === sendsRequest) sendsLoading.value = false
  }
}

const sendsKey = computed(() =>
  JSON.stringify([common.value, filters.value.user, filters.value.tour])
)
watch(sendsKey, () => void loadSends())

/** Nombre de la gira por la que se filtran los envíos (de la tabla de giras o de los envíos). */
const tourFilterName = computed(() => {
  const uuid = filters.value.tour
  if (!uuid) return ''
  const row = tours.value.find((r) => r.tour_uuid === uuid)
  if (row) return row.tour_name
  const send = sends.value.find((s) => s.tour?.uuid === uuid)
  return send?.tour?.name ?? t('admin.usage.tourFiltered')
})

onMounted(() => {
  void loadLevel()
  void loadSends()
})

onBeforeUnmount(() => {
  clearTimeout(debounce)
  levelRequest++
  sendsRequest++
})

const dateInput =
  'bg-bg-3 border border-line rounded-sm px-3 py-1.5 min-h-[44px] lg:min-h-[36px] text-[13px] text-ink font-time tnum outline-none focus-visible:border-olive focus-visible:ring-2 focus-visible:ring-olive'
</script>

<template>
  <div class="flex flex-col h-full">
    <AdminPageHeader
      :title="t('admin.usage.title')"
      :subtitle="t('admin.usage.subtitle')"
    >
      <template #actions>
        <span
          class="text-[12px] text-ink-3"
          data-testid="usage-utc-note"
        >{{ t('admin.usage.utcNote') }}</span>
      </template>
    </AdminPageHeader>

    <div class="flex-1 min-h-0 overflow-y-auto">
      <div class="px-4 lg:px-6 py-4 space-y-4 max-w-6xl">
        <!-- Filtros -->
        <div
          class="flex flex-wrap items-end gap-2"
          data-testid="usage-filters"
        >
          <label class="flex flex-col gap-1">
            <span class="text-[11px] font-bold text-ink-2 tracking-[1px] uppercase">
              {{ t('admin.usage.from') }}
            </span>
            <input
              type="date"
              :value="filters.from"
              :max="filters.to"
              :class="dateInput"
              data-testid="usage-from"
              @change="onDate('from', $event)"
            >
          </label>
          <label class="flex flex-col gap-1">
            <span class="text-[11px] font-bold text-ink-2 tracking-[1px] uppercase">
              {{ t('admin.usage.to') }}
            </span>
            <input
              type="date"
              :value="filters.to"
              :min="filters.from"
              :class="dateInput"
              data-testid="usage-to"
              @change="onDate('to', $event)"
            >
          </label>
          <AdminSelect
            v-model="channel"
            :options="channelOptions"
            :label="t('admin.usage.channel')"
            data-testid="usage-channel"
          />
          <AdminSelect
            v-model="origin"
            :options="originOptions"
            :label="t('admin.usage.origin')"
            data-testid="usage-origin"
          />
          <AdminSearchInput
            v-if="!userUuid"
            v-model="searchInput"
            :placeholder="t('admin.usage.searchPlaceholder')"
            :label="t('admin.usage.searchPlaceholder')"
          />
        </div>

        <p
          v-if="rangeErrorText"
          role="alert"
          data-testid="usage-range-error"
          class="bg-failed-bg text-failed-fg rounded p-3 text-[13px]"
        >
          {{ rangeErrorText }}
        </p>

        <template v-else>
          <!-- Nivel 2: migas -->
          <nav
            v-if="userUuid"
            class="flex items-center gap-1.5 text-[14px] min-w-0"
            :aria-label="t('admin.usage.breadcrumb')"
            data-testid="usage-breadcrumb"
          >
            <button
              type="button"
              class="text-olive hover:text-olive-strong font-semibold min-h-[44px] lg:min-h-0 bg-transparent border-none cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
              data-testid="usage-back"
              @click="backToUsers"
            >
              {{ t('admin.usage.back') }}
            </button>
            <span
              class="text-ink-3"
              aria-hidden="true"
            >›</span>
            <span
              class="text-ink truncate"
              aria-current="page"
            >{{ breadcrumbUser?.email ?? '…' }}</span>
          </nav>

          <section
            :aria-busy="levelLoading"
            data-testid="usage-level"
          >
            <AdminState
              :loading="levelLoading"
              :error="levelError"
              :empty="userUuid ? tours.length === 0 : users.length === 0"
              :empty-text="userUuid ? t('admin.usage.emptyTours') : t('admin.usage.emptyUsers')"
              @retry="loadLevel"
            >
              <UsageUserTours
                v-if="userUuid"
                :rows="tours"
                :selected-tour="filters.tour"
                :user-uuid="userUuid"
                @select="toggleTour"
              />
              <UsageUsersTable
                v-else
                :rows="users"
                :truncated="truncated"
                @select="openUser"
              />
            </AdminState>
          </section>

          <!-- Envíos -->
          <section
            :aria-busy="sendsLoading"
            data-testid="usage-sends"
          >
            <div class="flex flex-wrap items-center gap-2 mb-2">
              <h2 class="text-[11px] font-bold text-ink-2 tracking-[1px] uppercase">
                {{ t('admin.usage.sends') }}
              </h2>
              <span
                v-if="!sendsLoading && !sendsError"
                class="text-[12px] text-ink-2 font-time tnum"
                data-testid="usage-sends-count"
              >{{ t('admin.usage.sendsCount', { n: sendsCount }, sendsCount) }}</span>
              <button
                v-if="filters.tour"
                type="button"
                class="ml-auto inline-flex items-center gap-1.5 bg-glass-active border border-line-acid rounded-full px-3 min-h-[44px] lg:min-h-[28px] text-[12px] text-ink cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
                :aria-label="t('admin.usage.clearTour', { name: tourFilterName })"
                data-testid="usage-clear-tour"
                @click="setQuery({ tour: undefined })"
              >
                {{ tourFilterName }}
                <span aria-hidden="true">×</span>
              </button>
            </div>
            <AdminState
              :loading="sendsLoading"
              :error="sendsError"
              :empty="sends.length === 0"
              :empty-text="t('admin.usage.emptySends')"
              @retry="loadSends(lastSendsUrl)"
            >
              <UsageSendsList
                :rows="sends"
                :show-owner="!userUuid"
              />
            </AdminState>
          </section>
        </template>
      </div>
    </div>

    <AdminPagination
      v-if="!rangeError"
      :count="sendsCount"
      :next="sendsNext"
      :previous="sendsPrevious"
      :page-size="ADMIN_USAGE_SENDS_PAGE_SIZE"
      :disabled="sendsLoading"
      @next="loadSends(sendsNext!)"
      @prev="loadSends(sendsPrevious!)"
    />
  </div>
</template>
