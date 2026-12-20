<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useHead } from '@unhead/vue'
import { useNoIndex } from '@/composables/usePageMeta'
import {
  CrewConfirmError,
  useDaySheet,
  type ConfirmUiState,
  type DaySheetMode,
} from '@/composables/useDaySheet'
import { useToursStore } from '@/stores/tours'
import CrewHeader from '@/components/crew/CrewHeader.vue'
import DaySheetKeyTimes from '@/components/daysheet/DaySheetKeyTimes.vue'
import DaySheetTimeline from '@/components/daysheet/DaySheetTimeline.vue'
import DaySheetContacts from '@/components/daysheet/DaySheetContacts.vue'
import DaySheetBottomBar from '@/components/daysheet/DaySheetBottomBar.vue'
import DaySheetCancelled from '@/components/daysheet/DaySheetCancelled.vue'
import CrewFarewellCard from '@/components/crew/CrewFarewellCard.vue'
import { BTN_PRIMARY_CLASS } from '@/components/ui/btnClasses'
import { httpsUrl, longDate } from '@/utils/crewPortal'
import { dayKindLabel, fullDayLabel, noonIso, zoneLabel, type DaySectionId } from '@/utils/daySheet'
import { isTourEndDay, showFarewell } from '@/utils/tourEnd'

// Una vista para dos rutas: `crew-day` (pública, enlace del crew, sin sesión) y `tour-day-sheet`
// (con sesión: el TM y los admins ven lo mismo que el crew). Fuera de AppLayout: tiene su propia
// barra inferior y no convive con MobileNav.
const route = useRoute()
const { t, locale } = useI18n()
const { sheet, loading, error, load, reset, confirm } = useDaySheet()

const mode = computed<DaySheetMode>(() => (route.name === 'crew-day' ? 'crew' : 'tour'))
const token = computed(() => String(route.params.token ?? ''))
const tourUuid = computed(() => String(route.params.tourUuid ?? ''))
const date = computed(() => String(route.params.date ?? ''))

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/**
 * Actividad del aviso (`?a=<uuid>` del botón «Ver Day Sheet» del WhatsApp, plantillas v2 §4.2):
 * solo en el enlace del crew y solo si es un uuid; si no está en el día, no se resalta nada.
 */
const highlightUuid = computed(() => {
  if (mode.value !== 'crew') return ''
  const raw = route.query?.a
  const value = Array.isArray(raw) ? raw[0] : raw
  return typeof value === 'string' && UUID_RE.test(value) ? value.toLowerCase() : ''
})
const shownHighlight = computed(() => {
  const uuid = highlightUuid.value
  return uuid && sheet.value?.activities.some((a) => a.uuid.toLowerCase() === uuid)
    ? sheet.value.activities.find((a) => a.uuid.toLowerCase() === uuid)?.uuid ?? ''
    : ''
})

useNoIndex()
useHead({
  title: computed(() =>
    sheet.value
      ? t('daySheet.pageTitle', {
          tour: sheet.value.tour.name,
          date: longDate(sheet.value.date, locale.value),
        })
      : t('daySheet.loadingTitle')
  ),
  // El token va en la URL: ninguna petición a terceros (Maps, WhatsApp) debe llevarlo de Referer.
  meta: [{ name: 'referrer', content: 'no-referrer' }],
})

function refresh() {
  if (loading.value) return
  load(mode.value, { token: token.value, tourUuid: tourUuid.value, date: date.value })
}

// ─── Derivados ───────────────────────────────────────────────────────────────

const isDayOff = computed(() => sheet.value?.day_kind === 'day_off')

/** Canceladas desde el último Day Sheet (F4); ausente en backends anteriores = ninguna. */
const cancelledSinceLast = computed(() => sheet.value?.cancelled_since_last ?? [])
const showBar = computed(() => !!sheet.value && !isDayOff.value)

const zoneText = computed(() => {
  const s = sheet.value
  return s ? zoneLabel(s.timezone, noonIso(s.date, s.timezone)) : ''
})

const greetingName = computed(() =>
  mode.value === 'crew'
    ? sheet.value?.contact?.first_name || sheet.value?.contact?.display_name || ''
    : ''
)

/** En modo tour, un 404 es «gira no visible»: el texto del enlace del crew no aplica. */
const errorText = computed(() => {
  const code = error.value
  if (!code) return ''
  if (mode.value === 'tour' && code === 'invalid') return t('daySheet.errors.tour_not_found')
  // Miembro de la gira sin ser su TM: la consulta con su enlace personal.
  if (code === 'tm_only') return t('errors.tm_only')
  return t(`daySheet.errors.${code}`)
})

/** El TM no debe leer «Tu tour manager no ha compartido…». */
const contactsEmptyText = computed(() =>
  mode.value === 'tour' ? t('daySheet.contacts.emptyMember') : t('daySheet.contacts.empty')
)

/** Pill «Fin de gira» el último día (AJ14); sin `end_date` (backend viejo), nada. */
const tourEndPill = computed(() => {
  const s = sheet.value
  return s && isTourEndDay(s.date, s.tour.end_date) ? t('crewPortal.tourEnd') : ''
})

/**
 * Despedida (AJ15) en un día desde el final de la gira y solo si hoy ya es ese día o posterior:
 * abierta la víspera (desde el email del day sheet) no sale. Sin `today` ni `end_date`, nunca.
 */
const farewell = computed(() => {
  const s = sheet.value
  if (!s?.today || !s.tour.end_date) return false
  return s.date >= s.tour.end_date && showFarewell(s.today, s.tour.end_date)
})

const portalLink = computed(() => ({ name: 'crew-portal', params: { token: token.value } }))

// ─── Confirmar (crew) ────────────────────────────────────────────────────────

const confirmStates = ref<Record<string, ConfirmUiState>>({})

function setConfirmState(uuid: string, state: ConfirmUiState | null) {
  const next = { ...confirmStates.value }
  if (state) next[uuid] = state
  else delete next[uuid]
  confirmStates.value = next
}

/** Idempotente: un segundo toque (o `already_confirmed`) acaba igual, en «Confirmado». */
async function onConfirm(uuid: string) {
  if (mode.value !== 'crew' || !token.value || confirmStates.value[uuid] === 'sending') return
  setConfirmState(uuid, 'sending')
  try {
    await confirm(token.value, uuid)
    setConfirmState(uuid, null)
  } catch (e) {
    const code = e instanceof CrewConfirmError ? e.code : 'network'
    if (code === 'nothing_to_confirm') setConfirmState(uuid, 'nothing')
    // 404 `not_found`: la actividad se borró o pasó a borrador desde que se cargó el día.
    else if (code === 'not_found') setConfirmState(uuid, 'gone')
    else if (code === 'rate_limited') setConfirmState(uuid, 'rate_limited')
    // 404 `invalid` y 410: `useDaySheet` ya pasa la vista a la pantalla de enlace no válido.
    else setConfirmState(uuid, code === 'network' ? 'error' : null)
  }
}

// ─── Secciones y barra inferior ─────────────────────────────────────────────

const scrollEl = ref<HTMLElement | null>(null)
const scheduleEl = ref<HTMLElement | null>(null)
const contactsEl = ref<HTMLElement | null>(null)
const activeSection = ref<DaySectionId>('horario')

/** Margen (px) para dar por alcanzado el final del contenedor. */
const BOTTOM_SLACK = 4

/**
 * Pestaña activa según la posición real del scroll (se recalcula en cada `scroll`, también al
 * subir, al cargar el día y al redimensionar): «Contactos» si su sección ya ha entrado en el 40 %
 * superior del contenedor o si se ha llegado al final (una sección corta nunca alcanza esa
 * franja); si no, «Horario». Un día que cabe entero sin scroll se queda en «Horario»: ningún
 * `scroll` lo corregiría después.
 */
function updateActive() {
  const root = scrollEl.value
  const contacts = contactsEl.value
  if (!root || !contacts) return
  const scrollable = root.scrollHeight > root.clientHeight + BOTTOM_SLACK
  if (!scrollable) {
    activeSection.value = 'horario'
    return
  }
  if (root.scrollTop + root.clientHeight >= root.scrollHeight - BOTTOM_SLACK) {
    activeSection.value = 'contactos'
    return
  }
  const top = contacts.getBoundingClientRect().top - root.getBoundingClientRect().top
  activeSection.value = top <= root.clientHeight * 0.4 ? 'contactos' : 'horario'
}

function go(section: DaySectionId) {
  activeSection.value = section
  const el = section === 'horario' ? scheduleEl.value : contactsEl.value
  el?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
}

onMounted(() => {
  refresh()
  window.addEventListener('resize', updateActive, { passive: true })
})
onBeforeUnmount(() => window.removeEventListener('resize', updateActive))

// 403 `tm_only` en modo tour: la gira tampoco puede seguir en el selector de la app.
watch(error, (code) => {
  if (code === 'tm_only' && mode.value === 'tour' && tourUuid.value) {
    useToursStore().forgetTour(tourUuid.value)
  }
})

// Al pintar (o recargar) el día, la pestaña se ajusta a la geometría nueva sin esperar a un scroll.
watch(sheet, updateActive, { flush: 'post' })

// La actividad del aviso se lleva a la vista una sola vez por carga del día (no en cada recarga
// ni tras confirmar). Solo en el cliente: los watchers no corren en el prerender.
let scrolledTo = ''
watch(
  shownHighlight,
  async (uuid) => {
    if (!uuid) return
    const key = `${date.value}|${uuid}`
    if (scrolledTo === key) return
    scrolledTo = key
    await nextTick()
    const el = scrollEl.value?.querySelector<HTMLElement>(`[data-activity-uuid="${uuid}"]`)
    el?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
  },
  { flush: 'post' }
)

// Cambio de día o de enlace sin desmontar la vista: nada del día anterior a la vista.
watch(
  () => [mode.value, token.value, tourUuid.value, date.value],
  () => {
    reset()
    confirmStates.value = {}
    activeSection.value = 'horario'
    refresh()
  }
)
</script>

<template>
  <!-- Contenedor de scroll propio: main.css pone overflow:hidden en html/body. -->
  <div
    ref="scrollEl"
    data-testid="day-scroll"
    class="h-viewport overflow-y-auto overscroll-contain bg-bg text-ink pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
    @scroll.passive="updateActive"
  >
    <main
      class="max-w-md mx-auto px-4 pt-[calc(1.25rem+env(safe-area-inset-top))]"
      :class="
        showBar
          ? 'pb-[calc(72px+env(safe-area-inset-bottom))]'
          : 'pb-[calc(2.5rem+env(safe-area-inset-bottom))]'
      "
    >
      <!-- Carga inicial: esqueleto -->
      <div
        v-if="loading && !sheet"
        data-testid="day-loading"
        class="space-y-3"
        aria-busy="true"
      >
        <div class="h-32 rounded-lg bg-bg-4 animate-pulse motion-reduce:animate-none" />
        <div class="grid grid-cols-3 gap-2">
          <div class="h-24 rounded bg-bg-4 animate-pulse motion-reduce:animate-none" />
          <div class="h-24 rounded bg-bg-4 animate-pulse motion-reduce:animate-none" />
          <div class="h-24 rounded bg-bg-4 animate-pulse motion-reduce:animate-none" />
        </div>
        <div class="h-20 rounded bg-bg-4 animate-pulse motion-reduce:animate-none" />
        <div class="h-20 rounded bg-bg-4 animate-pulse motion-reduce:animate-none" />
        <div class="h-20 rounded bg-bg-4 animate-pulse motion-reduce:animate-none" />
      </div>

      <!-- Error sin datos -->
      <div
        v-else-if="error && !sheet"
        data-testid="day-error"
        :data-code="error"
        class="mt-16 bg-bg-3 border border-line rounded-lg p-6 text-center"
      >
        <p class="text-[15px] font-semibold text-ink mb-2">
          {{ t('daySheet.errorTitle') }}
        </p>
        <p class="text-[15px] text-ink-2 leading-relaxed">
          {{ errorText }}
        </p>
        <button
          v-if="error === 'network' || error === 'rate_limited'"
          type="button"
          data-testid="day-retry"
          class="mt-5 min-h-[44px] px-4 rounded-sm bg-acid text-night text-[14px] font-bold border-none cursor-pointer"
          @click="refresh"
        >
          {{ t('daySheet.retry') }}
        </button>
        <RouterLink
          v-if="error === 'day_not_available' && mode === 'crew' && token"
          data-testid="day-full-agenda"
          :to="portalLink"
          :class="[BTN_PRIMARY_CLASS, 'mt-5 justify-center no-underline']"
        >
          {{ t('daySheet.fullAgenda') }}
        </RouterLink>
        <div v-if="mode === 'tour'">
          <RouterLink
            data-testid="day-back-to-app"
            :to="{ name: 'home' }"
            class="mt-3 inline-flex items-center min-h-[44px] text-[14px] text-olive font-medium no-underline"
          >
            ← {{ t('daySheet.backToApp') }}
          </RouterLink>
        </div>
      </div>

      <template v-else-if="sheet">
        <!-- Cabecera oscura (común con el portal) -->
        <CrewHeader
          data-testid="day-header"
          :brand="t('daySheet.brand')"
          :image-url="httpsUrl(sheet.tour.artist_image_url)"
          :greeting="greetingName ? t('crewPortal.hello', { name: greetingName }) : ''"
          :title="sheet.tour.name"
          :date-line="fullDayLabel(sheet.date, locale)"
          :is-today="sheet.is_today"
          :pill="dayKindLabel(sheet.day_kind, t)"
          :extra-pill="tourEndPill"
          :zone-text="t('daySheet.localTime', { zone: zoneText })"
        >
          <div
            v-if="mode === 'crew' && token"
            class="flex justify-end mt-3"
          >
            <RouterLink
              data-testid="day-full-agenda"
              :to="portalLink"
              :class="[BTN_PRIMARY_CLASS, 'no-underline']"
            >
              {{ t('daySheet.fullAgenda') }}
            </RouterLink>
          </div>
        </CrewHeader>

        <div
          v-if="mode === 'tour'"
          class="mb-3 flex flex-wrap items-center justify-between gap-x-3"
        >
          <p
            data-testid="day-member-notice"
            class="flex-1 min-w-[200px] text-[13px] text-ink-2 bg-bg-3 border border-line rounded px-3 py-2"
          >
            {{ t('daySheet.memberNotice') }}
          </p>
          <RouterLink
            data-testid="day-back-to-app"
            :to="{ name: 'home' }"
            class="inline-flex items-center min-h-[44px] text-[14px] text-olive font-medium no-underline"
          >
            ← {{ t('daySheet.backToApp') }}
          </RouterLink>
        </div>

        <!-- Aviso de error en una recarga (se conserva el día) -->
        <p
          v-if="error"
          data-testid="day-refresh-error"
          class="mb-3 text-[14px] text-pending-fg bg-pending-bg rounded px-3 py-2"
        >
          {{ errorText }}
        </p>

        <!-- Día libre -->
        <template v-if="isDayOff">
          <div
            data-testid="day-off"
            class="bg-bg-3 border border-line rounded-lg p-6 text-center mb-4"
          >
            <p class="text-[20px] font-bold text-ink">
              {{ t('daySheet.dayOff.title') }}
            </p>
            <p class="text-[15px] text-ink-2 mt-1">
              {{ t('daySheet.dayOff.body') }}
            </p>
          </div>
          <CrewFarewellCard
            v-if="farewell"
            class="mb-4"
          />
          <DaySheetTimeline
            v-if="sheet.activities.length"
            :activities="sheet.activities"
            :zone="sheet.timezone"
            :date="sheet.date"
            :highlight-uuid="shownHighlight"
            :confirm-states="confirmStates"
            @confirm="onConfirm"
          />
          <DaySheetCancelled
            v-if="cancelledSinceLast.length"
            :items="cancelledSinceLast"
            :zone="sheet.timezone"
            :date="sheet.date"
          />
          <section
            v-if="sheet.contacts.length"
            class="mt-6"
          >
            <h2 class="text-[11px] font-bold uppercase tracking-[1px] text-ink-2 mb-2">
              {{ t('daySheet.contacts.title') }}
            </h2>
            <DaySheetContacts
              :contacts="sheet.contacts"
              :empty-text="contactsEmptyText"
            />
          </section>
        </template>

        <template v-else>
          <DaySheetKeyTimes
            :key-times="sheet.key_times"
            :zone="sheet.timezone"
          />

          <section
            id="horario"
            ref="scheduleEl"
            data-testid="day-schedule"
            class="mt-6 scroll-mt-4"
          >
            <h2 class="text-[11px] font-bold uppercase tracking-[1px] text-ink-2 mb-2">
              {{ t('daySheet.schedule') }}
            </h2>
            <DaySheetTimeline
              v-if="sheet.activities.length"
              :activities="sheet.activities"
              :zone="sheet.timezone"
              :date="sheet.date"
              :highlight-uuid="shownHighlight"
              :confirm-states="confirmStates"
              @confirm="onConfirm"
            />
            <p
              v-else
              class="text-[15px] text-ink-2"
            >
              {{ t('daySheet.noActivities') }}
            </p>
            <DaySheetCancelled
              v-if="cancelledSinceLast.length"
              :items="cancelledSinceLast"
              :zone="sheet.timezone"
              :date="sheet.date"
            />
            <CrewFarewellCard v-if="farewell" />
          </section>

          <section
            id="contactos"
            ref="contactsEl"
            data-testid="day-contacts"
            class="mt-6 scroll-mt-4"
          >
            <h2 class="text-[11px] font-bold uppercase tracking-[1px] text-ink-2 mb-2">
              {{ t('daySheet.contacts.title') }}
            </h2>
            <DaySheetContacts
              :contacts="sheet.contacts"
              :empty-text="contactsEmptyText"
            />
          </section>
        </template>
      </template>
    </main>

    <DaySheetBottomBar
      v-if="showBar"
      :active="activeSection"
      @go="go"
    />
  </div>
</template>
