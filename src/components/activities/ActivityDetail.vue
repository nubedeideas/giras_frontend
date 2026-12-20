<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { DateTime } from 'luxon'
import { activityHasEnded } from '@/utils/notices'
import { useActivitiesStore } from '@/stores/activities'
import { useActivities } from '@/composables/useActivities'
import {
  STATUS_LABELS,
  PRIORITY_LABELS, PRIORITY_COLORS,
  type ActivityStatus,
} from '@/composables/useActivities'
import { useNotifications, type NotificationListItem, type NotificationChannel } from '@/composables/useNotifications'
import GlassBlock from '@/components/ui/GlassBlock.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import EditActivityModal from '@/components/modals/EditActivityModal.vue'
import CreateNotificationModal from '@/components/modals/CreateNotificationModal.vue'
import AddContactsToNotificationModal from '@/components/modals/AddContactsToNotificationModal.vue'
import NotificationCard from '@/components/activities/NotificationCard.vue'
import ShowDayAlertStatus from '@/components/activities/ShowDayAlertStatus.vue'
import ActivityRecipientsPanel from '@/components/activities/ActivityRecipientsPanel.vue'
import UrgentNoticeModal from '@/components/activities/UrgentNoticeModal.vue'
import WhatsAppPreviewModal from '@/components/activities/WhatsAppPreviewModal.vue'
import ActivityChangeNotices from '@/components/activities/ActivityChangeNotices.vue'
import { useNoticesStore } from '@/stores/notices'
import { useChangeNoticesStore } from '@/stores/changeNotices'
import { getConfirmationSummary } from '@/composables/useConfirmations'
import { useToursStore } from '@/stores/tours'
import { canCreateNotificationIn, isTourManagerOf } from '@/utils/notificationAccess'
import { useAuthStore } from '@/stores/auth'
import { SHOW_ACTIVITY_CODE } from '@/utils/showDayAlert'
import { useTours } from '@/composables/useTours'
import { activityConfirmationSummary } from '@/utils/confirmations'
import { formatDurationBetween } from '@/utils/duration'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import { activityBadge, type BadgeStatus } from '@/utils/statusBadge'
import ActivityTypeIcon from '@/components/ui/ActivityTypeIcon.vue'
import ActivityEnrichment from '@/components/activities/ActivityEnrichment.vue'
import { enrichmentHasContent } from '@/utils/enrichment'
import { clockLabel } from '@/utils/clock'
import { zoneAbbr } from '@/utils/crewPortal'
import { hasDestinationOr, routeLabel } from '@/utils/route'

const store = useActivitiesStore()
const api = useActivities()
const notifApi = useNotifications()
const { t, locale } = useI18n()

const emit = defineEmits<{ close: [] }>()

const activity = computed(() => store.selectedDetail)

/** Orígenes con nombre propio (F3 §4.6, F4 `gsheet`); el resto se pinta tal cual. */
const KNOWN_SOURCES = new Set(['google_calendar', 'ics', 'import_job', 'gsheet'])
const sourceLabel = computed(() => {
  const src = activity.value?.external_source
  if (!src) return ''
  return KNOWN_SOURCES.has(src) ? t(`activities.source.${src}`) : src
})
const sourceIsCalendar = computed(() => {
  const src = activity.value?.external_source
  return src === 'google_calendar' || src === 'ics'
})

// Bloque "Destinatarios": solo para admins de la gira de la actividad (el listado de giras trae
// `current_user_is_admin`; el backend da 403 al resto).
const toursStore = useToursStore()
// Solo el TM gestiona notificaciones (regla de Oscar, 2026-12-06), además del staff de Giras.
const isTourAdmin = computed(() => isTourManagerOf(toursStore.tours, activity.value?.tour))
// El staff de Giras también gestiona notificaciones (coherente con el backend): «Crear
// notificación», sus modales y el respaldo de `can_manage` de cada tarjeta.
const authStore = useAuthStore()
const canManageNotifs = computed(() =>
  canCreateNotificationIn(toursStore.tours, activity.value?.tour, authStore.user?.is_staff)
)

// "Aviso urgente" (R2, C2.4): solo admins y solo en actividades que siguen vivas y no han
// terminado. Mismo criterio que `activity_past` del backend: `end_at` pasado o, sin `end_at`,
// `scheduled_at` + 2 h pasado.
const showUrgent = ref(false)
const activityIsPast = computed(() => !!activity.value && activityHasEnded(activity.value))
const canSendUrgent = computed(
  () =>
    isTourAdmin.value &&
    !!activity.value?.tour &&
    activity.value.status !== 'cancelled' &&
    activity.value.status !== 'completed' &&
    !activityIsPast.value
)
watch(
  () => activity.value?.uuid,
  () => {
    showUrgent.value = false
  }
)

// «Simular WhatsApp» (fase C): solo admins de la gira, como el panel de destinatarios. Si cambia
// la actividad con el modal abierto, el modal recarga con su guardia de respuesta obsoleta.
const showWaPreview = ref(false)

const actionLoading = ref(false)
const actionError = ref('')
const showStatusMenu = ref(false)
const showDeleteConfirm = ref(false)
const showEdit = ref(false)
const showCreateNotif = ref(false)
const showAddContactsForNew = ref(false)
const newNotifUuid = ref('')
const newNotifChannel = ref<NotificationChannel>('whatsapp')

// ─── Notifications ────────────────────────────────────────────────────────────

const notifications = ref<NotificationListItem[]>([])
const loadingNotifs = ref(false)
const notifsError = ref('')

// «X de Y confirmados» por persona desde `confirmations/summary/` (plantillas v2, §4.3). El TM
// fuera de la demo solo ve el dato del servidor (nada mientras carga o si falla); el resumen en
// cliente (suma por mensajes) queda para la demo y para quien no es TM.
const serverSummary = ref<{ confirmed: number; total: number } | null | undefined>(undefined)
const usesServerSummary = computed(
  () => !!activity.value?.tour && isTourAdmin.value && !authStore.isDemoMode
)
const confirmationSummary = computed(() =>
  usesServerSummary.value
    ? serverSummary.value ?? null
    : activityConfirmationSummary(notifications.value)
)
let summaryRequest = 0

async function loadConfirmationSummary() {
  const req = ++summaryRequest
  const a = activity.value
  serverSummary.value = undefined
  if (!a?.tour || !usesServerSummary.value) return
  try {
    const rows = await getConfirmationSummary(a.tour, [a.uuid])
    if (req !== summaryRequest || activity.value?.uuid !== a.uuid) return
    const row = rows.find((r) => r.activity_uuid === a.uuid)
    serverSummary.value = row ? { confirmed: row.confirmed, total: row.total } : null
  } catch {
    // Sin dato del servidor: sin resumen (nunca la suma por mensajes para el TM).
    if (req === summaryRequest) serverSummary.value = null
  }
}

/**
 * Tras guardar, cancelar o cambiar el estado, el backend puede haber creado (o sustituido) un
 * borrador de cambio o cancelación: se refresca el store de avisos de la gira (§4.4).
 */
function refreshNotices() {
  const tour = activity.value?.tour
  if (!tour || !isTourAdmin.value || authStore.isDemoMode) return
  void useNoticesStore().load(tour, { quiet: true }).catch(() => undefined)
  // Avisos de cambios (spec 2026-12-19): el motor registra el cambio al guardar.
  useChangeNoticesStore().refreshAfterChange(tour, activity.value?.uuid)
}

function onSaved(act: Parameters<typeof store.applyDetail>[0]) {
  store.applyDetail(act)
  refreshNotices()
}

const isShow = computed(() => activity.value?.activity_type?.code === SHOW_ACTIVITY_CODE)

// `show_day_alert_enabled` solo viene en el detalle de la gira: se pide únicamente para shows.
// Si falla, se queda en undefined y el bloque no dice nada de la configuración.
const toursApi = useTours()
const tourAlertEnabled = ref<boolean | undefined>(undefined)
watch(
  () => (isShow.value ? activity.value?.tour : undefined),
  async (tourUuid) => {
    tourAlertEnabled.value = undefined
    if (!tourUuid) return
    try {
      const full = await toursApi.getTour(tourUuid)
      if (activity.value?.tour === tourUuid) tourAlertEnabled.value = full.show_day_alert_enabled
    } catch {
      // Sin dato: el bloque muestra el estado de las notificaciones sin más.
    }
  },
  { immediate: true },
)

async function loadNotifications() {
  if (!activity.value) return
  loadingNotifs.value = true
  notifsError.value = ''
  void loadConfirmationSummary()
  try {
    notifications.value = await notifApi.listForActivity(activity.value.uuid)
  } catch (e) {
    notifications.value = []
    notifsError.value = e instanceof Error ? e.message : 'Error al cargar notificaciones'
  } finally {
    loadingNotifs.value = false
  }
}

watch(
  () => activity.value?.uuid,
  (uuid) => {
    if (uuid) loadNotifications()
    else notifications.value = []
  },
  { immediate: true },
)

const STATUSES: ActivityStatus[] = [
  'draft', 'scheduled', 'confirmed', 'in_progress', 'completed', 'cancelled', 'delayed',
]

const CATEGORY_LABELS: Record<string, string> = {
  logistics: 'Logística', production: 'Producción', media: 'Medios',
  meetings: 'Reuniones', fan: 'Fan', personal: 'Personal', other: 'Otro',
}

// E9: la cabecera pinta fecha y hora en la zona efectiva de la actividad (la propia → la de la
// gira → UTC), no en la del navegador. En vuelos con zona de aeropuerto, salida y llegada usan la
// del aeropuerto, igual que el bloque enriquecido (no hay dos horas distintas en la pantalla).
const effectiveZone = computed(
  () => activity.value?.effective_timezone || activity.value?.timezone || 'UTC'
)
const flightEnrichment = computed(() =>
  activity.value?.enrichment?.kind === 'flight' ? activity.value.enrichment.flight : null
)
const startZone = computed(
  () => flightEnrichment.value?.departure?.timezone || effectiveZone.value
)
const endZone = computed(() => flightEnrichment.value?.arrival?.timezone || effectiveZone.value)

function inZone(iso: string, zone: string): DateTime | null {
  const base = DateTime.fromISO(iso, { setZone: true })
  if (!base.isValid) return null
  const zoned = base.setZone(zone)
  return zoned.isValid ? zoned : base
}

// Abreviatura de la zona solo si en ese instante difiere de la del navegador.
function browserDiffAbbr(dt: DateTime | null, iso: string): string {
  if (!dt || dt.offset === dt.toLocal().offset) return ''
  return zoneAbbr(iso, dt.zoneName ?? 'UTC')
}

const startDt = computed(() => {
  const iso = activity.value?.scheduled_at
  return iso ? inZone(iso, startZone.value) : null
})
const endDt = computed(() => {
  const iso = activity.value?.end_at
  return iso ? inZone(iso, endZone.value) : null
})

// «vie 4 dic 2026 · 09:30H»; solo la fecha en actividades de todo el día.
const startLabel = computed(() => {
  const dt = startDt.value
  if (!dt) return '—'
  const date = dt.setLocale(locale.value).toFormat('ccc d LLL yyyy')
  if (activity.value?.all_day) return date
  return `${date} · ${clockLabel(dt.toISO())}`
})

const endLabel = computed(() => (endDt.value ? clockLabel(endDt.value.toISO()) : ''))

const zoneLabel = computed(() => {
  const iso = activity.value?.scheduled_at
  if (!iso || activity.value?.all_day) return ''
  return browserDiffAbbr(startDt.value, iso)
})
const endZoneLabel = computed(() => {
  const iso = activity.value?.end_at
  if (!iso || activity.value?.all_day) return ''
  return browserDiffAbbr(endDt.value, iso)
})

// Bloque enriquecido por tipo (fase B): ausente o `null` → sin bloque.
const enrichment = computed(() => activity.value?.enrichment ?? null)
const showEnrichment = computed(() => enrichmentHasContent(enrichment.value))
// Cabecera: «A → B», «Desde A», «Hasta B» o el lugar (spec 2026-12-07 §4).
const headerPlace = computed(() => {
  const a = activity.value
  if (!a) return ''
  return routeLabel(
    t,
    a.location_name,
    a.destination_name,
    hasDestinationOr(a.activity_type?.has_destination, a.destination_name)
  )
})

// Traslado, recinto y hotel ya enseñan ubicación y destino en el bloque enriquecido.
const hideInfoLocation = computed(
  () => showEnrichment.value && enrichment.value?.kind !== 'flight'
)

const durationText = computed(() =>
  activity.value && !activity.value.all_day
    ? formatDurationBetween(activity.value.scheduled_at, activity.value.end_at)
    : null
)

// Punto de color del menú de estado (clases completas para Tailwind).
const BADGE_DOT: Record<BadgeStatus, string> = {
  sent: 'bg-sent-fg',
  pending: 'bg-pending-fg',
  scheduled: 'bg-scheduled-fg',
  failed: 'bg-failed-fg',
  off: 'bg-off-fg',
}

async function changeStatus(status: ActivityStatus) {
  if (!activity.value) return
  showStatusMenu.value = false
  actionLoading.value = true
  actionError.value = ''
  try {
    const updated = await api.updateStatus(activity.value.uuid, status)
    store.replaceActivity({
      uuid: updated.uuid,
      title: updated.title,
      scheduled_at: updated.scheduled_at,
      end_at: updated.end_at,
      timezone: updated.timezone,
      local_start_time: null,
      status: updated.status,
      priority: updated.priority,
      all_day: updated.all_day,
      location_name: updated.location_name,
      destination_name: updated.destination_name,
      activity_type_name: updated.activity_type?.name ?? '',
      activity_type_code: updated.activity_type?.code ?? '',
      activity_type_icon: updated.activity_type?.icon ?? '',
      activity_type_color: updated.activity_type?.color ?? '#64748b',
      category: updated.activity_type?.category ?? 'other',
    })
    refreshNotices()
    // Refresh detail
    await store.selectActivity(updated.uuid)
  } catch (e) {
    actionError.value = e instanceof Error ? e.message : 'Error al cambiar estado'
  } finally {
    actionLoading.value = false
  }
}

async function confirmDelete() {
  if (!activity.value) return
  actionLoading.value = true
  actionError.value = ''
  try {
    await api.deleteActivity(activity.value.uuid)
    store.removeActivity(activity.value.uuid)
    emit('close')
  } catch (e) {
    actionError.value = e instanceof Error ? e.message : 'Error al eliminar'
    showDeleteConfirm.value = false
  } finally {
    actionLoading.value = false
  }
}
</script>

<template>
  <div class="flex-1 bg-bg-3 flex flex-col overflow-hidden">
    <!-- Loading detail -->
    <div
      v-if="store.loadingDetail"
      class="flex-1 flex items-center justify-center"
    >
      <svg
        class="animate-spin text-ink-4"
        width="20"
        height="20"
        viewBox="0 0 24 24"
        fill="none"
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

    <template v-else-if="activity">
      <!-- Header -->
      <div class="px-[22px] pt-[18px] pb-3.5 border-b border-line flex-shrink-0 flex items-start justify-between">
        <div class="flex-1 min-w-0">
          <div class="flex items-center gap-2 mb-[5px]">
            <!-- Icono del tipo (sin color) + punto con el color del tipo -->
            <ActivityTypeIcon
              class="text-ink-2"
              :icon="activity.activity_type?.icon"
              :category="activity.activity_type?.category"
              :size="14"
            />
            <div
              class="w-2 h-2 rounded-full flex-shrink-0"
              :style="{ background: activity.activity_type?.color ?? 'var(--ink-3)' }"
              data-test="activity-type-dot"
            />
            <p class="text-[11px] font-bold tracking-[1px] uppercase text-ink-2">
              {{ activity.activity_type?.name ?? '—' }} · {{ CATEGORY_LABELS[activity.activity_type?.category ?? ''] ?? '—' }}
            </p>
          </div>
          <p class="text-lg font-bold tracking-[-0.3px] mb-1.5 text-ink">
            {{ activity.title }}
          </p>
          <div class="flex flex-wrap gap-2.5 text-[13px] text-ink-2">
            <!-- Date/time -->
            <span class="flex items-center gap-1">
              <svg
                width="10"
                height="10"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <rect
                  x="3"
                  y="4"
                  width="18"
                  height="18"
                  rx="2"
                /><line
                  x1="3"
                  y1="10"
                  x2="21"
                  y2="10"
                />
              </svg>
              <span
                class="font-time tnum"
                data-test="activity-start"
              >{{ startLabel }}</span>
              <span
                v-if="zoneLabel"
                class="text-[12px]"
                data-test="activity-zone"
              >{{ zoneLabel }}</span>
            </span>
            <!-- End time -->
            <span
              v-if="endLabel && !activity.all_day"
              class="flex items-center gap-1"
            >
              <svg
                width="10"
                height="10"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <circle
                  cx="12"
                  cy="12"
                  r="10"
                /><polyline points="12 6 12 12 16 14" />
              </svg>
              <span
                class="font-time tnum"
                data-test="activity-end"
              >{{ endLabel }}</span>
              <span
                v-if="endZoneLabel"
                class="text-[12px]"
                data-test="activity-end-zone"
              >{{ endZoneLabel }}</span>
            </span>
            <!-- Location -->
            <span
              v-if="headerPlace"
              class="flex items-center gap-1"
              data-test="activity-header-place"
            >
              <svg
                width="10"
                height="10"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" /><circle
                  cx="12"
                  cy="10"
                  r="3"
                />
              </svg>
              {{ headerPlace }}
            </span>
          </div>
          <button
            v-if="canSendUrgent"
            type="button"
            class="mt-2.5 inline-flex items-center gap-1.5 min-h-[44px] lg:min-h-[30px] px-3 rounded-sm bg-brand-orange-dim text-brand-orange border border-brand-orange text-[14px] font-bold cursor-pointer hover:bg-glass-hover"
            data-test="urgent-notice-button"
            @click="showUrgent = true"
          >
            <svg
              width="12"
              height="12"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.5"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z" /><line
                x1="12"
                y1="9"
                x2="12"
                y2="13"
              /><line
                x1="12"
                y1="17"
                x2="12.01"
                y2="17"
              />
            </svg>
            {{ t('notices.urgent.button') }}
          </button>
        </div>

        <button
          class="flex items-center justify-center w-11 h-11 lg:w-7 lg:h-7 rounded-lg border border-line bg-bg-3 text-ink-2 cursor-pointer hover:bg-glass-hover hover:text-ink ml-3.5 flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
          @click="emit('close')"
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
          >
            <line
              x1="18"
              y1="6"
              x2="6"
              y2="18"
            /><line
              x1="6"
              y1="6"
              x2="18"
              y2="18"
            />
          </svg>
        </button>
      </div>

      <!-- Scrollable content -->
      <div class="flex-1 overflow-y-auto px-[22px] py-[18px]">
        <!-- Error -->
        <p
          v-if="actionError"
          class="text-[13px] text-failed-fg mb-3"
        >
          {{ actionError }}
        </p>

        <!-- Avisos de cambios y «Avisar a alguien más» (solo TM) -->
        <ActivityChangeNotices
          v-if="isTourAdmin && activity.tour"
          :activity-uuid="activity.uuid"
          :tour-uuid="activity.tour"
          :scheduled-at="activity.scheduled_at"
        />

        <!-- Actions -->
        <div class="flex gap-[7px] mb-4">
          <!-- Edit -->
          <BtnSecondary @click="showEdit = true">
            <svg
              width="11"
              height="11"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
            </svg>
            Editar
          </BtnSecondary>

          <!-- Status change -->
          <div class="relative">
            <BtnPrimary
              :class="actionLoading ? 'opacity-50' : ''"
              @click="showStatusMenu = !showStatusMenu"
            >
              <svg
                width="11"
                height="11"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.5"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <polyline points="9 11 12 14 22 4" /><path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
              </svg>
              Estado
            </BtnPrimary>
            <!-- Status dropdown -->
            <div
              v-if="showStatusMenu"
              class="absolute left-0 top-full mt-1 w-40 bg-bg-4 border border-line-2 rounded-xl shadow-xl z-50 py-1 overflow-hidden"
            >
              <button
                v-for="s in STATUSES"
                :key="s"
                class="w-full flex items-center gap-2 px-3 py-1.5 min-h-[44px] lg:min-h-0 text-left text-[13px] hover:bg-glass-hover cursor-pointer border-none bg-transparent transition-colors"
                :class="activity.status === s ? 'text-olive' : 'text-ink-2'"
                @click="changeStatus(s)"
              >
                <span
                  class="w-[7px] h-[7px] rounded-full flex-shrink-0"
                  :class="BADGE_DOT[activityBadge(s)]"
                />
                {{ STATUS_LABELS[s] }}
              </button>
            </div>
            <!-- Backdrop -->
            <div
              v-if="showStatusMenu"
              class="fixed inset-0 z-40"
              @click="showStatusMenu = false"
            />
          </div>

          <!-- Delete -->
          <BtnSecondary
            v-if="!showDeleteConfirm"
            @click="showDeleteConfirm = true"
          >
            <svg
              width="11"
              height="11"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
            </svg>
            Eliminar
          </BtnSecondary>
          <div
            v-else
            class="flex gap-1.5"
          >
            <button
              class="px-3 py-[6px] min-h-[44px] lg:min-h-0 rounded-lg text-[13px] font-semibold cursor-pointer border-none transition-opacity"
              style="background: var(--failed-bg); color: var(--failed-fg)"
              :class="actionLoading ? 'opacity-50' : ''"
              @click="confirmDelete"
            >
              {{ actionLoading ? '…' : 'Confirmar' }}
            </button>
            <button
              class="px-3 py-[6px] min-h-[44px] lg:min-h-0 rounded-lg text-[13px] font-medium bg-glass border border-line text-ink-2 hover:bg-glass-hover cursor-pointer transition-colors"
              @click="showDeleteConfirm = false"
            >
              Cancelar
            </button>
          </div>
        </div>
        <p
          v-if="showDeleteConfirm && activity.status !== 'cancelled'"
          class="-mt-2 mb-4 text-[13px] text-ink-2"
          data-test="delete-hint-cancel"
        >
          {{ t('activities.deleteHintCancel') }}
        </p>

        <!-- Bloque enriquecido por tipo (vuelo, traslado, recinto, hotel) -->
        <GlassBlock
          v-if="enrichment && showEnrichment"
          :title="t(`enrichment.title.${enrichment.kind}`)"
          data-test="enrichment-block"
        >
          <ActivityEnrichment
            :enrichment="enrichment"
            variant="full"
            :zone="startZone"
          />
        </GlassBlock>

        <!-- Info block -->
        <GlassBlock title="Información">
          <div class="grid grid-cols-2 gap-2">
            <div class="flex flex-col gap-0.5">
              <span class="text-[11px] font-semibold text-ink-2 tracking-[0.5px] uppercase">Estado</span>
              <StatusBadge
                class="w-fit"
                :status="activityBadge(activity.status)"
                :label="STATUS_LABELS[activity.status]"
                size="md"
              />
            </div>
            <div class="flex flex-col gap-0.5">
              <span class="text-[11px] font-semibold text-ink-2 tracking-[0.5px] uppercase">Prioridad</span>
              <span
                class="text-[14px] text-ink font-medium"
                :style="{ color: PRIORITY_COLORS[activity.priority] }"
              >
                {{ PRIORITY_LABELS[activity.priority] }}
              </span>
            </div>
            <div
              v-if="activity.location_name && !hideInfoLocation"
              class="flex flex-col gap-0.5"
              data-test="info-location"
            >
              <span class="text-[11px] font-semibold text-ink-2 tracking-[0.5px] uppercase">Ubicación</span>
              <span class="text-[14px] text-ink">{{ activity.location_name }}</span>
            </div>
            <div
              v-if="activity.destination_name && !hideInfoLocation"
              class="flex flex-col gap-0.5"
              data-test="info-destination"
            >
              <span class="text-[11px] font-semibold text-ink-2 tracking-[0.5px] uppercase">Destino</span>
              <span class="text-[14px] text-ink">{{ activity.destination_name }}</span>
            </div>
            <div class="flex flex-col gap-0.5">
              <span class="text-[11px] font-semibold text-ink-2 tracking-[0.5px] uppercase">Zona Horaria</span>
              <span
                class="text-[14px] text-ink"
                data-test="info-timezone"
              >{{ startZone }}</span>
            </div>
            <div
              v-if="durationText"
              class="flex flex-col gap-0.5"
            >
              <span class="text-[11px] font-semibold text-ink-2 tracking-[0.5px] uppercase">Duración</span>
              <span
                class="text-[14px] text-ink font-time tnum"
                data-test="activity-duration"
              >{{ durationText }}</span>
            </div>
            <div
              v-if="activity.external_source"
              class="flex flex-col gap-0.5 col-span-2"
            >
              <span class="text-[11px] font-semibold text-ink-2 tracking-[0.5px] uppercase">{{ t('activities.source.label') }}</span>
              <span
                class="text-[13px] text-ink-3 flex items-center gap-1"
                data-test="activity-source"
              >
                <svg
                  v-if="sourceIsCalendar"
                  width="10"
                  height="10"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <rect
                    x="3"
                    y="4"
                    width="18"
                    height="18"
                    rx="2"
                  /><line
                    x1="3"
                    y1="10"
                    x2="21"
                    y2="10"
                  />
                </svg>
                {{ sourceLabel }}
              </span>
            </div>
          </div>
        </GlassBlock>

        <!-- Notes -->
        <GlassBlock
          v-if="activity.notes"
          title="Notas"
        >
          <p class="text-[14px] leading-[1.7] text-ink whitespace-pre-line">
            {{ activity.notes }}
          </p>
        </GlassBlock>

        <!-- Description -->
        <GlassBlock
          v-if="activity.description"
          title="Descripción"
        >
          <p class="text-[14px] leading-[1.7] text-ink whitespace-pre-line">
            {{ activity.description }}
          </p>
        </GlassBlock>

        <!-- Destinatarios de los recordatorios (solo admins) -->
        <ActivityRecipientsPanel
          v-if="isTourAdmin && activity.tour"
          :activity-uuid="activity.uuid"
          :tour-uuid="activity.tour"
        />

        <!-- Notifications -->
        <GlassBlock>
          <div class="flex items-center justify-between gap-2 mb-2.5">
            <p class="text-[11px] font-bold text-ink-2 tracking-[1px] uppercase">
              {{ t('activities.notificationsBlock') }}
            </p>
            <BtnSecondary
              v-if="isTourAdmin"
              small
              type="button"
              data-test="wa-preview-open"
              @click="showWaPreview = true"
            >
              <svg
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
              </svg>
              {{ t('waPreview.button') }}
            </BtnSecondary>
          </div>
          <div class="space-y-2">
            <!-- Loading -->
            <div
              v-if="loadingNotifs"
              class="flex items-center justify-center py-3"
            >
              <svg
                class="animate-spin text-ink-4"
                width="14"
                height="14"
                viewBox="0 0 24 24"
                fill="none"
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

            <!-- Error -->
            <p
              v-if="notifsError"
              class="text-[13px] text-failed-fg text-center py-2"
            >
              {{ notifsError }}
            </p>

            <!-- Alerta del día de show (solo shows; el error de carga lo cubre la lista) -->
            <ShowDayAlertStatus
              v-if="isShow && !loadingNotifs && !notifsError"
              :notifications="notifications"
              :activity-scheduled-at="activity.scheduled_at"
              :show-day-alert-enabled="tourAlertEnabled"
            />

            <!-- Confirmaciones de la actividad -->
            <p
              v-if="!loadingNotifs && confirmationSummary"
              class="text-[13px] font-semibold"
              :class="
                confirmationSummary.confirmed >= confirmationSummary.total
                  ? 'text-olive'
                  : 'text-ink-2'
              "
            >
              {{ t('confirmations.activitySummary', confirmationSummary) }}
            </p>

            <!-- List -->
            <NotificationCard
              v-for="notif in notifications"
              :key="notif.uuid"
              :notification="notif"
              :activity-uuid="activity.uuid"
              :activity-scheduled-at="activity.scheduled_at"
              :is-tour-manager="canManageNotifs"
              @refresh="loadNotifications"
            />

            <!-- Empty state -->
            <p
              v-if="!loadingNotifs && !notifsError && notifications.length === 0"
              class="text-[13px] text-ink-4 text-center py-2"
            >
              {{ t('activities.noNotifications') }}
            </p>

            <!-- Create button: TM de la gira o staff -->
            <button
              v-if="canManageNotifs"
              data-testid="create-notification"
              class="w-full flex items-center justify-center gap-1.5 py-2 min-h-[44px] lg:min-h-0 rounded-lg border border-dashed border-line text-[13px] font-medium text-ink-3 hover:text-ink hover:border-line-2 cursor-pointer bg-transparent transition-colors"
              @click="showCreateNotif = true"
            >
              <svg
                width="10"
                height="10"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.5"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <line
                  x1="12"
                  y1="5"
                  x2="12"
                  y2="19"
                /><line
                  x1="5"
                  y1="12"
                  x2="19"
                  y2="12"
                />
              </svg>
              {{ t('activities.createNotification') }}
            </button>
          </div>
        </GlassBlock>
      </div>
    </template>

    <!-- Aviso urgente -->
    <UrgentNoticeModal
      v-if="activity && activity.tour && canSendUrgent"
      :show="showUrgent"
      :activity-uuid="activity.uuid"
      :tour-uuid="activity.tour"
      :activity-title="activity.title"
      :activity-type-name="activity.activity_type?.name"
      @close="showUrgent = false"
      @sent="() => loadNotifications()"
    />

    <!-- Simular WhatsApp (fase C) -->
    <WhatsAppPreviewModal
      v-if="activity && isTourAdmin"
      :show="showWaPreview"
      :activity-uuid="activity.uuid"
      @close="showWaPreview = false"
    />

    <!-- Edit modal -->
    <EditActivityModal
      :show="showEdit"
      :activity="activity"
      @close="showEdit = false"
      @saved="onSaved"
    />

    <!-- Create notification modal -->
    <CreateNotificationModal
      v-if="canManageNotifs"
      :show="showCreateNotif"
      :activity="activity"
      @close="showCreateNotif = false"
      @created="() => loadNotifications()"
      @add-contacts="(uuid, ch) => { newNotifUuid = uuid; newNotifChannel = ch; showCreateNotif = false; showAddContactsForNew = true }"
    />

    <!-- Add contacts to freshly created notification -->
    <AddContactsToNotificationModal
      v-if="canManageNotifs"
      :show="showAddContactsForNew"
      :notification-uuid="newNotifUuid"
      :channel="newNotifChannel"
      @close="showAddContactsForNew = false"
      @added="() => { showAddContactsForNew = false; loadNotifications() }"
    />
  </div>
</template>
