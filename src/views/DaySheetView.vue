<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useHead } from '@unhead/vue'
import { useNoIndex } from '@/composables/usePageMeta'
import { useDaySheet, type DaySheetMode } from '@/composables/useDaySheet'
import Pill from '@/components/ui/Pill.vue'
import DaySheetKeyTimes from '@/components/daysheet/DaySheetKeyTimes.vue'
import DaySheetTimeline from '@/components/daysheet/DaySheetTimeline.vue'
import DaySheetContacts from '@/components/daysheet/DaySheetContacts.vue'
import DaySheetBottomBar from '@/components/daysheet/DaySheetBottomBar.vue'
import { longDate } from '@/utils/crewPortal'
import { dayKindLabel, fullDayLabel, noonIso, zoneLabel, type DaySectionId } from '@/utils/daySheet'

// Una vista para dos rutas: `crew-day` (pública, enlace del crew, sin sesión) y `tour-day-sheet`
// (con sesión: el TM y los admins ven lo mismo que el crew). Fuera de AppLayout: tiene su propia
// barra inferior y no convive con MobileNav.
const route = useRoute()
const { t, locale } = useI18n()
const { sheet, loading, error, load, reset } = useDaySheet()

const mode = computed<DaySheetMode>(() => (route.name === 'crew-day' ? 'crew' : 'tour'))
const token = computed(() => String(route.params.token ?? ''))
const tourUuid = computed(() => String(route.params.tourUuid ?? ''))
const date = computed(() => String(route.params.date ?? ''))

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
  return t(`daySheet.errors.${code}`)
})

const portalLink = computed(() => ({ name: 'crew-portal', params: { token: token.value } }))

// ─── Secciones y barra inferior ─────────────────────────────────────────────

const scrollEl = ref<HTMLElement | null>(null)
const scheduleEl = ref<HTMLElement | null>(null)
const contactsEl = ref<HTMLElement | null>(null)
const activeSection = ref<DaySectionId>('horario')
let observer: IntersectionObserver | null = null

function observeSections() {
  if (!observer) return
  observer.disconnect()
  if (scheduleEl.value) observer.observe(scheduleEl.value)
  if (contactsEl.value) observer.observe(contactsEl.value)
}

function go(section: DaySectionId) {
  activeSection.value = section
  const el = section === 'horario' ? scheduleEl.value : contactsEl.value
  el?.scrollIntoView?.({ behavior: 'smooth', block: 'start' })
}

onMounted(() => {
  refresh()
  // Solo en el cliente: la sección activa es la que cruza la franja superior del contenedor.
  if (typeof IntersectionObserver !== 'undefined') {
    observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) activeSection.value = entry.target.id as DaySectionId
        }
      },
      { root: scrollEl.value, rootMargin: '0px 0px -60% 0px', threshold: 0 }
    )
    observeSections()
  }
})

onBeforeUnmount(() => {
  observer?.disconnect()
  observer = null
})

// Las secciones aparecen al llegar los datos: se observan entonces.
watch([scheduleEl, contactsEl], () => nextTick(observeSections))

// Cambio de día o de enlace sin desmontar la vista: nada del día anterior a la vista.
watch(
  () => [mode.value, token.value, tourUuid.value, date.value],
  () => {
    reset()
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
    class="h-screen h-dvh overflow-y-auto overscroll-contain bg-bg text-ink"
  >
    <main
      class="max-w-md mx-auto px-4 pt-5"
      :class="showBar ? 'pb-[calc(72px+env(safe-area-inset-bottom))]' : 'pb-10'"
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
          class="mt-5 inline-flex items-center justify-center min-h-[44px] px-4 rounded-sm bg-acid text-night text-[14px] font-bold no-underline"
        >
          {{ t('daySheet.fullAgenda') }}
        </RouterLink>
      </div>

      <template v-else-if="sheet">
        <!-- Cabecera oscura -->
        <header
          data-testid="day-header"
          class="sidebar-dark bg-bg text-ink rounded-lg p-4 mb-3"
        >
          <p class="text-[11px] font-bold uppercase tracking-[1px] text-acid">
            {{ t('daySheet.brand') }}
          </p>
          <p
            v-if="greetingName"
            class="text-[14px] text-ink-2 mt-2"
          >
            {{ t('crewPortal.hello', { name: greetingName }) }}
          </p>
          <h1 class="text-[28px] font-bold leading-tight text-ink break-words mt-1">
            {{ sheet.tour.name }}
          </h1>
          <p
            v-if="sheet.is_today"
            data-testid="day-today"
            class="text-[11px] font-bold uppercase tracking-[1px] text-olive mt-2"
          >
            {{ t('daySheet.today') }}
          </p>
          <p
            data-testid="day-date"
            class="font-time tnum text-[15px] text-ink-2 mt-1"
          >
            {{ fullDayLabel(sheet.date, locale) }}
          </p>
          <div class="flex flex-wrap items-center gap-x-2 gap-y-1 mt-2">
            <Pill
              data-testid="day-kind"
              variant="n"
            >
              {{ dayKindLabel(sheet.day_kind, t) }}
            </Pill>
            <span
              data-testid="day-zone"
              class="text-[13px] text-ink-2"
            >{{ t('daySheet.localTime', { zone: zoneText }) }}</span>
          </div>
          <RouterLink
            v-if="mode === 'crew' && token"
            data-testid="day-full-agenda"
            :to="portalLink"
            class="inline-flex items-center min-h-[44px] mt-1 text-[14px] text-olive no-underline"
          >
            {{ t('daySheet.fullAgenda') }}
          </RouterLink>
        </header>

        <p
          v-if="mode === 'tour'"
          data-testid="day-member-notice"
          class="mb-3 text-[13px] text-ink-2 bg-bg-3 border border-line rounded px-3 py-2"
        >
          {{ t('daySheet.memberNotice') }}
        </p>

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
          <DaySheetTimeline
            v-if="sheet.activities.length"
            :activities="sheet.activities"
            :zone="sheet.timezone"
          />
          <section
            v-if="sheet.contacts.length"
            class="mt-6"
          >
            <h2 class="text-[11px] font-bold uppercase tracking-[1px] text-ink-2 mb-2">
              {{ t('daySheet.contacts.title') }}
            </h2>
            <DaySheetContacts :contacts="sheet.contacts" />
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
            />
            <p
              v-else
              class="text-[15px] text-ink-2"
            >
              {{ t('daySheet.noActivities') }}
            </p>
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
            <DaySheetContacts :contacts="sheet.contacts" />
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
