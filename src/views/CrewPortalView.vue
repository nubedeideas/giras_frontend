<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useHead } from '@unhead/vue'
import { tourDisplayTitle } from '@/utils/tourTitle'
import { useNoIndex } from '@/composables/usePageMeta'
import { useCrewPortal, type CrewDay } from '@/composables/useCrewPortal'
import Pill from '@/components/ui/Pill.vue'
import CrewHeader from '@/components/crew/CrewHeader.vue'
import CrewDaySection from '@/components/crew/CrewDaySection.vue'
import CrewFarewellCard from '@/components/crew/CrewFarewellCard.vue'
import { dateRange, fileSize, httpsUrl, longDate } from '@/utils/crewPortal'
import { noonIso, zoneLabel } from '@/utils/daySheet'
import { isAfterTourEnd, isTourEndDay, showFarewell } from '@/utils/tourEnd'

// Vista pública sin layout ni sesión: no usa useAuthStore (el router tampoco, por meta.crew).
const route = useRoute()
const { t, locale } = useI18n()
const { portal, loading, error, load } = useCrewPortal()

const token = computed(() => String(route.params.token ?? ''))

useNoIndex()
useHead({
  title: computed(() =>
    portal.value
      ? t('crewPortal.pageTitle', { tour: tourDisplayTitle(portal.value.tour) })
      : t('crewPortal.loadingTitle')
  ),
  // El token va en la URL: ninguna petición a terceros (foto, mapas) debe llevarlo de Referer.
  meta: [{ name: 'referrer', content: 'no-referrer' }],
})

function refresh() {
  // `/crew/` sin token o con sufijos (ruta `crew-portal-invalid`): no hay nada que pedir.
  if (!token.value) {
    error.value = 'invalid'
    return
  }
  if (!loading.value) load(token.value)
}

onMounted(refresh)

// Llegada desde el enlace de Wallet en modo `agenda` (`/w/:token` → `?wallet=soon`): aviso
// informativo que se puede cerrar (plantillas v2, §4.1).
const walletDismissed = ref(false)
const walletSoon = computed(() => route.query?.wallet === 'soon' && !walletDismissed.value)

const dates = computed(() =>
  portal.value
    ? dateRange(portal.value.tour.start_date, portal.value.tour.end_date, locale.value)
    : ''
)

const cities = computed(() => {
  const tour = portal.value?.tour
  if (!tour) return ''
  if (tour.start_city && tour.end_city && tour.start_city !== tour.end_city) {
    return `${tour.start_city} → ${tour.end_city}`
  }
  return tour.start_city || tour.end_city
})

const modeNotice = computed(() => {
  const p = portal.value
  if (!p) return ''
  if (p.mode === 'upcoming') {
    return t('crewPortal.upcoming', { date: longDate(p.tour.start_date, locale.value) })
  }
  if (p.mode === 'finished') {
    return t('crewPortal.finished', {
      date: longDate(p.tour.end_date, locale.value),
      expires: longDate(p.expires_on, locale.value),
    })
  }
  return ''
})

const greetingName = computed(
  () => portal.value?.contact.first_name || portal.value?.contact.display_name || ''
)

/**
 * Días anteriores a hoy (spec day sheet y login, D12): los `past_days` de la API (ausentes en
 * backends viejos) y los días del rango ya pasados con actividades (modo `finished`).
 */
const pastDays = computed<CrewDay[]>(() => {
  const p = portal.value
  if (!p) return []
  return [...(p.past_days ?? []), ...p.days.filter((d) => d.date < p.today && d.activities.length)]
})

/**
 * Hoy y lo futuro. Con la gira terminada, `range.to` puede llegar a hoy si la gira es más corta
 * que la ventana del portal: esos días vacíos no se pintan como actuales. En cualquier modo, los
 * días vacíos después del último día de la gira tampoco (spec day sheet ajustes, AJ13); los que
 * tienen actividades, sí. El último día se pinta aunque esté vacío.
 */
const currentDays = computed<CrewDay[]>(() => {
  const p = portal.value
  if (!p) return []
  return p.days.filter(
    (d) =>
      d.date >= p.today &&
      (p.mode !== 'finished' || d.activities.length > 0) &&
      (d.activities.length > 0 || !isAfterTourEnd(d.date, p.tour.end_date))
  )
})

/** Despedida desde el último día de la gira (`today ≥ end_date`), nunca antes (AJ15). */
const farewell = computed(() => {
  const p = portal.value
  return !!p && showFarewell(p.today, p.tour.end_date)
})

const hasActivities = computed(() => currentDays.value.some((d) => d.activities.length))

// Plegado si hay actividades hoy o en adelante; desplegado con la gira terminada o sin nada
// por delante. Solo se reajusta si cambia ese criterio: un «Actualizar» no pliega lo abierto.
const pastOpenByDefault = computed(
  () =>
    portal.value?.mode === 'finished' || !currentDays.value.some((d) => d.activities.length)
)
const pastOpen = ref(false)
watch(
  pastOpenByDefault,
  (open) => {
    pastOpen.value = open
  },
  { immediate: true }
)

/** El backend solo abre días de `[range.from, range.to]` (y mañana): los anteriores, sin enlace. */
function canOpen(day: CrewDay): boolean {
  const p = portal.value
  return !!p && day.date >= p.range.from
}

const headerZone = computed(() => {
  const p = portal.value
  if (!p) return ''
  return t('daySheet.localTime', { zone: zoneLabel(p.timezone, noonIso(p.today, p.timezone)) })
})

const dateLine = computed(() => [dates.value, cities.value].filter(Boolean).join(' · '))
</script>

<template>
  <!-- Contenedor de scroll propio: main.css pone overflow:hidden en html/body para el
       dashboard, y el portal vive fuera de AppLayout (sin él no hay scroll). -->
  <div
    data-testid="crew-scroll"
    class="h-viewport overflow-y-auto overscroll-contain bg-bg text-ink pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
  >
    <main
      class="max-w-md mx-auto px-4 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-[calc(2.5rem+env(safe-area-inset-bottom))]"
    >
      <!-- Carga inicial: esqueleto -->
      <div
        v-if="loading && !portal"
        data-testid="crew-loading"
        class="animate-pulse space-y-3"
        aria-busy="true"
      >
        <div class="h-24 rounded-lg bg-bg-4 animate-pulse motion-reduce:animate-none" />
        <div class="h-5 w-1/3 rounded bg-bg-4 animate-pulse motion-reduce:animate-none" />
        <div class="h-20 rounded-lg bg-bg-4 animate-pulse motion-reduce:animate-none" />
        <div class="h-20 rounded-lg bg-bg-4 animate-pulse motion-reduce:animate-none" />
        <div class="h-20 rounded-lg bg-bg-4 animate-pulse motion-reduce:animate-none" />
      </div>

      <!-- Error sin datos -->
      <div
        v-else-if="error && !portal"
        data-testid="crew-error"
        :data-code="error"
        class="mt-16 bg-bg-3 border border-line rounded-lg p-6 text-center"
      >
        <p class="text-[15px] font-semibold text-ink mb-2">
          {{ t('crewPortal.errorTitle') }}
        </p>
        <p class="text-[15px] text-ink-2 leading-relaxed">
          {{ t(`crewPortal.errors.${error}`) }}
        </p>
        <button
          v-if="error === 'network' || error === 'rate_limited'"
          type="button"
          data-testid="crew-retry"
          class="mt-5 px-4 py-2 rounded-sm bg-acid text-ink text-[14px] font-bold border-none cursor-pointer"
          @click="refresh"
        >
          {{ t('crewPortal.retry') }}
        </button>
      </div>

      <template v-else-if="portal">
        <!-- Cabecera oscura (común con el day sheet); el póster ya no se pinta -->
        <CrewHeader
          data-testid="crew-header"
          :brand="t('crewPortal.brand')"
          :image-url="httpsUrl(portal.tour.artist_image_url)"
          :greeting="greetingName ? t('crewPortal.hello', { name: greetingName }) : ''"
          :title="portal.tour.name"
          :subtitle="portal.tour.artist_name"
          :date-line="dateLine"
          :pill="t(`crewPortal.modePill.${portal.mode}`)"
          :zone-text="headerZone"
        >
          <p
            v-if="modeNotice"
            data-testid="crew-mode"
            class="mt-3 text-[14px] text-ink-2 bg-glass border border-line rounded px-3 py-2"
          >
            {{ modeNotice }}
          </p>
        </CrewHeader>

        <div
          v-if="walletSoon"
          data-testid="crew-wallet-soon"
          role="status"
          class="mb-3 flex items-start gap-2 bg-lime-soft border border-line rounded px-3 py-2"
        >
          <p class="flex-1 text-[14px] text-ink">
            {{ t('crewPortal.walletSoon') }}
          </p>
          <button
            type="button"
            data-testid="crew-wallet-soon-close"
            class="flex-shrink-0 -my-1 -mr-2 w-11 h-11 flex items-center justify-center bg-transparent border-none text-ink-2 text-[18px] cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
            :aria-label="t('crewPortal.walletSoonClose')"
            @click="walletDismissed = true"
          >
            ×
          </button>
        </div>

        <!-- Aviso de error en una recarga (se conserva la agenda) -->
        <p
          v-if="error"
          data-testid="crew-refresh-error"
          class="mb-3 text-[14px] text-brand-orange bg-brand-orange-dim border border-line rounded px-3 py-2"
        >
          {{ t(`crewPortal.errors.${error}`) }}
        </p>

        <!-- Agenda -->
        <div class="flex items-center justify-between mb-2">
          <h2 class="text-[12px] font-bold text-ink-2 tracking-[1px] uppercase">
            {{ t('crewPortal.agenda') }}
          </h2>
          <button
            type="button"
            data-testid="crew-refresh"
            class="text-[14px] text-olive bg-transparent border-none cursor-pointer disabled:opacity-50"
            :disabled="loading"
            @click="refresh"
          >
            {{ t('crewPortal.refresh') }}
          </button>
        </div>

        <p
          v-if="!hasActivities && portal.next_activity_date"
          data-testid="crew-next-activity"
          class="mb-3 text-[14px] text-ink-2"
        >
          {{ t('crewPortal.nextActivity', { date: longDate(portal.next_activity_date, locale) }) }}
        </p>

        <!-- Días anteriores: plegados si hay hoy o futuro, desplegados con la gira terminada -->
        <div
          v-if="pastDays.length"
          data-testid="crew-past"
          class="mb-4"
        >
          <button
            type="button"
            data-testid="crew-past-toggle"
            class="w-full flex items-center justify-between gap-2 min-h-[44px] lg:min-h-0 py-1 px-1 bg-transparent border-none cursor-pointer text-left text-[15px] font-semibold text-ink-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive rounded-sm"
            :aria-expanded="pastOpen ? 'true' : 'false'"
            aria-controls="crew-past-days"
            @click="pastOpen = !pastOpen"
          >
            <span>{{ t('crewPortal.pastDays', { count: pastDays.length }) }}</span>
            <svg
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
              class="flex-shrink-0 transition-transform motion-reduce:transition-none"
              :class="pastOpen ? 'rotate-180' : 'rotate-0'"
            ><path d="m6 9 6 6 6-6" /></svg>
          </button>
          <div
            v-show="pastOpen"
            id="crew-past-days"
            data-testid="crew-past-days"
            class="mt-2"
          >
            <CrewDaySection
              v-for="day in pastDays"
              :key="day.date"
              :day="day"
              :token="token"
              :zone="portal.timezone"
              :can-open="canOpen(day)"
              :is-tour-end="isTourEndDay(day.date, portal.tour.end_date)"
              past
            />
          </div>
        </div>

        <CrewDaySection
          v-for="day in currentDays"
          :key="day.date"
          :day="day"
          :token="token"
          :zone="portal.timezone"
          :can-open="canOpen(day)"
          :is-tour-end="isTourEndDay(day.date, portal.tour.end_date)"
        />

        <CrewFarewellCard
          v-if="farewell"
          class="mb-4"
        />

        <!-- Documentos -->
        <section
          v-if="portal.documents.length"
          data-testid="crew-documents"
          class="mt-6"
        >
          <h2 class="text-[12px] font-bold text-ink-2 tracking-[1px] uppercase mb-2">
            {{ t('crewPortal.documents') }}
          </h2>
          <div
            v-for="doc in portal.documents"
            :key="doc.uuid"
            class="bg-bg-3 border border-line rounded p-3 mb-2 flex items-center gap-3"
          >
            <div class="flex-1 min-w-0">
              <Pill variant="n">
                {{ doc.document_type_display }}
              </Pill>
              <p class="text-[15px] text-ink mt-1 truncate">
                {{ doc.description || doc.file_name }}
              </p>
              <p
                v-if="fileSize(doc.file_size)"
                class="text-[13px] text-ink-4"
              >
                {{ fileSize(doc.file_size) }}
              </p>
            </div>
            <!-- Enlace directo a la URL absoluta: el backend responde con Content-Disposition:
                 attachment (las descargas por blob fallan en Safari de iOS). -->
            <!-- target=_blank: si el enlace se revoca entre la carga y el clic, el JSON de error
                 se abre en otra pestaña y no se pierde la agenda. -->
            <a
              data-testid="crew-download"
              :href="doc.download_url"
              target="_blank"
              rel="noreferrer noopener"
              download
              class="flex-shrink-0 px-3 py-2 rounded-sm bg-acid text-ink text-[14px] font-bold no-underline"
            >
              {{ t('crewPortal.download') }}
            </a>
          </div>
        </section>

        <!-- Contactos clave -->
        <section
          v-if="portal.tour.contacts_text"
          data-testid="crew-contacts"
          class="mt-6"
        >
          <h2 class="text-[12px] font-bold text-ink-2 tracking-[1px] uppercase mb-2">
            {{ t('crewPortal.keyContacts') }}
          </h2>
          <pre class="bg-bg-3 border border-line rounded p-3 text-[14px] text-ink-2 whitespace-pre-wrap break-words font-sans">{{ portal.tour.contacts_text }}</pre>
        </section>
      </template>
    </main>
  </div>
</template>
