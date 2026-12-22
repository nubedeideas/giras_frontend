<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import WhatsappMockup from './whatsapp-mockup.vue'
import TrafficControlPanel from './traffic-control-panel.vue'
import { useCtaSource } from '@/composables/useCtaSource'

const { t } = useI18n()
const { setCtaSource } = useCtaSource()

// «Ver cómo funciona» abre el vídeo demo de 45 s (el modal vive en LandingView, al final de la
// página, para que su H2 no sea el primero de la portada). Sin JS el enlace lleva a #funcionalidades.
const emit = defineEmits<{ openDemo: [event: MouseEvent] }>()

function openDemo(event: MouseEvent) {
  event.preventDefault()
  emit('openDemo', event)
}

const isMobile = ref(false)

// Iconos de las fuentes de importación (trazos tipo Lucide), junto a la primera línea.
const sources = [
  {
    id: 'pdf',
    paths: ['M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z', 'M14 2v6h6', 'M9 15h6', 'M9 11h6'],
  },
  {
    id: 'excel',
    paths: ['M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M3 9h18', 'M3 15h18', 'M9 3v18'],
  },
  {
    id: 'calendar',
    paths: ['M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M16 2v4', 'M8 2v4', 'M3 10h18'],
  },
  {
    id: 'photo',
    paths: ['M3 5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z', 'M9 9.5a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3z', 'M21 15l-5-5L5 21'],
  },
] as const

const updateViewportState = () => {
  isMobile.value = window.innerWidth < 1024
}

onMounted(() => {
  updateViewportState()
  window.addEventListener('resize', updateViewportState)
})

onUnmounted(() => {
  window.removeEventListener('resize', updateViewportState)
})
</script>

<template>
  <section
    class="relative flex flex-col overflow-hidden px-6 pt-[calc(6rem+env(safe-area-inset-top))] pb-10 sm:pt-[calc(7rem+env(safe-area-inset-top))] sm:pb-14 lg:min-h-screen lg:justify-center lg:pt-[calc(8rem+env(safe-area-inset-top))] lg:pb-16"
  >
    <div
      class="max-w-7xl mx-auto w-full grid grid-cols-1 lg:grid-cols-12 gap-12 items-center pb-4 sm:pb-6 lg:pb-8"
    >
      <div class="lg:col-span-7 space-y-8 z-10">
        <h1
          class="font-header text-7xl md:text-9xl leading-[0.85] tracking-tighter uppercase italic"
        >
          {{ t('landing.hero.headlinePart1') }}<span class="acid-green">{{
            t('landing.hero.headlineHighlight')
          }}</span>
          <br>
          {{ t('landing.hero.headlineLine2') }}
        </h1>
        <p class="max-w-lg text-white/60 text-sm md:text-base leading-relaxed">
          {{ t('landing.hero.subheadLine1') }}
          <span class="mt-1.5 flex flex-wrap items-center gap-1.5 sm:ml-1.5 sm:mt-0 sm:inline-flex">
            <span
              v-for="source in sources"
              :key="source.id"
              class="inline-flex items-center gap-1 border border-white/15 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-tight text-white/80"
            >
              <svg
                class="h-3 w-3 text-acid-green"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              >
                <path
                  v-for="(d, index) in source.paths"
                  :key="index"
                  :d="d"
                />
              </svg>
              {{ t(`landing.hero.sources.${source.id}`) }}
            </span>
          </span>
          <!-- en móvil los chips ya son un bloque: el <br> añadiría una línea vacía -->
          <br class="hidden sm:inline">{{ t('landing.hero.subheadLine2') }} <br>
          {{ t('landing.hero.subheadLine3') }} <br>
        </p>
        <div class="flex flex-col sm:flex-row gap-4 pt-4">
          <a
            href="#cta"
            class="bg-acid-green text-black px-8 py-4 font-bold text-lg uppercase tracking-tighter shadow-hard hover:translate-x-1 hover:translate-y-1 hover:!shadow-none transition-all text-center"
            @click="setCtaSource('hero')"
          >
          
            {{ t('landing.hero.ctaPrimary') }}
          </a>
          <a
            href="#funcionalidades"
            class="border border-white/20 hover:border-acid-green px-8 py-4 font-bold text-lg uppercase tracking-tighter transition-all glass text-center"
            aria-haspopup="dialog"
            data-testid="home-hero-demo"
            @click="openDemo"
          >
            {{ t('landing.hero.ctaSecondary') }}
          </a>
        </div>
      </div>

      <div
        class="relative lg:col-span-5 lg:flex lg:min-h-[600px] lg:items-center lg:justify-center"
      >
        <!-- Desktop: phone top-left, panel offset bottom-right of the whole column -->
        <template v-if="!isMobile">
          <div
            class="pointer-events-none absolute -left-28 -top-20 z-0 h-[620px] w-[560px] rounded-full bg-[rgba(192,255,0,0.32)] blur-[110px]"
            aria-hidden="true"
          />
          <div
            class="absolute left-0 top-0 z-10 w-full max-w-[260px] reveal-up shadow-[0_60px_150px_rgba(192,255,0,0.15)]"
          >
            <WhatsappMockup />
          </div>

          <div
            class="glass relative z-20 w-full max-w-[340px] left-28 top-40 border-white/20 p-5 reveal-up shadow-[0_30px_60px_rgba(0,0,0,0.8)]"
          >
            <TrafficControlPanel />
          </div>
        </template>

        <!-- Mobile/tablet: phone fills the available width; panel's top-left corner
             is pinned to the phone's own center so the header + first message stay readable -->
        <template v-else>
          <!-- no reveal-up here: this branch mounts async (after isMobile flips), missing the
               one-time IntersectionObserver pass in LandingView.vue and staying opacity:0 forever -->
          <div class="relative mx-auto w-full max-w-[260px]">
            <div
              class="pointer-events-none absolute inset-x-[-10%] top-1/2 -z-10 aspect-square -translate-y-1/2 rounded-full bg-[rgba(192,255,0,0.32)] blur-[110px]"
              aria-hidden="true"
            />
            <div class="shadow-[0_60px_150px_rgba(192,255,0,0.15)]">
              <WhatsappMockup />
            </div>
            <div
              class="glass absolute left-1/2 top-[55%] z-20 w-[92%] max-w-[250px] -translate-x-[42%] border-white/20 p-3 shadow-[0_30px_60px_rgba(0,0,0,0.8)]"
            >
              <TrafficControlPanel compact />
            </div>
          </div>
        </template>

        <div class="absolute -bottom-20 -left-20 w-64 h-64 bg-white/5 blur-[100px]" />
      </div>
    </div>

    <div
      class="absolute bottom-0 left-0 w-full overflow-hidden whitespace-nowrap border-y border-white/5 py-2"
    >
      <div class="inline-block animate-marquee uppercase text-[10px] tracking-[0.4em] opacity-30">
        {{ t('landing.hero.marquee') }}{{ t('landing.hero.marquee') }}
      </div>
    </div>
  </section>
</template>
