<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import Pill from '@/components/ui/Pill.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import GoogleConnectCta from '@/components/settings/GoogleConnectCta.vue'
import GoogleConnectNotice from '@/components/settings/GoogleConnectNotice.vue'
import { useGoogleStore } from '@/stores/google'
import { useToursStore } from '@/stores/tours'
import { useImportsStore } from '@/stores/imports'
import {
  isGoogleDisconnected,
  isGoogleScopeMissing,
  type StartConnectOptions,
} from '@/composables/useGoogleIntegration'
import {
  useGoogleCalendarLink,
  type GoogleCalendarLinkState,
} from '@/composables/useGoogleCalendarLink'
import { useIcalSubscriptions, type IcalSubscription } from '@/composables/useIcalSubscriptions'
import { googleLinkErrorKey, icalErrorKey, pendingJobCount } from '@/utils/icalSubscriptions'
import { apiErrorCodes } from '@/utils/notificationErrors'

// Vincular un Google Calendar a la gira (F5b-1 §4.2), mismo contrato de eventos que
// `IcalSubscribeForm`: 0) sin el permiso `calendar`, `GoogleConnectCta`; 1) lista de calendarios de
// la cuenta (los ya vinculados a la gira, desactivados) y "Vincular"; 2) sondea la primera lectura
// (`pollUntilSynced`, 3 s, máx. 60 s) y ofrece "Revisar ahora" si deja un borrador. La gira puede
// venir fijada (`tourUuid`) o elegirse (`tours`, Ajustes). Tras vincular se recarga la gira del
// store: el backend fija `default_calendar` si no tenía (D-F5b-5, indicador "Cal ●").
const props = withDefaults(
  defineProps<{
    tourUuid: string | null
    /** Giras entre las que elegir cuando `tourUuid` es null (solo las que el usuario administra). */
    tours?: { uuid: string; name: string }[]
    /** Dentro de otro modal: sin título propio y "Volver" en vez de "Cancelar"/"Cerrar". */
    compact?: boolean
    /** Ruta a la que vuelve el OAuth de "Conectar Google Calendar". */
    returnTo: string
    /** Asistente: el OAuth vuelve al paso del asistente. */
    onboarding?: StartConnectOptions['onboarding']
    /** `false`: "Revisar ahora" solo emite `review` (el padre navega). */
    navigateOnReview?: boolean
    /** Sustituye el texto del botón secundario del paso de elegir. */
    cancelLabel?: string
    /** Sustituye el texto del botón secundario del resultado. */
    closeLabel?: string
    /** `calendar_id` de Google que sale preseleccionado (si está libre en la gira elegida). */
    initialCalendarId?: string
  }>(),
  {
    tours: () => [],
    compact: false,
    onboarding: undefined,
    navigateOnReview: true,
    cancelLabel: undefined,
    closeLabel: undefined,
    initialCalendarId: undefined,
  }
)
const emit = defineEmits<{
  created: [sub: IcalSubscription]
  cancel: []
  review: [jobUuid: string]
}>()

const { t } = useI18n()
const router = useRouter()
const googleStore = useGoogleStore()
const toursStore = useToursStore()
const importsStore = useImportsStore()
const { loading, linking, disconnected, load, link } = useGoogleCalendarLink()
const { pollUntilSynced } = useIcalSubscriptions()

const READ_TIMEOUT_MS = 60_000

type Phase = 'choose' | 'reading' | 'done'
const phase = ref<Phase>('choose')

const selectedTour = ref<string>(
  props.tourUuid ?? (props.tours.length === 1 ? props.tours[0].uuid : '')
)
const needsTourPicker = computed(() => props.tourUuid === null)
const tourId = computed(() => props.tourUuid ?? selectedTour.value)

const state = ref<GoogleCalendarLinkState | null>(null)
const loadFailed = ref(false)
const selected = ref(props.initialCalendarId ?? '')
/** Mensajes ya traducidos (nunca un código crudo). */
const tourError = ref('')
const formError = ref('')

const result = ref<IcalSubscription | null>(null)
const timedOut = ref(false)

const needsConnect = computed(() => disconnected.value || googleStore.knownMissing('calendar'))
const checking = computed(
  () =>
    !needsConnect.value &&
    ((googleStore.loading && !googleStore.status) || (loading.value && !state.value))
)

const calendars = computed(() => state.value?.googleCalendars ?? [])

function isLinked(calendarId: string): boolean {
  return !!state.value?.linkedCalendarIds.has(calendarId)
}

/** Preselección: la elegida si sigue libre; si no, el principal libre o el primero libre. */
function preselect() {
  const current = selected.value
  if (current && !isLinked(current) && calendars.value.some((c) => c.id === current)) return
  const free = calendars.value.filter((c) => !isLinked(c.id))
  selected.value = (free.find((c) => c.primary) ?? free[0])?.id ?? ''
}

let request = 0
async function refresh() {
  if (googleStore.knownMissing('calendar')) return
  const req = ++request
  loadFailed.value = false
  try {
    const s = await load(tourId.value || null)
    if (req !== request) return
    if (!s) {
      // Sin permiso: el estado global de Google puede estar viejo (cuenta revocada).
      void googleStore.load(true)
      return
    }
    state.value = s
    preselect()
  } catch {
    if (req === request) loadFailed.value = true
  }
}

onMounted(async () => {
  await googleStore.load()
  await refresh()
})

// Con selector de gira, los ya vinculados dependen de la gira elegida.
watch(tourId, () => {
  tourError.value = ''
  formError.value = ''
  void refresh()
})

onBeforeUnmount(() => {
  request++
})

async function submit() {
  if (linking.value) return
  tourError.value = ''
  formError.value = ''
  if (!tourId.value) {
    tourError.value = t('googleLink.tourRequired')
    return
  }
  const cal = calendars.value.find((c) => c.id === selected.value)
  if (!cal || isLinked(cal.id)) return
  let sub: IcalSubscription
  try {
    sub = await link(tourId.value, cal.id, cal.summary)
  } catch (e) {
    if (isGoogleScopeMissing(e)) {
      // `disconnected` ya está a true: se pinta "Conectar Google Calendar".
      if (isGoogleDisconnected(e)) void googleStore.load(true)
      return
    }
    const { key, named } = googleLinkErrorKey(e)
    formError.value = named ? t(key, named) : t(key)
    // Ya vinculado (otra pestaña u otro admin): se repinta la lista con el estado real.
    if (apiErrorCodes(e).includes('already_subscribed')) void refresh()
    return
  }
  // D-F5b-5: el alta puede haber fijado `default_calendar` ("Cal ●" en el selector de gira).
  void toursStore.refreshTour(sub.tour).catch(() => {})
  emit('created', sub)
  await read(sub)
}

async function read(sub: IcalSubscription) {
  result.value = sub
  timedOut.value = false
  phase.value = 'reading'
  try {
    const r = await pollUntilSynced(sub.uuid, { intervalMs: 3000, timeoutMs: READ_TIMEOUT_MS })
    if (r.cancelled) return
    if (r.sub) result.value = r.sub
    timedOut.value = r.timedOut
  } catch {
    // 4xx al leer el estado (borrada o sin permiso): se trata como "sigue en segundo plano".
    timedOut.value = true
  }
  phase.value = 'done'
  // La primera lectura puede haber dejado un borrador: el aviso de Mi Gira se recarga.
  importsStore.invalidate(sub.tour)
}

const readyJob = computed(() => {
  const j = result.value?.pending_job
  return j && j.status === 'ready' ? j : null
})
const foundCount = computed(() => (result.value ? pendingJobCount(result.value) : 0))

const doneText = computed(() => {
  const s = result.value
  if (!s || readyJob.value) return ''
  if (timedOut.value) return t('googleLink.slow')
  if (s.last_status === 'error') return t(icalErrorKey(s.last_error_code))
  if (s.last_status === 'tour_closed' || s.last_status === 'tour_ended') {
    return t('ical.errors.tour_closed')
  }
  const st = s.stats ?? {}
  if ((st.last_new ?? 0) + (st.last_changed ?? 0) + (st.last_cancelled ?? 0) > 0) {
    return t('ical.form.readNoDraft')
  }
  return t('googleLink.empty')
})
const doneIsError = computed(
  () => !timedOut.value && !readyJob.value && result.value?.last_status === 'error'
)

async function reviewNow() {
  const job = readyJob.value
  const sub = result.value
  if (!job || !sub) return
  // La revisión es de la gira de la vinculación: se activa antes de navegar.
  if (toursStore.activeTour?.uuid !== sub.tour) toursStore.setActiveTourByUuid(sub.tour)
  emit('review', job.uuid)
  if (props.navigateOnReview) {
    await router.push({ name: 'tour-import', params: { jobUuid: job.uuid } })
  }
}

const backLabel = computed(
  () => props.cancelLabel ?? (props.compact ? t('ical.form.back') : t('common.cancel'))
)
const doneLabel = computed(
  () => props.closeLabel ?? (props.compact ? t('ical.form.back') : t('common.close'))
)

const inputClass =
  'w-full min-h-[44px] lg:min-h-0 rounded-sm border bg-bg-3 px-3 py-2 text-[15px] text-ink placeholder:text-ink-3 focus:outline-none focus:border-olive'
</script>

<template>
  <div
    class="flex flex-col gap-4"
    data-test="google-link-form"
  >
    <!-- `pr-12`: deja sitio al botón de cerrar del modal. -->
    <div
      v-if="!compact"
      class="pr-12"
    >
      <p class="text-[17px] font-bold text-ink">
        {{ t('googleLink.title') }}
      </p>
    </div>

    <GoogleConnectNotice purpose="calendar" />

    <!-- ── Comprobando ──────────────────────────────────────────────────── -->
    <div
      v-if="phase === 'choose' && checking"
      class="flex flex-col gap-2"
      role="status"
      :aria-label="t('googleLink.loading')"
      data-test="google-link-loading"
    >
      <div
        v-for="n in 3"
        :key="n"
        class="h-11 rounded-sm bg-bg-2 animate-pulse"
      />
    </div>

    <!-- ── Sin conexión o sin permiso ──────────────────────────────────── -->
    <template v-else-if="phase === 'choose' && needsConnect">
      <GoogleConnectCta
        purpose="calendar"
        :return-to="returnTo"
        :intro="t('googleIntegration.missing.calendar')"
        :onboarding="onboarding"
      />
      <div>
        <BtnSecondary
          type="button"
          data-test="google-link-cancel"
          @click="emit('cancel')"
        >
          {{ backLabel }}
        </BtnSecondary>
      </div>
    </template>

    <!-- ── Error al cargar ─────────────────────────────────────────────── -->
    <div
      v-else-if="phase === 'choose' && loadFailed"
      class="flex flex-col items-start gap-3"
    >
      <p
        class="text-[14px] text-failed-fg rounded-sm bg-failed-bg px-3 py-2 w-full"
        role="alert"
        data-test="google-link-load-error"
      >
        {{ t('googleLink.loadError') }}
      </p>
      <div class="flex flex-wrap items-center gap-2">
        <BtnSecondary
          type="button"
          data-test="google-link-retry"
          @click="refresh"
        >
          {{ t('googleLink.retry') }}
        </BtnSecondary>
        <BtnSecondary
          type="button"
          data-test="google-link-cancel"
          @click="emit('cancel')"
        >
          {{ backLabel }}
        </BtnSecondary>
      </div>
    </div>

    <!-- ── Eligiendo ───────────────────────────────────────────────────── -->
    <form
      v-else-if="phase === 'choose'"
      class="flex flex-col gap-4"
      novalidate
      data-test="google-link-choose"
      @submit.prevent="submit"
    >
      <p class="text-[14px] text-ink-2">
        {{ t('googleLink.help') }}
      </p>

      <div
        v-if="needsTourPicker"
        class="flex flex-col gap-1.5"
      >
        <label
          for="google-link-tour"
          class="text-[13px] font-semibold text-ink"
        >{{ t('ical.form.tour') }}</label>
        <p
          v-if="tours.length === 0"
          class="text-[14px] text-ink-2"
          data-test="google-link-no-tours"
        >
          {{ t('googleLink.noTours') }}
        </p>
        <select
          v-else
          id="google-link-tour"
          v-model="selectedTour"
          data-test="google-link-tour"
          :class="[inputClass, tourError ? 'border-failed-fg' : 'border-line']"
          :aria-invalid="!!tourError || undefined"
        >
          <option
            value=""
            disabled
          >
            {{ t('ical.form.tourPlaceholder') }}
          </option>
          <option
            v-for="tour in tours"
            :key="tour.uuid"
            :value="tour.uuid"
          >
            {{ tour.name }}
          </option>
        </select>
        <p
          v-if="tourError"
          class="text-[13px] text-failed-fg"
          role="alert"
          data-test="google-link-tour-error"
        >
          {{ tourError }}
        </p>
      </div>

      <p
        v-if="calendars.length === 0"
        class="text-[14px] text-ink-2"
        data-test="google-link-no-calendars"
      >
        {{ t('googleLink.noCalendars') }}
      </p>
      <div
        v-else
        class="flex flex-col gap-1.5"
        role="radiogroup"
        :aria-label="t('googleLink.title')"
      >
        <button
          v-for="cal in calendars"
          :key="cal.id"
          type="button"
          role="radio"
          :aria-checked="selected === cal.id"
          :disabled="isLinked(cal.id)"
          class="w-full min-h-[44px] flex items-center gap-2.5 rounded-sm px-3 py-2 border text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive disabled:cursor-not-allowed"
          :class="selected === cal.id
            ? 'bg-glass-active border-olive cursor-pointer'
            : isLinked(cal.id)
              ? 'bg-bg-2 border-line'
              : 'bg-bg-3 border-line hover:bg-glass-hover cursor-pointer'"
          :data-test="`google-link-cal-${cal.id}`"
          @click="selected = cal.id"
        >
          <svg
            viewBox="0 0 24 24"
            width="16"
            height="16"
            class="flex-shrink-0"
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
          <span class="flex-1 min-w-0 flex flex-wrap items-center gap-1.5">
            <span class="text-[15px] text-ink truncate">{{ cal.summary }}</span>
            <Pill
              v-if="cal.primary"
              variant="b"
            >{{ t('googleLink.primary') }}</Pill>
          </span>
          <StatusBadge
            v-if="isLinked(cal.id)"
            status="sent"
            size="sm"
            :label="t('googleLink.alreadyLinked')"
            data-test="google-link-already"
          />
          <span
            v-else
            class="w-4 h-4 rounded-full border-2 flex items-center justify-center flex-shrink-0"
            :class="selected === cal.id ? 'border-olive bg-acid' : 'border-line-2 bg-transparent'"
            aria-hidden="true"
          >
            <span
              v-if="selected === cal.id"
              class="w-1.5 h-1.5 rounded-full bg-ink"
            />
          </span>
        </button>
      </div>

      <p
        v-if="formError"
        class="text-[14px] text-failed-fg rounded-sm bg-failed-bg px-3 py-2"
        role="alert"
        data-test="google-link-error"
      >
        {{ formError }}
      </p>

      <div class="flex flex-wrap items-center gap-2">
        <BtnPrimary
          type="submit"
          data-test="google-link-submit"
          :disabled="linking || !selected || (needsTourPicker && tours.length === 0)"
          :class="linking ? 'opacity-60 cursor-not-allowed' : ''"
        >
          {{ linking ? t('googleLink.linking') : t('googleLink.link') }}
        </BtnPrimary>
        <BtnSecondary
          type="button"
          data-test="google-link-cancel"
          @click="emit('cancel')"
        >
          {{ backLabel }}
        </BtnSecondary>
      </div>
    </form>

    <!-- ── Primera lectura ──────────────────────────────────────────────── -->
    <div
      v-else-if="phase === 'reading'"
      class="flex items-center gap-2.5"
      role="status"
      aria-live="polite"
      data-test="google-link-reading"
    >
      <svg
        class="animate-spin text-olive flex-shrink-0"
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
      <p class="text-[15px] text-ink">
        {{ t('googleLink.reading') }}
      </p>
    </div>

    <!-- ── Resultado ────────────────────────────────────────────────────── -->
    <div
      v-else
      class="flex flex-col items-start gap-3"
      data-test="google-link-done"
    >
      <p
        v-if="readyJob"
        class="text-[15px] text-ink"
        data-test="google-link-found"
      >
        {{ t('googleLink.found', { n: foundCount }, foundCount) }}
      </p>
      <p
        v-else
        :class="doneIsError
          ? 'text-[14px] text-failed-fg rounded-sm bg-failed-bg px-3 py-2 w-full'
          : 'text-[14px] text-ink-2'"
        :role="doneIsError ? 'alert' : undefined"
        data-test="google-link-done-text"
      >
        {{ doneText }}
      </p>
      <div class="flex flex-wrap items-center gap-2">
        <BtnPrimary
          v-if="readyJob"
          type="button"
          data-test="google-link-review"
          @click="reviewNow"
        >
          {{ t('googleLink.reviewNow') }}
        </BtnPrimary>
        <BtnSecondary
          type="button"
          data-test="google-link-close"
          @click="emit('cancel')"
        >
          {{ doneLabel }}
        </BtnSecondary>
      </div>
    </div>
  </div>
</template>
