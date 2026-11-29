<script setup lang="ts">
import { ref, computed, nextTick, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { Translation as I18nT, useI18n } from 'vue-i18n'
import { useCalendarImport, type CalendarSubscription } from '@/composables/useCalendarImport'
import {
  deleteIcalSubscription,
  listIcalSubscriptions,
  syncIcalSubscription,
  type IcalSubscription,
} from '@/composables/useIcalSubscriptions'
import { isGoogleScopeMissing } from '@/composables/useGoogleIntegration'
import { useToursStore } from '@/stores/tours'
import { useGoogleStore } from '@/stores/google'
import { useAuthStore } from '@/stores/auth'
import { ApiError } from '@/utils/apiClient'
import { apiErrorCodes } from '@/utils/notificationErrors'
import {
  icalApiErrorKey,
  icalProblemText,
  icalReviewBadge,
  icalStatusBadge,
} from '@/utils/icalSubscriptions'
import GoogleConnectCta from './GoogleConnectCta.vue'
import GoogleCalendarLinkForm from '@/components/ical/GoogleCalendarLinkForm.vue'
import AppModal from '@/components/ui/AppModal.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import Pill from '@/components/ui/Pill.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'

/**
 * Ajustes › Calendarios › Google Calendar (F5b-1, P-F5b-2 = B): cada calendario de Google está
 * vinculado a una o varias giras. "Vincular calendario a una gira" abre `GoogleCalendarLinkForm`
 * con selector de gira (el mismo alta que Mi Gira, Importar y el onboarding). La lista sale de las
 * `CalendarSubscription` del usuario con sus vinculaciones (`GET ical-subscriptions/?provider=google`
 * agrupadas por `google_calendar.uuid`), y cada calendario ofrece "Sincronizar ahora" (encola la
 * lectura de sus vinculaciones) y "Desvincular" (quita sus vinculaciones y el calendario). Ya no se
 * crea ninguna suscripción sin gira; las heredadas sin vinculación ofrecen "Vincular a una gira" (abre
 * el alta con ese calendario preseleccionado) además de "Desvincular".
 */
const calImport = useCalendarImport()
const toursStore = useToursStore()
const googleStore = useGoogleStore()
const authStore = useAuthStore()
const route = useRoute()
const { t } = useI18n()

// Sin permiso de Calendar no se puede vincular: se ofrece "Conectar Google Calendar".
// `scopeMissing` cubre el caso de un 403 google_scope_missing con el estado aún sin refrescar.
const scopeMissing = ref(false)
const needsConnect = computed(
  () => !authStore.isDemoMode && (scopeMissing.value || googleStore.knownMissing('calendar'))
)

// Con el estado cargado y sin Calendar, la tarjeta "Cuenta de Google" de encima ya enseña el
// bloque completo con el consentimiento: aquí basta el aviso con el botón.
const compactCta = computed(() => googleStore.knownMissing('calendar'))

function onScopeMissing() {
  scopeMissing.value = true
  showForm.value = false
  void googleStore.load(true)
}

/** Giras abiertas que el usuario administra (la API responde 403/400 al resto). */
const adminTours = computed(() =>
  toursStore.tours
    .filter(
      (tour) =>
        tour.current_user_is_admin === true &&
        tour.status !== 'completed' &&
        tour.status !== 'cancelled'
    )
    .map((tour) => ({ uuid: tour.uuid, name: tour.name }))
)
const canLink = computed(() => !authStore.isDemoMode && !needsConnect.value)

const calendars = ref<CalendarSubscription[]>([])
const links = ref<IcalSubscription[]>([])
const loading = ref(false)
const loadFailed = ref(false)
const showForm = ref(false)
/** `calendar_id` preseleccionado al abrir el alta desde un calendario sin gira. */
const formCalendarId = ref<string | undefined>(undefined)

/** Vinculaciones de cada `CalendarSubscription` (por uuid). */
const linksByCalendar = computed(() => {
  const map = new Map<string, IcalSubscription[]>()
  for (const link of links.value) {
    const uuid = link.google_calendar?.uuid
    if (!uuid) continue
    if (!map.has(uuid)) map.set(uuid, [])
    map.get(uuid)!.push(link)
  }
  return map
})

function linksOf(cal: CalendarSubscription): IcalSubscription[] {
  return linksByCalendar.value.get(cal.uuid) ?? []
}

let request = 0
async function load() {
  const req = ++request
  loading.value = true
  loadFailed.value = false
  try {
    const [cals, googleLinks] = await Promise.all([
      calImport.listCalendars(),
      authStore.isDemoMode ? Promise.resolve([]) : listIcalSubscriptions(undefined, 'google'),
    ])
    if (req !== request) return
    calendars.value = cals
    links.value = googleLinks
  } catch {
    if (req !== request) return
    loadFailed.value = true
  } finally {
    if (req === request) loading.value = false
  }
}

function openForm(calendarId?: string) {
  if (!canLink.value) return
  formCalendarId.value = calendarId
  showForm.value = true
}

/** Calendario heredado sin vinculación (P-F5b-2 = B): se abre el alta con él preseleccionado. */
const formEl = ref<HTMLElement | null>(null)
async function linkToTour(cal: CalendarSubscription) {
  openForm(cal.calendar_id)
  await nextTick()
  formEl.value?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
}

function closeForm() {
  showForm.value = false
  void load()
}

function tourColor(link: IcalSubscription): string | null {
  return toursStore.tours.find((tour) => tour.uuid === link.tour)?.color ?? null
}

function problemText(link: IcalSubscription): string {
  const p = icalProblemText(link)
  if (!p) return ''
  return p.named ? t(p.key, p.named) : t(p.key)
}

function openReview(link: IcalSubscription) {
  if (toursStore.activeTour?.uuid !== link.tour) toursStore.setActiveTourByUuid(link.tour)
}

// ─── Sincronizar ahora ────────────────────────────────────────────────────────

const syncingUuid = ref<string | null>(null)
/** Aviso o error del último "Sincronizar ahora", por calendario (mensajes ya traducidos). */
const syncNotice = ref<{ uuid: string; text: string; error: boolean } | null>(null)

async function syncCalendar(cal: CalendarSubscription) {
  const targets = linksOf(cal).filter((l) => l.sync_enabled)
  if (syncingUuid.value || targets.length === 0) return
  syncingUuid.value = cal.uuid
  syncNotice.value = null
  let queued = 0
  let failure: unknown = null
  for (const link of targets) {
    try {
      await syncIcalSubscription(link.uuid)
      queued++
    } catch (e) {
      if (isGoogleScopeMissing(e)) {
        onScopeMissing()
        syncingUuid.value = null
        return
      }
      failure = failure ?? e
    }
  }
  syncingUuid.value = null
  if (queued > 0) {
    syncNotice.value = { uuid: cal.uuid, text: t('settings.calendars.linked.syncQueued'), error: false }
    void load()
  } else if (failure) {
    const tooSoon = apiErrorCodes(failure).includes('sync_too_soon')
    const { key, named } = icalApiErrorKey(failure)
    syncNotice.value = {
      uuid: cal.uuid,
      text: tooSoon ? t(key, named ?? {}) : t('settings.calendars.linked.syncError'),
      error: true,
    }
  }
}

// ─── Desvincular ──────────────────────────────────────────────────────────────

const unlinkTarget = ref<CalendarSubscription | null>(null)
const unlinking = ref(false)
const unlinkError = ref('')

function askUnlink(cal: CalendarSubscription) {
  unlinkTarget.value = cal
  unlinkError.value = ''
}

function isGone(e: unknown): boolean {
  return e instanceof ApiError && e.status === 404
}

/**
 * Quita las vinculaciones del calendario (cada DELETE reasigna `default_calendar` de su gira,
 * D-F5b-5) y después la `CalendarSubscription`. Las giras afectadas se recargan en el store.
 */
async function unlink() {
  const cal = unlinkTarget.value
  if (!cal || unlinking.value) return
  unlinking.value = true
  unlinkError.value = ''
  const tours = new Set<string>()
  try {
    for (const link of linksOf(cal)) {
      try {
        await deleteIcalSubscription(link.uuid)
      } catch (e) {
        if (!isGone(e)) throw e
      }
      tours.add(link.tour)
    }
    try {
      await calImport.deleteCalendar(cal.id)
    } catch (e) {
      if (!isGone(e)) throw e
    }
  } catch {
    unlinkError.value = t('settings.calendars.linked.unlinkError')
    void load()
    return
  } finally {
    unlinking.value = false
    for (const uuid of tours) void toursStore.refreshTour(uuid).catch(() => {})
  }
  unlinkTarget.value = null
  calendars.value = calendars.value.filter((c) => c.id !== cal.id)
  links.value = links.value.filter((l) => l.google_calendar?.uuid !== cal.uuid)
}

onMounted(async () => {
  await Promise.all([load(), authStore.isDemoMode ? null : googleStore.load()])
  // Vuelta de Google tras conectar Calendar: se abre el alta de la vinculación.
  if (
    route.query.google_connect === 'ok' &&
    route.query.purpose === 'calendar' &&
    canLink.value
  ) {
    openForm()
  }
})

defineExpose({ load })

const linkClass =
  'inline-flex items-center min-h-[44px] lg:min-h-0 p-0 text-[14px] font-medium bg-transparent border-none cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive disabled:opacity-60 disabled:cursor-not-allowed'
</script>

<template>
  <!-- ¿Cómo funciona? -->
  <div class="bg-acid-dim border border-line-acid rounded-xl px-3.5 py-3 mb-4 space-y-1.5">
    <p class="text-[13px] font-semibold text-olive">
      {{ t('settings.calendars.howItWorks.title') }}
    </p>
    <p
      class="text-[13px] text-ink-2 leading-relaxed"
      data-test="calendars-how"
    >
      <I18nT
        keypath="settings.calendars.howItWorks.general"
        tag="span"
      >
        <template #calendar>
          <span class="text-ink">{{ t('settings.calendars.howItWorks.generalName') }}</span>
        </template>
      </I18nT>
      {{ ' ' }}
      <I18nT
        keypath="settings.calendars.howItWorks.perTour"
        tag="span"
      >
        <template #calendar>
          <span class="text-ink">{{ t('settings.calendars.howItWorks.perTourName') }}</span>
        </template>
        <template #recommended>
          <span
            class="font-semibold text-olive"
            data-test="calendars-recommended"
          >{{ t('settings.calendars.howItWorks.recommended') }}</span>
        </template>
      </I18nT>
    </p>
    <p
      class="text-[13px] text-ink-2 leading-relaxed"
      data-test="calendars-link-hint"
    >
      {{ t('settings.calendars.howItWorks.linkHint') }}
    </p>
  </div>

  <!-- Título + vincular -->
  <div class="flex flex-wrap items-center justify-between gap-2 mb-2">
    <h3 class="text-[11px] font-bold text-ink-2 tracking-[0.6px] uppercase">
      {{ t('settings.calendars.linked.title') }}
    </h3>
    <BtnSecondary
      v-if="canLink && !showForm"
      type="button"
      small
      data-testid="calendar-open-form"
      @click="openForm()"
    >
      {{ t('settings.calendars.linked.add') }}
    </BtnSecondary>
  </div>

  <!-- Sin permiso de Google Calendar -->
  <GoogleConnectCta
    v-if="needsConnect"
    class="mb-3"
    :compact="compactCta"
    purpose="calendar"
    return-to="/settings?tab=calendars"
    :intro="t('googleIntegration.missing.calendar')"
  />

  <!-- Vincular calendario a una gira -->
  <div
    v-else-if="showForm"
    ref="formEl"
    class="bg-bg-3 border border-line rounded px-4 py-4 mb-3"
    data-testid="calendar-connect-form"
  >
    <GoogleCalendarLinkForm
      :key="formCalendarId ?? ''"
      :tour-uuid="null"
      :initial-calendar-id="formCalendarId"
      :tours="adminTours"
      return-to="/settings?tab=calendars"
      compact
      :cancel-label="t('common.cancel')"
      :close-label="t('common.close')"
      @created="load"
      @cancel="closeForm"
      @review="showForm = false"
    />
  </div>

  <!-- Cargando -->
  <div
    v-if="loading && calendars.length === 0"
    class="flex flex-col gap-2 py-2"
    role="status"
    :aria-label="t('settings.calendars.linked.loading')"
    data-testid="calendars-loading"
  >
    <div
      v-for="n in 2"
      :key="n"
      class="h-16 rounded bg-bg-2 animate-pulse"
    />
  </div>

  <!-- Error -->
  <div
    v-else-if="loadFailed"
    class="flex flex-col items-start gap-2 py-2"
  >
    <p
      class="text-[14px] text-failed-fg"
      role="alert"
      data-testid="calendars-load-error"
    >
      {{ t('settings.calendars.linked.loadError') }}
    </p>
    <BtnSecondary
      type="button"
      small
      @click="load"
    >
      {{ t('settings.calendars.linked.retry') }}
    </BtnSecondary>
  </div>

  <!-- Vacío -->
  <div
    v-else-if="calendars.length === 0 && !showForm"
    class="text-center py-6 space-y-1.5"
    data-testid="calendars-empty"
  >
    <p class="text-[14px] text-ink-2">
      {{ t('settings.calendars.linked.empty') }}
    </p>
    <p
      v-if="canLink"
      class="text-[13px] text-ink-2"
    >
      {{ t('settings.calendars.linked.emptyHint') }}
    </p>
  </div>

  <!-- Lista de calendarios con sus giras -->
  <ul
    v-else-if="calendars.length > 0"
    class="space-y-2"
  >
    <li
      v-for="cal in calendars"
      :key="cal.id"
      class="bg-bg-3 border border-line rounded px-3.5 py-3 flex flex-col gap-2.5"
      data-testid="calendar-item"
    >
      <div class="flex items-start gap-3">
        <div class="w-8 h-8 rounded-sm bg-bg-2 flex items-center justify-center flex-shrink-0 mt-0.5">
          <svg
            viewBox="0 0 24 24"
            width="16"
            height="16"
            aria-hidden="true"
          >
            <path
              fill="#4285F4"
              d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
            />
            <path
              fill="#34A853"
              d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
            />
            <path
              fill="#FBBC05"
              d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
            />
            <path
              fill="#EA4335"
              d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
            />
          </svg>
        </div>
        <div class="flex-1 min-w-0">
          <div class="flex items-center gap-1.5 flex-wrap">
            <p class="text-[15px] font-semibold text-ink break-words">
              {{ cal.calendar_name || cal.calendar_id }}
            </p>
            <Pill
              v-if="cal.is_active === false"
              data-testid="calendar-disabled"
            >
              {{ t('googleIntegration.status.disabled') }}
            </Pill>
          </div>
          <p class="text-[13px] text-ink-2 mt-0.5 break-all">
            {{ cal.calendar_id }}
          </p>
        </div>
      </div>

      <!-- Giras vinculadas -->
      <ul
        v-if="linksOf(cal).length > 0"
        class="flex flex-col gap-1.5"
        :aria-label="t('settings.calendars.linked.tours')"
      >
        <li
          v-for="link in linksOf(cal)"
          :key="link.uuid"
          class="flex flex-col gap-1 rounded-sm bg-bg-2 px-3 py-2"
          data-testid="calendar-link"
        >
          <div class="flex flex-wrap items-center gap-2">
            <span
              v-if="tourColor(link)"
              class="w-2.5 h-2.5 rounded-full flex-shrink-0"
              :style="{ background: tourColor(link)! }"
              aria-hidden="true"
            />
            <span
              class="flex-1 min-w-0 text-[14px] text-ink truncate"
              data-testid="calendar-link-tour"
            >{{ link.tour_name }}</span>
            <StatusBadge
              :status="icalStatusBadge(link).status"
              :label="t(icalStatusBadge(link).labelKey)"
              size="sm"
              data-testid="calendar-link-status"
            />
            <StatusBadge
              v-if="icalReviewBadge(link)"
              :status="icalReviewBadge(link)!.status"
              :label="t(icalReviewBadge(link)!.labelKey)"
              size="sm"
            />
          </div>
          <p
            v-if="problemText(link)"
            class="text-[13px] text-failed-fg"
            data-testid="calendar-link-problem"
          >
            {{ problemText(link) }}
          </p>
          <RouterLink
            v-if="link.pending_job?.status === 'ready'"
            :to="{ name: 'tour-import', params: { jobUuid: link.pending_job.uuid } }"
            :class="[linkClass, 'self-start text-olive hover:text-olive-strong']"
            data-testid="calendar-link-review"
            @click="openReview(link)"
          >
            {{ t('ical.form.reviewNow') }}
          </RouterLink>
        </li>
      </ul>
      <p
        v-else
        class="text-[13px] text-ink-2"
        data-testid="calendar-no-tour"
      >
        {{ t('settings.calendars.linked.noTour') }}
      </p>

      <p
        v-if="syncNotice && syncNotice.uuid === cal.uuid"
        class="text-[13px]"
        :class="syncNotice.error ? 'text-failed-fg' : 'text-ink-2'"
        :role="syncNotice.error ? 'alert' : 'status'"
        data-testid="calendar-sync-notice"
      >
        {{ syncNotice.text }}
      </p>

      <!-- Acciones -->
      <div class="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1 border-t border-line">
        <button
          v-if="linksOf(cal).some((l) => l.sync_enabled)"
          type="button"
          :class="[linkClass, 'text-ink hover:text-olive']"
          :disabled="syncingUuid !== null"
          data-testid="calendar-sync"
          @click="syncCalendar(cal)"
        >
          {{
            syncingUuid === cal.uuid
              ? t('settings.calendars.linked.syncing')
              : t('settings.calendars.linked.sync')
          }}
        </button>
        <button
          v-if="linksOf(cal).length === 0 && canLink"
          type="button"
          :class="[linkClass, 'text-olive hover:text-olive-strong']"
          data-testid="calendar-link-tour-action"
          @click="linkToTour(cal)"
        >
          {{ t('settings.calendars.linked.linkToTour') }}
        </button>
        <button
          type="button"
          :class="[linkClass, 'text-ink-2 hover:text-failed-fg']"
          data-testid="calendar-unlink"
          @click="askUnlink(cal)"
        >
          {{ t('settings.calendars.linked.unlink') }}
        </button>
      </div>
    </li>
  </ul>

  <!-- Confirmación de "Desvincular" -->
  <AppModal
    :show="unlinkTarget !== null"
    @close="unlinkTarget = null"
  >
    <button
      type="button"
      class="absolute top-3 right-3 flex items-center justify-center w-[44px] h-[44px] lg:w-8 lg:h-8 rounded-sm border border-line bg-bg-2 text-ink-2 cursor-pointer hover:bg-glass-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
      :aria-label="t('common.close')"
      data-testid="calendar-unlink-close"
      @click="unlinkTarget = null"
    >
      <svg
        width="11"
        height="11"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        aria-hidden="true"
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
    <div
      v-if="unlinkTarget"
      class="pr-12"
      data-testid="calendar-unlink-confirm"
    >
      <p class="text-[17px] font-bold text-ink break-words">
        {{
          t('settings.calendars.linked.unlinkTitle', {
            name: unlinkTarget.calendar_name || unlinkTarget.calendar_id,
          })
        }}
      </p>
      <p class="mt-2 text-[14px] text-ink-2">
        {{ t('settings.calendars.linked.unlinkConfirm') }}
      </p>
      <p
        v-if="linksOf(unlinkTarget).length > 0"
        class="mt-2 text-[14px] text-pending-fg rounded-sm bg-pending-bg px-3 py-2"
        data-testid="calendar-unlink-used"
      >
        {{ t('settings.calendars.removeUsed') }}:
        {{ linksOf(unlinkTarget).map((l) => l.tour_name).join(', ') }}
      </p>
    </div>
    <p
      v-if="unlinkError"
      class="mt-3 text-[13px] text-failed-fg"
      role="alert"
      data-testid="calendar-unlink-error"
    >
      {{ unlinkError }}
    </p>
    <div class="mt-4 flex flex-wrap gap-2">
      <BtnPrimary
        type="button"
        :disabled="unlinking"
        data-testid="calendar-unlink-yes"
        @click="unlink"
      >
        {{
          unlinking ? t('settings.calendars.linked.unlinking') : t('settings.calendars.linked.unlink')
        }}
      </BtnPrimary>
      <BtnSecondary
        type="button"
        data-testid="calendar-unlink-no"
        @click="unlinkTarget = null"
      >
        {{ t('common.cancel') }}
      </BtnSecondary>
    </div>
  </AppModal>
</template>
