<script setup lang="ts">
import { ref, computed, onMounted } from 'vue'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { useToursStore } from '@/stores/tours'
import { useGoogleStore } from '@/stores/google'
import GoogleConnectCta from '@/components/settings/GoogleConnectCta.vue'
import GoogleConnectNotice from '@/components/settings/GoogleConnectNotice.vue'
import GoogleCalendarLinkForm from '@/components/ical/GoogleCalendarLinkForm.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import ImportDropZone from '@/components/import/ImportDropZone.vue'
import ImportProgress from '@/components/import/ImportProgress.vue'
import type { ImportJob } from '@/composables/useImportJobs'
import { errorKey } from '@/utils/importReview'

const props = defineProps<{ tourId: number | null }>()
/** `reviewImport`: "Revisar ahora"; el asistente se cierra y navega a la revisión del job. */
const emit = defineEmits<{ next: []; skip: []; reviewImport: [jobUuid: string] }>()

const { t } = useI18n()
const authStore = useAuthStore()
const toursStore = useToursStore()
const googleStore = useGoogleStore()

/** Gira del asistente (id sintético de esta sesión → uuid). El retorno del OAuth guarda el uuid. */
const tour = computed(() =>
  props.tourId !== null ? (toursStore.tours.find((tr) => tr.id === props.tourId) ?? null) : null
)
const tourUuid = computed(() => tour.value?.uuid ?? null)

// ─── Google Calendar (F5b-1, C14) ─────────────────────────────────────────────
// El calendario se vincula a la gira con `GoogleCalendarLinkForm` (`useGoogleCalendarLink.link()`:
// reutiliza la `CalendarSubscription` si ya existe o la crea) y la gira del store se recarga tras
// vincular. Sin el permiso `calendar` se ofrece conectar o saltar (el paso es opcional).

/** Estado de Google leído (antes no se sabe si falta el permiso). */
const googleChecked = ref(false)
const disconnected = computed(() => googleChecked.value && googleStore.knownMissing('calendar'))
/** Ya hay una vinculación de esta sesión: el botón secundario del formulario pasa a "Continuar". */
const linked = ref(false)

function onLinkCancel() {
  if (linked.value) emit('next')
  else emit('skip')
}

onMounted(async () => {
  if (authStore.isDemoMode) return
  await googleStore.load()
  googleChecked.value = true
})

// ─── Archivo o foto (F2 A9) ───────────────────────────────────────────────────
// El paso "Agenda" ofrece Google Calendar o el importador (`entry_point=onboarding`,
// `expected=itinerary`). La revisión no se hace en el asistente: al estar listo se ofrece
// "Revisar ahora" (cierra el asistente y abre la revisión) o "Revisar después" (sigue; el job
// queda en el aviso de pendientes de Mi Gira).

type Source = 'google' | 'file'
const source = ref<Source>('google')

type FileStep = 'drop' | 'progress' | 'ready' | 'failed'
const fileStep = ref<FileStep>('drop')
const importJobUuid = ref<string | null>(null)
const importJob = ref<ImportJob | null>(null)
const importError = ref('')

/** Actividades encontradas: resumen del borrador, filas o recuento de la lista. */
const activitiesFound = computed(() => {
  const j = importJob.value
  if (!j) return 0
  return j.summary?.activities?.total ?? j.draft?.activities?.length ?? j.activities_found ?? 0
})

/** Personas del equipo encontradas (filas del borrador o recuento de la lista). */
const teamFound = computed(() => {
  const j = importJob.value
  if (!j) return 0
  return j.draft?.team?.length ?? j.people_found ?? 0
})

/** Sin agenda no se dice "Hemos encontrado 0 actividades": el equipo, si lo hay, o que no hay. */
const foundText = computed(() => {
  const n = activitiesFound.value
  if (n > 0) return t('onboarding.calendar.found', { n }, n)
  const people = teamFound.value
  if (people > 0) return t('onboarding.calendar.foundTeamOnly', { n: people }, people)
  return t('onboarding.calendar.foundNone')
})
const foundHint = computed(() => {
  if (activitiesFound.value > 0) return t('onboarding.calendar.reviewHint')
  return teamFound.value > 0 ? t('onboarding.calendar.reviewHintTeam') : ''
})

function onImportCreated(job: ImportJob) {
  importJobUuid.value = job.uuid
  importJob.value = null
  fileStep.value = 'progress'
}

function onImportReady(job: ImportJob) {
  importJob.value = job
  fileStep.value = 'ready'
}

function onImportFailed(job: ImportJob) {
  importJob.value = job
  importError.value = t(
    job.status === 'discarded' && job.error_code !== 'expired'
      ? 'importer.errors.generic'
      : errorKey(job.error_code)
  )
  fileStep.value = 'failed'
}

function resetFileImport() {
  importJobUuid.value = null
  importJob.value = null
  importError.value = ''
  fileStep.value = 'drop'
}

function reviewNow() {
  if (importJob.value) emit('reviewImport', importJob.value.uuid)
}
</script>

<template>
  <div>
    <!-- Demo mode notice -->
    <div
      v-if="authStore.isDemoMode"
      class="bg-glass border border-line rounded-xl px-4 py-5 text-center space-y-2"
    >
      <svg
        class="mx-auto text-ink-4"
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="1.5"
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
        <line
          x1="8"
          y1="2"
          x2="8"
          y2="6"
        /><line
          x1="16"
          y1="2"
          x2="16"
          y2="6"
        />
      </svg>
      <p class="text-[14px] font-semibold text-ink-2">
        {{ t('onboarding.calendar.demoTitle') }}
      </p>
      <p class="text-[13px] text-ink-3">
        {{ t('onboarding.calendar.demoBody') }}
      </p>
      <button
        class="w-full mt-2 text-[13px] text-ink-4 hover:text-ink-2 transition-colors bg-transparent border-none cursor-pointer py-1"
        @click="emit('skip')"
      >
        {{ t('onboarding.skip') }}
      </button>
    </div>

    <template v-else>
      <!-- Fuente: Google Calendar o archivo -->
      <div
        class="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-5"
        role="radiogroup"
        :aria-label="t('onboarding.steps.calendar')"
      >
        <button
          v-for="opt in [
            { key: 'google', label: 'Google Calendar', sub: t('onboarding.calendar.googleSourceSub') },
            { key: 'file', label: t('onboarding.calendar.fileSource'), sub: t('onboarding.calendar.fileSourceSub') },
          ]"
          :key="opt.key"
          type="button"
          role="radio"
          :aria-checked="source === opt.key"
          class="min-h-[44px] border rounded p-3 text-center cursor-pointer transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
          :class="source === opt.key ? 'border-olive bg-glass-active' : 'border-line bg-bg-2 hover:bg-glass-hover'"
          :data-test="`calendar-source-${opt.key}`"
          @click="source = opt.key as Source"
        >
          <span class="block text-[14px] font-semibold text-ink">{{ opt.label }}</span>
          <span class="block text-[13px] text-ink-2 mt-0.5">{{ opt.sub }}</span>
        </button>
      </div>

      <!-- ── Archivo o foto ──────────────────────────────────────────────────── -->
      <div
        v-if="source === 'file'"
        data-test="calendar-file"
      >
        <p
          v-if="!tourUuid"
          class="text-[14px] text-ink-2 rounded-sm bg-bg-2 border border-line px-3.5 py-3"
        >
          {{ t('onboarding.calendar.noTour') }}
        </p>
        <template v-else>
          <ImportDropZone
            v-if="fileStep === 'drop'"
            :tour-uuid="tourUuid"
            entry-point="onboarding"
            expected="itinerary"
            compact
            @created="onImportCreated"
          />
          <ImportProgress
            v-else-if="fileStep === 'progress'"
            :job-uuid="importJobUuid"
            expected="itinerary"
            @ready="onImportReady"
            @failed="onImportFailed"
          />
          <div
            v-else-if="fileStep === 'failed'"
            class="flex flex-col items-start gap-3"
          >
            <p
              class="text-[14px] text-failed-fg rounded-sm bg-failed-bg px-3 py-2 w-full"
              role="alert"
              data-test="calendar-import-failed"
            >
              {{ importError }}
            </p>
            <BtnSecondary
              type="button"
              @click="resetFileImport"
            >
              {{ t('importer.retry') }}
            </BtnSecondary>
          </div>
          <div
            v-else
            class="flex flex-col gap-3"
            data-test="calendar-import-ready"
          >
            <p
              class="text-[15px] font-semibold text-ink"
              data-test="calendar-import-found"
            >
              {{ foundText }}
            </p>
            <p
              v-if="foundHint"
              class="text-[14px] text-ink-2"
            >
              {{ foundHint }}
            </p>
            <div class="flex flex-col sm:flex-row gap-2">
              <BtnPrimary
                type="button"
                class="justify-center"
                data-test="calendar-review-now"
                @click="reviewNow"
              >
                {{ t('onboarding.calendar.reviewNow') }}
              </BtnPrimary>
              <BtnSecondary
                type="button"
                class="justify-center"
                data-test="calendar-review-later"
                @click="emit('next')"
              >
                {{ t('onboarding.calendar.reviewLater') }}
              </BtnSecondary>
            </div>
          </div>
        </template>
        <button
          v-if="fileStep === 'drop' || fileStep === 'failed'"
          type="button"
          class="w-full mt-3 min-h-[44px] lg:min-h-0 text-[13px] text-ink-2 hover:text-ink transition-colors bg-transparent border-none cursor-pointer py-1"
          data-test="calendar-file-skip"
          @click="emit('skip')"
        >
          {{ t('onboarding.skip') }}
        </button>
      </div>

      <template v-else>
        <!-- Comprobando el estado de Google -->
        <div
          v-if="!googleChecked"
          class="flex flex-col gap-2"
          role="status"
          :aria-label="t('onboarding.calendar.loading')"
        >
          <div
            v-for="n in 3"
            :key="n"
            class="h-11 rounded-sm bg-bg-2 animate-pulse"
          />
        </div>

        <!-- SIN CONECTAR (opcional: conectar o saltar) -->
        <div
          v-else-if="disconnected"
          class="space-y-3"
          data-testid="onb-calendar-disconnected"
        >
          <GoogleConnectNotice purpose="calendar" />
          <GoogleConnectCta
            purpose="calendar"
            return-to="/home"
            :intro="t('onboarding.calendar.connectIntro')"
            :onboarding="{ step: 'calendar', tourUuid }"
          />
          <BtnSecondary
            full
            data-testid="onb-calendar-skip"
            @click="emit('skip')"
          >
            {{ t('onboarding.skip') }}
          </BtnSecondary>
        </div>

        <!-- Sin gira (no debería pasar: el paso 1 la crea) -->
        <template v-else-if="!tourUuid">
          <p class="text-[14px] text-ink-2 rounded-sm bg-bg-2 border border-line px-3.5 py-3">
            {{ t('onboarding.calendar.noTour') }}
          </p>
          <button
            type="button"
            class="w-full mt-3 min-h-[44px] lg:min-h-0 text-[13px] text-ink-2 hover:text-ink transition-colors bg-transparent border-none cursor-pointer py-1"
            @click="emit('skip')"
          >
            {{ t('onboarding.skip') }}
          </button>
        </template>

        <!-- Vincular el Google Calendar a la gira -->
        <div
          v-else
          class="flex flex-col gap-3"
          data-testid="onb-calendar-link"
        >
          <p
            v-if="linked"
            class="text-[14px] text-sent-fg rounded-sm bg-sent-bg px-3 py-2"
            role="status"
            data-testid="onb-calendar-linked"
          >
            {{ t('onboarding.calendar.connectedReview') }}
          </p>
          <GoogleCalendarLinkForm
            :tour-uuid="tourUuid"
            return-to="/home"
            :onboarding="{ step: 'calendar', tourUuid }"
            compact
            :navigate-on-review="false"
            :cancel-label="t('onboarding.skip')"
            :close-label="t('onboarding.continue')"
            @created="linked = true"
            @review="(jobUuid) => emit('reviewImport', jobUuid)"
            @cancel="onLinkCancel"
          />
        </div>
      </template>
    </template>
  </div>
</template>
