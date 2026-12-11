<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { DateTime } from 'luxon'
import { RouterLink, useRouter } from 'vue-router'
import DashboardBlock from './DashboardBlock.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import ActivityTypeBadge from '@/components/ui/ActivityTypeBadge.vue'
import { useActivitiesStore } from '@/stores/activities'
import { useToursStore } from '@/stores/tours'
import { useAuthStore } from '@/stores/auth'
import { STATUS_LABELS, type ActivityListItem } from '@/composables/useActivities'
import { activityBadge } from '@/utils/statusBadge'
import { activityLocalTime, ongoingUuids, relativeDay, upcomingWithin } from '@/utils/dashboard'
import { hasDestinationOr, routeLabel } from '@/utils/route'
import { isTourManagerOf } from '@/utils/notificationAccess'
import {
  getConfirmationSummary,
  summaryByActivity,
  type ConfirmationSummary,
} from '@/composables/useConfirmations'

/**
 * "Próximas 24 h": lee las actividades del store compartido (las carga la vista o el propio
 * store al cambiar de gira); no hace peticiones propias salvo "Reintentar".
 */
const props = defineProps<{ now: DateTime }>()

const MAX_ROWS = 8

const { t } = useI18n()
const router = useRouter()
const store = useActivitiesStore()
const tours = useToursStore()
const auth = useAuthStore()

// En demo no hay carga de la API: lo que tenga el store es de la gira activa.
const current = computed(
  () => auth.isDemoMode || store.loadedTourUuid === (tours.activeTour?.uuid ?? null)
)
const all = computed(() => (current.value ? upcomingWithin(store.activities, props.now) : []))
const rows = computed(() => all.value.slice(0, MAX_ROWS))
const ongoing = computed(() =>
  current.value ? ongoingUuids(store.activities, props.now) : new Set<string>()
)
const error = computed(() => !store.loading && !!store.error)
// Mientras el store no tenga las actividades de esta gira, cargando (nunca un falso "vacío").
const loading = computed(() => !current.value && !error.value)

function dayLabel(a: ActivityListItem): string {
  const d = relativeDay(a, props.now)
  return d ? t(`dashboard.upcoming.${d}`) : ''
}

function placeLabel(a: ActivityListItem): string {
  return routeLabel(
    t,
    a.location_name,
    a.destination_name,
    hasDestinationOr(a.activity_type_has_destination, a.destination_name)
  )
}

// ─── «X/Y confirmados» (plantillas v2, §4.3) ──────────────────────────────────
// Una llamada con las actividades visibles, solo para el TM y fuera de la demo. En error, sin
// chips (no bloquea el bloque). Guarda de respuesta obsoleta al cambiar de gira o de filas.
const summaries = ref(new Map<string, ConfirmationSummary>())
let summaryRequest = 0

const summaryKey = computed(() => {
  const tour = tours.activeTour?.uuid ?? ''
  if (!current.value || auth.isDemoMode || !isTourManagerOf(tours.tours, tour)) return ''
  const uuids = rows.value.map((a) => a.uuid)
  return uuids.length ? `${tour}|${uuids.join(',')}` : ''
})

watch(
  summaryKey,
  async (key) => {
    const req = ++summaryRequest
    if (!key) {
      summaries.value = new Map()
      return
    }
    const [tour, list] = key.split('|')
    try {
      const rowsData = await getConfirmationSummary(tour, list.split(','))
      if (req !== summaryRequest) return
      summaries.value = summaryByActivity(rowsData)
    } catch {
      if (req === summaryRequest) summaries.value = new Map()
    }
  },
  { immediate: true }
)

interface ConfirmationBadge {
  status: 'sent' | 'pending'
  label: string
}

/** Chip por actividad visible con resumen (todos confirmados → `sent`; si no, `pending`). */
const badges = computed(() => {
  const out = new Map<string, ConfirmationBadge>()
  for (const [uuid, s] of summaries.value) {
    if (s.total <= 0) continue
    out.set(uuid, {
      status: s.confirmed >= s.total ? 'sent' : 'pending',
      label: t('confirmations.badge', { confirmed: s.confirmed, total: s.total }),
    })
  }
  return out
})

function open(a: ActivityListItem) {
  void router.push({ path: '/events', query: { activity: a.uuid } })
}
</script>

<template>
  <DashboardBlock
    :title="t('dashboard.upcoming.title')"
    :loading="loading"
    :error="error"
    :empty="!loading && !error && rows.length === 0"
    data-testid="dashboard-upcoming"
    @retry="store.loadActivities()"
  >
    <template #action>
      <RouterLink
        to="/events"
        class="inline-flex items-center min-h-[44px] lg:min-h-0 px-1 text-[14px] font-semibold text-olive hover:text-olive-strong no-underline"
      >
        {{ t('dashboard.upcoming.viewAll') }}
      </RouterLink>
    </template>

    <template #empty>
      <p class="min-h-[44px] flex items-center text-[15px] text-ink-2">
        {{ t('dashboard.upcoming.empty') }}
      </p>
    </template>

    <ul class="flex flex-col divide-y divide-line">
      <li
        v-for="a in rows"
        :key="a.uuid"
      >
        <button
          type="button"
          data-testid="upcoming-row"
          class="w-full flex items-center gap-3 py-2.5 min-h-[44px] text-left bg-transparent border-none cursor-pointer rounded-sm hover:bg-glass-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
          @click="open(a)"
        >
          <span class="w-[60px] flex-shrink-0 flex flex-col">
            <span
              v-if="a.all_day"
              class="text-[13px] font-semibold text-ink leading-tight"
              data-testid="upcoming-time"
            >{{ t('dashboard.upcoming.allDay') }}</span>
            <span
              v-else
              class="font-time tnum text-[15px] text-ink leading-tight"
              data-testid="upcoming-time"
            >{{ activityLocalTime(a) }}</span>
            <span class="text-[12px] text-ink-3">{{ dayLabel(a) }}</span>
          </span>
          <ActivityTypeBadge
            :icon="a.activity_type_icon"
            :category="a.category"
            :color="a.activity_type_color"
          />
          <span class="flex-1 min-w-0 flex flex-col">
            <span class="text-[15px] font-semibold text-ink truncate">{{ a.title }}</span>
            <span
              class="text-[13px] text-ink-2 truncate"
              data-testid="upcoming-subtitle"
            >
              {{ a.activity_type_name }}<template v-if="placeLabel(a)"> · {{ placeLabel(a) }}</template>
            </span>
            <span
              v-if="badges.has(a.uuid)"
              class="mt-1"
              data-testid="upcoming-confirmations"
            >
              <StatusBadge
                :status="badges.get(a.uuid)?.status ?? 'pending'"
                :label="badges.get(a.uuid)?.label ?? ''"
                size="sm"
              />
            </span>
          </span>
          <span class="flex-shrink-0 hidden min-[400px]:inline-flex">
            <StatusBadge
              v-if="ongoing.has(a.uuid)"
              status="sent"
              :label="t('dashboard.upcoming.ongoing')"
              size="sm"
            />
            <StatusBadge
              v-else
              :status="activityBadge(a.status)"
              :label="STATUS_LABELS[a.status]"
              size="sm"
            />
          </span>
        </button>
      </li>
    </ul>
    <RouterLink
      v-if="all.length > rows.length"
      to="/events"
      class="mt-2 inline-flex items-center min-h-[44px] text-[14px] font-semibold text-olive hover:text-olive-strong no-underline"
    >
      {{ t('dashboard.upcoming.viewAll') }} ({{ all.length }})
    </RouterLink>
  </DashboardBlock>
</template>
