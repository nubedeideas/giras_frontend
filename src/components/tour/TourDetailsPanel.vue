<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { DateTime } from 'luxon'
import type { TourFull } from '@/composables/useTours'
import { formatFollowers } from '@/composables/useSpotifySearch'
import { useToursStore } from '@/stores/tours'
import type { Tour, TourStatus } from '@/types'
import { tourBadge } from '@/utils/statusBadge'
import { alertTimeToInput } from '@/utils/showDayAlert'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import TourForm from '@/components/tour/TourForm.vue'
import NotificationsPauseToggle from '@/components/tour/NotificationsPauseToggle.vue'
import AssignCalendarModal from '@/components/modals/AssignCalendarModal.vue'
import IcalSubscribeModal from '@/components/ical/IcalSubscribeModal.vue'

/**
 * Pestaña «Datos» de Mi Gira: todos los datos de la gira en lectura y, para admins, la edición
 * con `TourForm` (layout `page`). `tour` es el detalle (GET /tours/{uuid}/); null tras responder
 * = error de carga.
 */
const props = defineProps<{
  tour: TourFull | null
  loading: boolean
  isAdmin: boolean
  editing: boolean
}>()
const emit = defineEmits<{
  'update:editing': [value: boolean]
  retry: []
  saved: [tour: Tour]
  posterChanged: [url: string | null]
  /** F5b-1 (C5): se vinculó o quitó un Google Calendar; `TourView` recarga el detalle. */
  changed: []
}>()

const { t, locale } = useI18n()
const toursStore = useToursStore()

const STATUS_KEYS: Record<TourStatus, string> = {
  draft: 'tours.statusDraft',
  active: 'tours.statusActive',
  completed: 'tours.statusCompleted',
  cancelled: 'tours.statusCancelled',
}

/** La gira del store: la usan el interruptor de la pausa y el modal del calendario. */
const storeTour = computed(() =>
  props.tour ? (toursStore.tours.find((x) => x.uuid === props.tour!.uuid) ?? null) : null
)

const empty = computed(() => t('tourHub.details.empty'))

function formatDate(iso: string | null | undefined): string {
  if (!iso) return empty.value
  const dt = DateTime.fromISO(iso)
  return dt.isValid ? dt.setLocale(locale.value).toLocaleString(DateTime.DATE_MED) : iso
}

const budgetLabel = computed(() => {
  const tour = props.tour
  if (!tour?.budget) return null
  const n = Number(tour.budget)
  if (!Number.isFinite(n)) return `${tour.budget} ${tour.currency}`
  try {
    return new Intl.NumberFormat(locale.value === 'es' ? 'es-ES' : 'en-GB', {
      style: 'currency',
      currency: tour.currency || 'EUR',
    }).format(n)
  } catch {
    return `${tour.budget} ${tour.currency}`
  }
})

const color = computed(() => (props.tour?.settings?.color as string) || storeTour.value?.color)

const ownerLabel = computed(() => {
  const tour = props.tour
  if (!tour) return ''
  return tour.owner?.full_name || tour.owner?.email || tour.owner_email || ''
})

const showDayAlertLabel = computed(() => {
  const tour = props.tour
  if (!tour) return ''
  if (!tour.show_day_alert_enabled) return t('tourHub.details.showDayAlertOff')
  const time = alertTimeToInput(tour.show_day_alert_time)
  if (time) return t('tourHub.details.showDayAlertOn', { time })
  return t('tourHub.details.showDayAlertDefault', {
    time: tour.show_day_alert_default_time || '—',
  })
})

/** D-F5b-5: `default_calendar` refleja las vinculaciones de Google (lo mantiene el backend). */
const hasCalendar = computed(() =>
  storeTour.value ? !!storeTour.value.default_calendar_id : !!props.tour?.default_calendar
)

// ─── Calendario ───────────────────────────────────────────────────────────────

const assignCalTour = ref<Tour | null>(null)
const icalTour = ref<Tour | null>(null)

function openIcal(tour: Tour) {
  assignCalTour.value = null
  icalTour.value = tour
}

// ─── Edición ──────────────────────────────────────────────────────────────────

const savedNotice = ref(false)
let noticeTimer: ReturnType<typeof setTimeout> | null = null

function onSaved(tour: Tour) {
  savedNotice.value = true
  if (noticeTimer) clearTimeout(noticeTimer)
  noticeTimer = setTimeout(() => {
    savedNotice.value = false
  }, 4000)
  emit('saved', tour)
}

onBeforeUnmount(() => {
  if (noticeTimer) clearTimeout(noticeTimer)
})

const CARD = 'bg-bg-3 border border-line rounded p-4'
const EYEBROW = 'text-[11px] font-bold text-ink-2 tracking-[0.8px] uppercase mb-3'
const DT = 'text-[12px] text-ink-2'
const DD = 'text-[15px] text-ink break-words'
/** Valor que puede faltar: «—» en `text-ink-2` (las dos variantes condicionales, ver CLAUDE.md). */
function ddClass(filled: unknown, extra = ''): string {
  return `text-[15px] break-words ${filled ? 'text-ink' : 'text-ink-2'} ${extra}`.trim()
}
</script>

<template>
  <div data-testid="tour-details">
    <!-- Cargando -->
    <div
      v-if="loading"
      class="grid grid-cols-1 lg:grid-cols-2 gap-4"
      data-testid="tour-details-loading"
      aria-busy="true"
    >
      <div
        v-for="n in 4"
        :key="n"
        class="h-40 rounded bg-line-soft animate-pulse"
      />
    </div>

    <!-- Error -->
    <div
      v-else-if="!tour"
      class="bg-bg-3 border border-line rounded p-6 text-center"
      data-testid="tour-details-error"
    >
      <p class="text-[15px] text-ink">
        {{ t('tourHub.details.loadError') }}
      </p>
      <BtnSecondary
        type="button"
        class="mt-3"
        data-testid="tour-details-retry"
        @click="emit('retry')"
      >
        {{ t('tourHub.details.retry') }}
      </BtnSecondary>
    </div>

    <!-- Edición -->
    <template v-else-if="editing && isAdmin">
      <TourForm
        mode="edit"
        layout="page"
        :tour="tour"
        @cancel="emit('update:editing', false)"
        @saved="onSaved"
        @poster-changed="(url) => emit('posterChanged', url)"
      />
    </template>

    <!-- Lectura -->
    <template v-else>
      <div class="flex flex-wrap items-center justify-between gap-3 mb-4">
        <p
          v-if="savedNotice"
          role="status"
          class="text-[14px] font-semibold text-sent-fg"
          data-testid="tour-details-saved"
        >
          {{ t('tourHub.details.saved') }}
        </p>
        <p
          v-else-if="!isAdmin"
          class="text-[14px] text-ink-2"
          data-testid="tour-details-readonly"
        >
          {{ t('tourHub.details.readOnly') }}
        </p>
        <span v-else />
        <BtnSecondary
          v-if="isAdmin"
          type="button"
          data-testid="tour-details-edit"
          @click="emit('update:editing', true)"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
            <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
          </svg>
          {{ t('tourHub.details.edit') }}
        </BtnSecondary>
      </div>

      <div class="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <!-- Artista -->
        <section
          :class="CARD"
          data-testid="tour-details-artist"
        >
          <h3 :class="EYEBROW">
            {{ t('tourHub.details.sections.artist') }}
          </h3>
          <div class="flex items-center gap-3">
            <img
              v-if="tour.spotify_image_url"
              :src="tour.spotify_image_url"
              :alt="tour.artist_name"
              class="w-14 h-14 rounded-sm object-cover flex-shrink-0 border border-line"
            >
            <div class="min-w-0">
              <p class="text-[17px] font-bold text-ink break-words">
                {{ tour.artist_name || empty }}
              </p>
              <p class="text-[14px] text-ink-2">
                {{ tour.genre || empty }}
              </p>
              <p
                v-if="(tour.spotify_followers ?? 0) > 0"
                class="text-[13px] text-ink mt-0.5 font-time tnum"
                data-testid="tour-details-followers"
              >
                {{
                  t('artist.followersSpotify', {
                    count: formatFollowers(tour.spotify_followers ?? 0, locale),
                  })
                }}
              </p>
            </div>
          </div>
        </section>

        <!-- Gira -->
        <section
          :class="CARD"
          data-testid="tour-details-tour"
        >
          <h3 :class="EYEBROW">
            {{ t('tourHub.details.sections.tour') }}
          </h3>
          <div class="flex flex-wrap items-center gap-2 mb-3">
            <span
              v-if="color"
              class="w-[10px] h-[10px] rounded-full flex-shrink-0"
              :style="{ background: color }"
              :aria-label="t('modal.color')"
            />
            <p class="text-[17px] font-bold text-ink break-words">
              {{ tour.name }}
            </p>
            <StatusBadge
              :status="tourBadge(tour.status)"
              :label="t(STATUS_KEYS[tour.status] ?? 'tours.statusDraft')"
              size="sm"
            />
          </div>
          <dl class="grid grid-cols-2 gap-x-4 gap-y-2.5">
            <div>
              <dt :class="DT">
                {{ t('modal.startDate') }}
              </dt>
              <dd
                :class="DD"
                class="font-time tnum"
                data-testid="tour-details-start"
              >
                {{ formatDate(tour.start_date) }}
              </dd>
            </div>
            <div>
              <dt :class="DT">
                {{ t('modal.endDate') }}
              </dt>
              <dd
                :class="DD"
                class="font-time tnum"
              >
                {{ formatDate(tour.end_date) }}
              </dd>
              <dd
                v-if="tour.duration_days"
                class="text-[13px] text-ink-2 font-time tnum"
                data-testid="tour-details-duration"
              >
                {{ t('tourHub.details.duration', { n: tour.duration_days }, tour.duration_days) }}
              </dd>
            </div>
            <div class="col-span-2">
              <dt :class="DT">
                {{ t('modal.timezone') }}
              </dt>
              <dd :class="ddClass(tour.timezone)">
                {{ tour.timezone || empty }}
              </dd>
            </div>
            <div>
              <dt :class="DT">
                {{ t('tourForm.startCity') }}
              </dt>
              <dd :class="ddClass(tour.start_city)">
                {{ tour.start_city || empty }}
              </dd>
            </div>
            <div>
              <dt :class="DT">
                {{ t('tourForm.endCity') }}
              </dt>
              <dd :class="ddClass(tour.end_city)">
                {{ tour.end_city || empty }}
              </dd>
            </div>
            <div
              class="col-span-2"
              data-testid="tour-details-base-city"
            >
              <dt :class="DT">
                {{ t('tourForm.baseCity') }}
              </dt>
              <dd :class="ddClass(tour.base_city)">
                {{ tour.base_city || empty }}
              </dd>
            </div>
            <div class="col-span-2">
              <dt :class="DT">
                {{ t('modal.description') }}
              </dt>
              <dd :class="ddClass(tour.description, 'whitespace-pre-line')">
                {{ tour.description || empty }}
              </dd>
            </div>
          </dl>
        </section>

        <!-- Equipo -->
        <section
          :class="CARD"
          data-testid="tour-details-team"
        >
          <h3 :class="EYEBROW">
            {{ t('tourHub.details.sections.team') }}
          </h3>
          <dl class="grid grid-cols-2 gap-x-4 gap-y-2.5">
            <div>
              <dt :class="DT">
                {{ t('tourHub.insights.members') }}
              </dt>
              <dd
                :class="DD"
                class="font-time tnum"
              >
                {{
                  t('tourHub.details.members', { n: tour.members_count ?? 0 }, tour.members_count ?? 0)
                }}
              </dd>
            </div>
            <div>
              <dt :class="DT">
                {{ t('modal.teamSize') }}
              </dt>
              <dd :class="ddClass(tour.team_size, 'font-time tnum')">
                {{ tour.team_size ?? empty }}
              </dd>
            </div>
            <div class="col-span-2">
              <dt :class="DT">
                {{ t('tourHub.details.owner') }}
              </dt>
              <dd :class="ddClass(ownerLabel)">
                {{ ownerLabel || empty }}
              </dd>
            </div>
          </dl>
        </section>

        <!-- Presupuesto (solo admins, D10) -->
        <section
          v-if="isAdmin"
          :class="CARD"
          data-testid="tour-details-budget"
        >
          <h3 :class="EYEBROW">
            {{ t('tourHub.details.sections.budget') }}
          </h3>
          <p class="text-[20px] font-bold text-ink font-time tnum">
            {{ budgetLabel ?? empty }}
          </p>
        </section>

        <!-- Avisos -->
        <section
          :class="CARD"
          data-testid="tour-details-notifications"
        >
          <h3 :class="EYEBROW">
            {{ t('tourHub.details.sections.notifications') }}
          </h3>
          <NotificationsPauseToggle
            v-if="storeTour"
            :tour="storeTour"
            class="mb-3"
          />
          <dl class="space-y-2.5">
            <div>
              <dt :class="DT">
                {{ t('tourForm.defaultGroup') }}
              </dt>
              <dd :class="DD">
                {{ tour.default_notification_group_name || t('tourForm.noDefaultGroup') }}
              </dd>
            </div>
            <div>
              <dt :class="DT">
                {{ t('showDayAlert.title') }}
              </dt>
              <dd
                :class="DD"
                class="font-time tnum"
                data-testid="tour-details-show-day-alert"
              >
                {{ showDayAlertLabel }}
              </dd>
            </div>
            <div
              v-if="isAdmin && tour.date_order"
              data-testid="tour-details-date-order"
            >
              <dt :class="DT">
                {{ t('dateOrderSetting.tourLabel') }}
              </dt>
              <dd :class="DD">
                {{ t(`dateOrderSetting.${tour.date_order}`) }}
              </dd>
            </div>
          </dl>
        </section>

        <!-- Bienvenida -->
        <section
          :class="CARD"
          data-testid="tour-details-welcome"
        >
          <h3 :class="EYEBROW">
            {{ t('tourHub.details.sections.welcome') }}
          </h3>
          <div class="flex items-start gap-3">
            <div
              class="w-20 h-20 flex-shrink-0 rounded-sm border border-line bg-glass overflow-hidden flex items-center justify-center"
            >
              <img
                v-if="tour.poster_image"
                :src="tour.poster_image"
                :alt="t('tourForm.poster')"
                class="w-full h-full object-cover"
                data-testid="tour-details-poster"
              >
              <span
                v-else
                class="text-[12px] text-ink-2 text-center px-1"
              >{{ t('tourForm.posterNone') }}</span>
            </div>
            <dl class="min-w-0 flex-1">
              <dt :class="DT">
                {{ t('tourForm.contactsText') }}
              </dt>
              <dd :class="ddClass(tour.contacts_text, 'whitespace-pre-line')">
                {{ tour.contacts_text || empty }}
              </dd>
            </dl>
          </div>
          <p class="text-[12px] text-ink-2 mt-3">
            {{ t('tourHub.details.welcomeHelp') }}
          </p>
        </section>

        <!-- Integraciones -->
        <section
          :class="CARD"
          data-testid="tour-details-integrations"
        >
          <h3 :class="EYEBROW">
            {{ t('tourHub.details.sections.integrations') }}
          </h3>
          <dl class="space-y-2.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <div>
                <dt :class="DT">
                  {{ t('modal.calendar') }}
                </dt>
                <dd :class="DD">
                  {{
                    hasCalendar
                      ? t('tourHub.details.calendarAssigned')
                      : t('tourHub.details.calendarNone')
                  }}
                </dd>
              </div>
              <BtnSecondary
                v-if="isAdmin && storeTour"
                type="button"
                small
                data-testid="tour-details-assign-calendar"
                @click="assignCalTour = storeTour"
              >
                {{ t('tourHub.details.calendarAssign') }}
              </BtnSecondary>
            </div>
            <div>
              <dt :class="DT">
                {{ t('tourHub.details.sheet') }}
              </dt>
              <dd :class="DD">
                <a
                  v-if="tour.google_sheet_url"
                  :href="tour.google_sheet_url"
                  target="_blank"
                  rel="noopener noreferrer"
                  class="inline-flex items-center min-h-[44px] lg:min-h-0 text-olive hover:text-olive-strong underline break-all focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive rounded-sm"
                >{{ tour.google_sheet_url }}</a>
                <span
                  v-else
                  class="text-ink-2"
                >{{ empty }}</span>
              </dd>
            </div>
          </dl>
        </section>

        <!-- Notas -->
        <section
          :class="CARD"
          data-testid="tour-details-notes"
        >
          <h3 :class="EYEBROW">
            {{ t('tourHub.details.sections.notes') }}
          </h3>
          <p :class="ddClass(tour.notes, 'whitespace-pre-line')">
            {{ tour.notes || empty }}
          </p>
        </section>
      </div>
    </template>

    <AssignCalendarModal
      :show="assignCalTour !== null"
      :tour="assignCalTour"
      @close="assignCalTour = null"
      @subscribe-ical="openIcal"
      @changed="emit('changed')"
    />
    <IcalSubscribeModal
      :show="icalTour !== null"
      :tour-uuid="icalTour?.uuid ?? null"
      @close="icalTour = null"
    />
  </div>
</template>
