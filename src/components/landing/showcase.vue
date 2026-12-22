<template>
  <section
    id="funcionalidades"
    class="relative scroll-mt-24 overflow-hidden border-y border-white/10 px-6 py-12 md:py-20"
  >
    <div class="mx-auto max-w-7xl">
      <div class="w-full space-y-8 md:space-y-10">
        <div class="reveal-up text-center">
          <h2 class="font-header text-5xl leading-none uppercase sm:text-6xl md:text-8xl">
            {{ t('landing.showcase.headingPart1') }} <br><span class="acid-green italic">{{
              t('landing.showcase.headingHighlight')
            }}</span>
          </h2>
        </div>

        <!-- rounded-4xl → rounded-[2rem] | border-white/15 → border-[rgba(255,255,255,0.15)] -->
        <div
          ref="sectionRef"
          class="glass showcase-shell rounded-[2rem] border-[rgba(255,255,255,0.15)] px-4 py-5 shadow-[0_30px_100px_rgba(0,0,0,0.45)] md:px-8 md:py-8"
        >
          <div
            class="grid items-center gap-8 lg:grid-cols-[minmax(0,0.9fr)_minmax(320px,1.1fr)] lg:gap-12"
          >
            <div class="order-1 space-y-4 md:space-y-5">
              <div class="text-[10px] uppercase tracking-[0.35em] text-white/40">
                {{ t('landing.showcase.activeStepLabel') }}
              </div>

              <!-- Desktop/tablet: vertical interactive list -->
              <div
                v-if="!isMobile"
                role="list"
                :aria-label="t('landing.showcase.flowAriaLabel')"
                class="space-y-2 md:space-y-3 relative"
              >
                <TransitionGroup name="fade-step">
                  <FeatureStep
                    v-for="(feature, index) in steps"
                    :key="feature.number"
                    :active="index === activeStep"
                    :number="feature.number"
                    :title="feature.title"
                    :desc="feature.desc"
                    :how-to="feature.howTo"
                    :how-label="t('landing.showcase.howLink')"
                    :how-aria="t('landing.showcase.howLinkAria', { title: feature.title })"
                    :aria-current="index === activeStep ? 'step' : undefined"
                    :aria-label="
                      t('landing.showcase.stepAriaLabel', {
                        n: index + 1,
                        total: steps.length,
                        title: feature.title,
                      })
                    "
                    @click="goToStep(index)"
                  />
                </TransitionGroup>
              </div>

              <!-- Mobile: tab navigation -->
              <div
                v-else
                class="space-y-4"
              >
                <div
                  role="tablist"
                  :aria-label="t('landing.showcase.flowAriaLabel')"
                  class="grid grid-cols-3 gap-2"
                >
                  <button
                    v-for="(feature, index) in steps"
                    :key="feature.number"
                    type="button"
                    role="tab"
                    :aria-selected="index === activeStep"
                    :aria-label="
                      t('landing.showcase.stepAriaLabel', {
                        n: index + 1,
                        total: steps.length,
                        title: feature.title,
                      })
                    "
                    :class="[
                      'flex flex-col items-center gap-1.5 border-b-2 py-3 text-center outline-none transition-all focus-visible:ring-2 focus-visible:ring-acid-green focus-visible:ring-offset-2 focus-visible:ring-offset-black',
                      index === activeStep
                        ? 'border-acid-green text-acid-green'
                        : 'border-white/10 text-white/40 active:text-white/70',
                    ]"
                    @click="goToStep(index)"
                  >
                    <span class="text-[10px] font-bold tracking-[0.3em]">{{ feature.number }}</span>
                    <span class="text-[9px] font-bold uppercase tracking-tight leading-tight">{{
                      feature.mobileHint
                    }}</span>
                  </button>
                </div>

                <!-- fade-panel, no fade-step: fade-step posiciona en absoluto el elemento que sale
                     (pensado para el TransitionGroup de escritorio) y aquí hacía saltar el bloque -->
                <Transition
                  name="fade-panel"
                  mode="out-in"
                >
                  <div
                    :key="activeStep"
                    class="min-h-[10rem] border-l-2 border-acid-green bg-acid-green/5 py-4 pl-4"
                  >
                    <h3 class="font-header text-3xl uppercase italic mb-1.5">
                      {{ steps[activeStep].title }}
                    </h3>
                    <p class="text-[11px] leading-relaxed font-mono text-white/70">
                      {{ steps[activeStep].desc }}
                    </p>
                    <RouterLink
                      :to="steps[activeStep].howTo"
                      :aria-label="
                        t('landing.showcase.howLinkAria', { title: steps[activeStep].title })
                      "
                      class="mt-1 inline-flex min-h-[44px] items-center gap-2 text-xs font-bold uppercase tracking-widest text-acid-green underline-offset-4 hover:underline"
                      data-testid="showcase-how-link"
                    >
                      {{ t('landing.showcase.howLink') }}
                      <span aria-hidden="true">&rarr;</span>
                    </RouterLink>
                  </div>
                </Transition>
              </div>

              <!-- Fuera de los pasos (son botones) y siempre en el HTML: enlace al artículo del blog -->
              <RouterLink
                to="/blog/que-es-un-day-sheet"
                class="inline-flex min-h-[44px] items-center gap-2 text-xs font-bold uppercase tracking-widest text-acid-green underline-offset-4 hover:underline lg:min-h-0"
                data-testid="showcase-day-sheet-link"
              >
                {{ t('landing.showcase.daySheetLink') }}
                <span aria-hidden="true">&rarr;</span>
              </RouterLink>
            </div>

            <!-- min-h tuned per breakpoint so the tallest card (calendar / whatsapp / day sheet) never gets clipped by contain:paint -->
            <div
              class="order-2 relative flex min-h-[34rem] items-center justify-center sm:min-h-[36rem] md:min-h-[38rem] lg:min-h-[35rem]"
            >
              <!-- bg-acid-green/18 → bg-[rgba(192,255,0,0.18)] | bg-white/6 → bg-white/[0.06] -->
              <div
                class="pointer-events-none absolute inset-x-[5%] top-1/2 -z-10 aspect-square -translate-y-1/2 rounded-full blur-[120px] transition-all duration-500 md:blur-[150px]"
                :class="activeStep === 1 ? 'bg-[rgba(192,255,0,0.18)]' : 'bg-white/[0.06]'"
                aria-hidden="true"
              />

              <!-- min-h matches the parent so contain:paint never crops card content -->
              <div
                class="showcase-stage relative min-h-[34rem] w-full max-w-[17rem] sm:min-h-[36rem] sm:max-w-sm md:min-h-[38rem] md:max-w-md lg:min-h-[36rem] lg:max-w-xl"
                aria-hidden="true"
              >
                <Transition
                  name="card-fade"
                  mode="out-in"
                >
                  <div
                    :key="'card-' + activeStep"
                    class="pointer-events-none absolute inset-0 flex items-center justify-center will-change-transform"
                  >
                    <!-- Paso 1: agenda importada (diseño claro para contrastar con el fondo) -->
                    <div
                      v-if="activeStep === 0"
                      class="w-full"
                    >
                      <div
                        class="overflow-hidden rounded-[1.25rem] bg-[#f5f5f0] text-[#111] shadow-[0_40px_100px_rgba(0,0,0,0.6)]"
                      >
                        <div
                          class="flex flex-wrap items-center gap-1.5 border-b border-[#e2e2dc] bg-white px-4 py-3"
                        >
                          <span class="mr-1 text-[9px] font-bold uppercase tracking-widest text-[#6e6e74]">
                            {{ t('landing.showcase.calendarCard.importedFrom') }}
                          </span>
                          <span
                            v-for="(source, index) in calendarSources"
                            :key="source"
                            :class="[
                              'rounded-full border px-2 py-0.5 text-[9px] font-bold',
                              index === 1
                                ? 'border-[#111] bg-[#111] text-white'
                                : 'border-[#cfcfc8] text-[#54545a]',
                            ]"
                          >{{ source }}</span>
                        </div>

                        <div class="grid gap-4 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] sm:gap-5 md:p-5">
                          <!-- Mes -->
                          <div>
                            <div class="mb-2 flex items-center justify-between">
                              <h4 class="font-header text-2xl uppercase leading-none md:text-3xl">
                                {{ t('landing.showcase.calendarCard.month') }}
                              </h4>
                              <div class="flex gap-1 text-[10px] text-[#6e6e74]">
                                <span
                                  class="flex h-5 w-5 items-center justify-center rounded border border-[#e2e2dc]"
                                >&lsaquo;</span>
                                <span
                                  class="flex h-5 w-5 items-center justify-center rounded border border-[#e2e2dc]"
                                >&rsaquo;</span>
                              </div>
                            </div>
                            <div
                              class="mb-1 grid grid-cols-7 text-center text-[8px] font-bold uppercase text-[#6e6e74]"
                            >
                              <span
                                v-for="(weekday, index) in calendarWeekdays"
                                :key="`wd-${index}`"
                              >{{ weekday }}</span>
                            </div>
                            <div class="grid grid-cols-7 gap-[3px] font-mono text-[9px]">
                              <div
                                v-for="cell in calendarCells"
                                :key="cell.key"
                                :class="[
                                  'relative flex aspect-square items-center justify-center rounded',
                                  cell.day === null
                                    ? ''
                                    : cell.selected
                                      ? 'bg-[#d4f25a] font-bold text-[#111]'
                                      : cell.active
                                        ? 'bg-white font-bold text-[#111]'
                                        : 'bg-white text-[#6e6e74]',
                                ]"
                              >
                                <template v-if="cell.day !== null">
                                  {{ cell.day }}
                                  <span
                                    v-if="cell.active && !cell.selected"
                                    class="absolute bottom-[3px] h-1 w-1 rounded-full bg-[#4a5e00]"
                                  />
                                </template>
                              </div>
                            </div>
                          </div>

                          <!-- Actividades del día -->
                          <div class="flex flex-col">
                            <div class="mb-2 flex items-center justify-between gap-2">
                              <span class="text-[11px] font-bold">
                                {{ t('landing.showcase.calendarCard.dayTitle') }}
                              </span>
                              <span
                                class="rounded-full bg-[#f4fadb] px-2 py-0.5 text-[9px] font-bold text-[#4a5e00]"
                              >{{ t('landing.showcase.calendarCard.dayBadge') }}</span>
                            </div>
                            <div class="space-y-1.5">
                              <div
                                v-for="item in calendarItems"
                                :key="item.id"
                                :class="[
                                  'flex items-center gap-2.5 rounded-lg px-3 py-2 text-[10px]',
                                  item.id === 'show'
                                    ? 'bg-[#111] text-white'
                                    : 'border border-[#e2e2dc] bg-white',
                                ]"
                              >
                                <span
                                  class="h-2 w-2 shrink-0 rounded-full"
                                  :style="{ backgroundColor: item.color }"
                                />
                                <span
                                  :class="[
                                    'font-mono text-[9px]',
                                    item.id === 'show' ? 'text-white/70' : 'text-[#6e6e74]',
                                  ]"
                                >{{ item.time }}</span>
                                <span class="truncate font-bold">
                                  {{ t(`landing.showcase.calendarCard.items.${item.id}`) }}
                                </span>
                              </div>
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>

                    <!-- Paso 2: el mismo mockup de WhatsApp del hero -->
                    <div
                      v-else-if="activeStep === 1"
                      class="w-full max-w-[230px] shadow-[0_60px_150px_rgba(192,255,0,0.15)] sm:max-w-[260px]"
                    >
                      <WhatsappMockup />
                    </div>

                    <!-- Paso 3: la vista del day sheet -->
                    <div
                      v-else
                      class="w-full max-w-[250px] sm:max-w-[280px]"
                    >
                      <DaySheetMockup />
                    </div>
                  </div>
                </Transition>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import FeatureStep from './feature-step.vue'
import DaySheetMockup from './day-sheet-mockup.vue'
import WhatsappMockup from './whatsapp-mockup.vue'

defineOptions({ name: 'LandingShowcase' })

const { t, tm } = useI18n()

// tm() (not t()) is required for array-valued keys — t() only resolves compiled
// string leaves and returns the key itself unresolved when it points at an array.
const list = (key: string) => computed(() => tm(key) as unknown as string[])
const calendarSources = list('landing.showcase.calendarCard.sources')
const calendarWeekdays = list('landing.showcase.calendarCard.weekdays')

// Diciembre de 2026 empieza en martes (lunes primero → 1 hueco). Días con actividad: 3-6.
const SELECTED_DAY = 4
const ACTIVE_DAYS = [3, 4, 5, 6]
const calendarCells = [
  { key: 'pad-0', day: null as number | null, selected: false, active: false },
  ...Array.from({ length: 31 }, (_, i) => {
    const day = i + 1
    return { key: `d-${day}`, day, selected: day === SELECTED_DAY, active: ACTIVE_DAYS.includes(day) }
  }),
  ...Array.from({ length: 3 }, (_, i) => ({ key: `pad-${i + 1}`, day: null, selected: false, active: false })),
]

// Mismo día que el mockup de WhatsApp y el panel del hero.
const calendarItems = [
  { id: 'departure', time: '08:00', color: '#6e6e74' },
  { id: 'flight', time: '11:35', color: '#1d4ed8' },
  { id: 'checkin', time: '15:00', color: '#b45309' },
  { id: 'soundcheck', time: '16:15', color: '#7e22ce' },
  { id: 'show', time: '21:30', color: '#d4f25a' },
] as const

type ShowcaseStep = {
  number: string
  title: string
  desc: string
  mobileHint: string
  howTo: string
}

const STEP_IDS = ['calendar', 'notification', 'daySheet'] as const

// Página de funcionalidad de cada paso (spec 2026-12-22-contenidos-web §4.2/§4.7). Rutas a mano:
// importar src/features/catalog metería el catálogo en el chunk de la portada.
const STEP_PAGES: Record<(typeof STEP_IDS)[number], string> = {
  calendar: '/funcionalidades/importar-itinerario-con-ia',
  notification: '/funcionalidades/avisos-whatsapp-equipo',
  daySheet: '/funcionalidades/day-sheet',
}

const steps = computed<ShowcaseStep[]>(() =>
  STEP_IDS.map((id, index) => ({
    number: String(index + 1).padStart(2, '0'),
    title: t(`landing.showcase.steps.${id}.title`),
    desc: t(`landing.showcase.steps.${id}.desc`),
    mobileHint: t(`landing.showcase.steps.${id}.mobileHint`),
    howTo: STEP_PAGES[id],
  }))
)

const sectionRef = ref<HTMLElement | null>(null)
const isMobile = ref(false)
const activeStep = ref(0)

const updateViewportState = () => {
  isMobile.value = window.innerWidth < 1024
}

const goToStep = (index: number) => {
  activeStep.value = index
}

onMounted(() => {
  updateViewportState()
  window.addEventListener('resize', updateViewportState)
})

onUnmounted(() => {
  window.removeEventListener('resize', updateViewportState)
})
</script>

<style scoped>
.showcase-shell {
  contain: layout paint;
}
.showcase-stage {
  contain: layout style paint;
}

.fade-step-move,
.fade-step-enter-active,
.fade-step-leave-active {
  transition: all 0.3s ease;
}
.fade-step-enter-from,
.fade-step-leave-to {
  opacity: 0;
  transform: translateY(10px);
}
.fade-step-leave-active {
  position: absolute;
}

.fade-panel-enter-active,
.fade-panel-leave-active {
  transition: opacity 0.2s ease;
}
.fade-panel-enter-from,
.fade-panel-leave-to {
  opacity: 0;
}

.card-fade-enter-active,
.card-fade-leave-active {
  transition:
    opacity 0.4s ease,
    transform 0.4s ease;
}
.card-fade-enter-from,
.card-fade-leave-to {
  opacity: 0;
  transform: scale(0.92);
}

@media (prefers-reduced-motion: reduce) {
  .showcase-stage > div,
  .showcase-shell *,
  .fade-step-enter-active,
  .fade-step-leave-active,
  .fade-panel-enter-active,
  .fade-panel-leave-active,
  .card-fade-enter-active,
  .card-fade-leave-active {
    animation-duration: 0.01ms !important;
    transition-duration: 0.01ms !important;
  }
}
</style>
