<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import PublicLayout from '@/layouts/PublicLayout.vue'
import DemoVideoModal from '@/components/landing/demo-video-modal.vue'
import LandingFaq, { type FaqSectionItem } from '@/components/landing/faq-section.vue'
import WhatsappReminderCard from '@/components/landing/whatsapp-reminder-card.vue'
import DaySheetMockup from '@/components/landing/day-sheet-mockup.vue'
import { useJsonLd, usePageMeta } from '@/composables/usePageMeta'
import { landingPageSchema } from '@/utils/structuredData'
import { trackDemoOpen, type DemoPlacement } from '@/utils/analytics'
import { useLeadForm } from '@/composables/useLeadForm'
import { formatPlanPrice, useLivePlanPrices } from '@/composables/useLivePlanPrices'
import { LANDING_PLANS, formatPlanCount } from '@/utils/landingPlans'

const { t, tm, locale } = useI18n()

// FAQ de tour managers (spec 2026-12-22-contenidos-web §4.3.3). tm(): `items` es un array.
const faqItems = computed(() => tm('tmExtra.faq.items') as unknown as FaqSectionItem[])

usePageMeta({
  title: t('tmLanding.meta.title'),
  description: t('tmLanding.meta.description'),
  path: '/tour-managers',
  ogImage: 'https://giras.pro/video/og-tour-managers.jpg',
  ogImageAlt: t('tmLanding.meta.ogImageAlt'),
})

// Su WebPage con los vídeos y la FAQ: la aplicación (#software) y la organización van por @id.
// Getter: el bloque sigue al idioma activo.
useJsonLd(() =>
  landingPageSchema({
    path: '/tour-managers',
    name: t('tmLanding.meta.title'),
    description: t('tmLanding.meta.description'),
    audience: 'Tour managers',
    videos: [
      {
        name: t('tmLanding.meta.heroVideoName'),
        description: t('tmLanding.meta.heroVideoDescription'),
        contentPath: '/video/giras-tm-20s.mp4',
        thumbnailPath: '/video/giras-tm-20s-poster.jpg',
        duration: 'PT20S',
        uploadDate: '2026-12-13T12:00:00+01:00',
      },
      {
        name: t('tmLanding.meta.demoVideoName'),
        description: t('tmLanding.meta.demoVideoDescription'),
        contentPath: '/video/giras-demo-45s.mp4',
        thumbnailPath: '/video/giras-demo-45s-poster.jpg',
        duration: 'PT45S',
        uploadDate: '2026-12-13T12:00:00+01:00',
      },
    ],
    faq: faqItems.value.map(({ q, a }) => ({ q, a })),
  })
)

// «Qué recibe tu equipo»: destinos de los enlaces. Las páginas de funcionalidad llegan en la F4
// de la spec (/funcionalidades/day-sheet y /funcionalidades/portal-del-equipo); hasta entonces,
// la sección del day sheet del soporte, que también explica el portal.
const DAY_SHEET_HOW_TO = '/soporte#day-sheet'
const CREW_PORTAL_HOW_TO = '/soporte#day-sheet'

// «Precios por gira»: precios y límites de utils/landingPlans (los de la sección de precios de la
// portada). Como allí, al montar el precio fijo se sustituye por el del catálogo público; Custom
// es a medida y anual, sin importe.
const { livePrices } = useLivePlanPrices()
const pricingPlans = computed(() =>
  LANDING_PLANS.map((plan) => {
    const live = livePrices.value[plan.id]
    let price = t('tmExtra.pricing.customPrice')
    if (plan.price !== null) {
      price = live
        ? formatPlanPrice(live.price, live.currency, locale.value)
        : formatPlanPrice(plan.price, 'EUR', locale.value)
    }
    return {
      id: plan.id,
      name: plan.name,
      price,
      suffix: plan.price === null ? '' : t('tmExtra.pricing.perTour'),
      body: t(`tmExtra.pricing.plans.${plan.id}`, {
        shows: plan.maxShows === null ? '' : formatPlanCount(plan.maxShows, locale.value),
        count: plan.whatsappLimit === null ? '' : formatPlanCount(plan.whatsappLimit, locale.value),
      }),
    }
  })
)

const { email, emailError, isLoading, submitted, onEmailInput, handleSubmit } = useLeadForm({
  ctaSource: 'tm_landing',
})

// Iconos (trazos tipo Lucide, 24×24).
const pains = [
  {
    id: 'messages',
    paths: ['M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z', 'M8 9h8', 'M8 13h5'],
  },
  {
    id: 'change',
    paths: ['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20z', 'M12 6v6l4 2'],
  },
  {
    id: 'daySheet',
    paths: [
      'M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z',
      'M14 2v6h6',
      'M8 13h8',
      'M8 17h5',
    ],
  },
  {
    id: 'confirmed',
    paths: ['M22 11.08V12a10 10 0 1 1-5.93-9.14', 'M22 4 12 14.01l-3-3'],
  },
] as const

const steps = ['upload', 'review', 'confirm'] as const

const trust = [
  {
    id: 'noInstall',
    paths: [
      'M7 2h10a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z',
      'M12 18h.01',
    ],
  },
  {
    id: 'youDecide',
    paths: ['M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z', 'M9 12l2 2 4-4'],
  },
  {
    id: 'noCard',
    paths: [
      'M3 5h18a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z',
      'M2 10h20',
      'M3 3l18 18',
    ],
  },
] as const

// ── Vídeo del hero ──
// Sin atributo `autoplay`: el HTML prerenderizado no arranca solo, así quien pide menos
// movimiento ve el póster. Al montar se reproduce en silencio (permitido sin gesto) salvo con
// `prefers-reduced-motion`; si el navegador lo bloquea, queda el botón de reproducir.
const heroVideo = ref<HTMLVideoElement | null>(null)
const heroPlaying = ref(false)
const soundOn = ref(false)
// El botón grande de reproducir solo aparece si el autoplay no procede (movimiento reducido)
// o el navegador rechaza el play(); si no, parpadearía un frame en cada carga.
const showPlayOverlay = ref(false)

function playHero() {
  const video = heroVideo.value
  if (!video) return
  const playing = video.play()
  if (playing && typeof playing.catch === 'function') {
    playing.catch(() => {
      showPlayOverlay.value = true
    })
  }
}

function toggleHeroPlayback() {
  const video = heroVideo.value
  if (!video) return
  if (heroPlaying.value) video.pause()
  else playHero()
}

function toggleSound() {
  const video = heroVideo.value
  if (!video) return
  soundOn.value = !soundOn.value
  video.muted = !soundOn.value
  if (soundOn.value && !heroPlaying.value) playHero()
}

// ── Modal «Cómo funciona» ──
const demoModal = ref<InstanceType<typeof DemoVideoModal> | null>(null)
const demoOpen = ref(false)
let heroWasPlaying = false

// Se llama al modal en el mismo clic (no vía prop + render) para que su play() con sonido
// cuente como gesto del usuario; el disparador se pasa para devolverle el foco.
function openDemo(event: MouseEvent, placement: DemoPlacement) {
  trackDemoOpen(placement)
  heroWasPlaying = heroPlaying.value
  heroVideo.value?.pause()
  demoOpen.value = true
  demoModal.value?.open(event.currentTarget as HTMLElement | null)
}

function onDemoClosed() {
  demoOpen.value = false
  if (heroWasPlaying) playHero()
  heroWasPlaying = false
}

let observer: IntersectionObserver | null = null

onMounted(() => {
  const reduceMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (reduceMotion) showPlayOverlay.value = true
  else playHero()

  // PublicLayout no anima `.reveal-up` (lo hace LandingView): lo hacemos aquí.
  const revealed = document.querySelectorAll('.tm-landing .reveal-up')
  if (typeof IntersectionObserver === 'undefined' || reduceMotion) {
    revealed.forEach((el) => el.classList.add('active'))
    return
  }
  observer = new IntersectionObserver(
    (entries) =>
      entries.forEach((e) => {
        if (e.isIntersecting) e.target.classList.add('active')
      }),
    { threshold: 0.1 }
  )
  revealed.forEach((el) => observer?.observe(el))
})

onBeforeUnmount(() => {
  observer?.disconnect()
})
</script>

<template>
  <PublicLayout>
    <div
      class="tm-landing mx-auto max-w-6xl space-y-24 lg:space-y-32"
      :inert="demoOpen || undefined"
    >
      <!-- Hero -->
      <section
        class="-mt-14 grid grid-cols-1 items-center gap-10 lg:mt-0 lg:grid-cols-12 lg:gap-12"
        aria-labelledby="tm-hero-title"
      >
        <div class="space-y-6 lg:col-span-7">
          <p class="text-[11px] font-bold uppercase tracking-[0.4em] text-acid-green">
            {{ t('tmLanding.hero.eyebrow') }}
          </p>
          <h1
            id="tm-hero-title"
            class="font-header text-6xl uppercase leading-[0.9] tracking-tight sm:text-7xl lg:text-8xl"
          >
            {{ t('tmLanding.hero.titleBefore')
            }}<span class="acid-green italic pr-[0.15em]">{{ t('tmLanding.hero.titleHighlight') }}</span>{{ t('tmLanding.hero.titleAfter') }}
          </h1>
          <p class="max-w-xl text-sm leading-relaxed text-white/70 md:text-base">
            {{ t('tmLanding.hero.subtitle') }}
          </p>
          <div class="flex flex-col gap-4 pt-2 sm:flex-row">
            <a
              href="#prueba"
              class="flex min-h-[44px] items-center justify-center bg-acid-green px-8 py-4 text-center text-lg font-bold uppercase tracking-tighter text-black shadow-hard transition-all hover:translate-x-1 hover:translate-y-1 hover:!shadow-none"
            >
              {{ t('tmLanding.hero.ctaPrimary') }}
            </a>
            <button
              type="button"
              class="glass flex min-h-[44px] items-center justify-center gap-3 border border-white/20 px-8 py-4 text-lg font-bold uppercase tracking-tighter transition-all hover:border-acid-green"
              data-testid="tm-open-demo"
              @click="openDemo($event, 'hero')"
            >
              <svg
                class="h-4 w-4 text-acid-green"
                viewBox="0 0 24 24"
                fill="currentColor"
                aria-hidden="true"
              >
                <path d="M6 4l14 8-14 8z" />
              </svg>
              {{ t('tmLanding.hero.ctaDemo') }}
            </button>
          </div>
        </div>

        <div class="lg:col-span-5">
          <div
            class="relative mx-auto aspect-[9/16] w-[78%] max-w-[340px] overflow-hidden rounded-[2rem] border border-white/15 bg-black shadow-[0_40px_120px_rgba(192,255,0,0.18)]"
          >
            <video
              ref="heroVideo"
              class="h-full w-full object-cover"
              src="/video/giras-tm-20s.mp4"
              poster="/video/giras-tm-20s-poster.jpg"
              preload="metadata"
              muted
              loop
              playsinline
              :aria-label="t('tmLanding.hero.videoLabel')"
              data-testid="tm-hero-video"
              @play="heroPlaying = true"
              @pause="heroPlaying = false"
            />
            <button
              v-if="showPlayOverlay && !heroPlaying && !demoOpen"
              type="button"
              class="absolute inset-0 flex items-center justify-center bg-black/30"
              :aria-label="t('tmLanding.hero.play')"
              data-testid="tm-hero-play-overlay"
              @click="playHero"
            >
              <span
                class="flex h-16 w-16 items-center justify-center rounded-full bg-acid-green text-black shadow-hard"
              >
                <svg
                  class="ml-1 h-7 w-7"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M6 4l14 8-14 8z" />
                </svg>
              </span>
            </button>
            <div class="absolute bottom-3 right-3 flex gap-2">
              <button
                type="button"
                class="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/70 text-white transition-colors hover:border-acid-green hover:text-acid-green"
                :aria-label="heroPlaying ? t('tmLanding.hero.pause') : t('tmLanding.hero.play')"
                data-testid="tm-hero-playback"
                @click="toggleHeroPlayback"
              >
                <svg
                  v-if="heroPlaying"
                  class="h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M6 4h4v16H6zM14 4h4v16h-4z" />
                </svg>
                <svg
                  v-else
                  class="ml-0.5 h-4 w-4"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M6 4l14 8-14 8z" />
                </svg>
              </button>
              <button
                type="button"
                class="flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/70 text-white transition-colors hover:border-acid-green hover:text-acid-green"
                :aria-label="soundOn ? t('tmLanding.hero.soundOff') : t('tmLanding.hero.soundOn')"
                :aria-pressed="soundOn"
                data-testid="tm-hero-sound"
                @click="toggleSound"
              >
                <svg
                  class="h-5 w-5"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  aria-hidden="true"
                >
                  <path d="M11 5 6 9H2v6h4l5 4z" />
                  <template v-if="soundOn">
                    <path d="M15.54 8.46a5 5 0 0 1 0 7.07" />
                    <path d="M19.07 4.93a10 10 0 0 1 0 14.14" />
                  </template>
                  <template v-else>
                    <path d="m22 9-6 6" />
                    <path d="m16 9 6 6" />
                  </template>
                </svg>
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- Dolor → alivio -->
      <section
        class="reveal-up space-y-8"
        aria-labelledby="tm-pains-title"
      >
        <div class="space-y-3">
          <p class="text-[11px] font-bold uppercase tracking-[0.4em] text-acid-green">
            {{ t('tmLanding.pains.eyebrow') }}
          </p>
          <h2
            id="tm-pains-title"
            class="font-header text-5xl uppercase leading-none md:text-6xl"
          >
            {{ t('tmLanding.pains.heading') }}
          </h2>
        </div>
        <ul class="grid grid-cols-1 gap-4 md:grid-cols-2">
          <li
            v-for="pain in pains"
            :key="pain.id"
            class="glass flex gap-4 border-white/10 p-6"
          >
            <svg
              class="mt-1 h-6 w-6 shrink-0 text-acid-green"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path
                v-for="(d, index) in pain.paths"
                :key="index"
                :d="d"
              />
            </svg>
            <div class="space-y-2">
              <h3 class="text-base font-bold leading-snug text-white">
                {{ t(`tmLanding.pains.items.${pain.id}.title`) }}
              </h3>
              <p class="text-sm leading-relaxed text-white/70">
                {{ t(`tmLanding.pains.items.${pain.id}.body`) }}
              </p>
              <RouterLink
                v-if="pain.id === 'daySheet'"
                to="/blog/que-es-un-day-sheet"
                class="inline-flex min-h-[44px] items-center gap-2 text-xs font-bold uppercase tracking-widest text-acid-green underline-offset-4 hover:underline lg:min-h-0"
                data-testid="tm-day-sheet-link"
              >
                {{ t('tmLanding.pains.items.daySheet.link') }}
                <span aria-hidden="true">&rarr;</span>
              </RouterLink>
            </div>
          </li>
        </ul>
      </section>

      <!-- Cómo funciona: una tarjeta con la demo en el centro y los 3 pasos debajo -->
      <section
        class="reveal-up glass space-y-8 border-white/10 p-5 sm:p-8"
        aria-labelledby="tm-steps-title"
      >
        <div class="space-y-3">
          <p class="text-[11px] font-bold uppercase tracking-[0.4em] text-acid-green">
            {{ t('tmLanding.steps.eyebrow') }}
          </p>
          <h2
            id="tm-steps-title"
            class="font-header text-5xl uppercase leading-none md:text-6xl"
          >
            {{ t('tmLanding.steps.heading') }}
          </h2>
        </div>

        <button
          type="button"
          class="group relative mx-auto block aspect-[4/5] w-full overflow-hidden border border-white/15 transition-shadow hover:ring-2 hover:ring-acid-green focus:outline-none focus-visible:ring-4 focus-visible:ring-acid-green md:aspect-[16/10] lg:max-w-4xl"
          :aria-label="t('tmLanding.steps.watchAria')"
          data-testid="tm-open-demo-steps"
          @click="openDemo($event, 'steps')"
        >
          <img
            src="/video/como-funciona.jpg"
            :alt="t('tmLanding.steps.imageAlt')"
            width="900"
            height="1125"
            loading="lazy"
            decoding="async"
            class="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
          >
          <span
            class="absolute inset-0 bg-gradient-to-t from-black/90 via-black/30 to-transparent"
            aria-hidden="true"
          />
          <span
            class="absolute inset-0 flex items-center justify-center"
            aria-hidden="true"
          >
            <span
              class="flex h-20 w-20 items-center justify-center rounded-full bg-acid-green text-black shadow-hard transition-transform group-hover:scale-110 sm:h-24 sm:w-24"
            >
              <svg
                class="ml-1 h-9 w-9 sm:h-10 sm:w-10"
                viewBox="0 0 24 24"
                fill="currentColor"
              >
                <path d="M6 4l14 8-14 8z" />
              </svg>
            </span>
          </span>
          <span class="absolute inset-x-0 bottom-0 space-y-1 p-5 text-left sm:p-8">
            <span class="block font-header text-5xl uppercase leading-none text-white md:text-6xl">
              {{ t('tmLanding.steps.watch') }}
            </span>
            <span class="block text-xs font-bold uppercase tracking-[0.3em] text-acid-green">
              {{ t('tmLanding.steps.watchMeta') }}
            </span>
          </span>
        </button>

        <ol class="grid grid-cols-1 gap-5 md:grid-cols-3 md:gap-6">
          <li
            v-for="(step, index) in steps"
            :key="step"
            class="flex gap-4"
          >
            <span
              class="font-header text-4xl leading-none text-acid-green"
              aria-hidden="true"
            >0{{ index + 1 }}</span>
            <div class="space-y-1">
              <h3 class="text-base font-bold uppercase tracking-tight text-white">
                {{ t(`tmLanding.steps.items.${step}.title`) }}
              </h3>
              <p class="text-sm leading-relaxed text-white/70">
                {{ t(`tmLanding.steps.items.${step}.body`) }}
              </p>
            </div>
          </li>
        </ol>
      </section>

      <!-- Qué recibe tu equipo: un aviso real de WhatsApp y el day sheet -->
      <section
        class="reveal-up space-y-10"
        aria-labelledby="tm-team-title"
        data-testid="tm-team"
      >
        <div class="space-y-3">
          <p class="text-[11px] font-bold uppercase tracking-[0.4em] text-acid-green">
            {{ t('tmExtra.team.eyebrow') }}
          </p>
          <h2
            id="tm-team-title"
            class="font-header text-5xl uppercase leading-none md:text-6xl"
          >
            {{ t('tmExtra.team.heading') }}
          </h2>
          <p class="max-w-2xl text-sm leading-relaxed text-white/70 md:text-base">
            {{ t('tmExtra.team.intro') }}
          </p>
        </div>

        <div class="grid grid-cols-1 gap-12 md:grid-cols-2 md:gap-8">
          <div class="space-y-5">
            <h3 class="text-base font-bold uppercase tracking-tight text-white">
              {{ t('tmExtra.team.whatsapp.heading') }}
            </h3>
            <WhatsappReminderCard />
            <p class="max-w-md text-sm leading-relaxed text-white/70">
              {{ t('tmExtra.team.whatsapp.caption') }}
            </p>
          </div>

          <div class="space-y-5">
            <h3 class="text-base font-bold uppercase tracking-tight text-white">
              {{ t('tmExtra.team.daySheet.heading') }}
            </h3>
            <div class="max-w-xs">
              <DaySheetMockup />
            </div>
            <p class="max-w-md text-sm leading-relaxed text-white/70">
              {{ t('tmExtra.team.daySheet.caption') }}
            </p>
            <div class="flex flex-col gap-1 sm:flex-row sm:flex-wrap sm:gap-x-6">
              <RouterLink
                to="/blog/que-es-un-day-sheet"
                class="inline-flex min-h-[44px] items-center gap-2 text-xs font-bold uppercase tracking-widest text-acid-green underline-offset-4 hover:underline lg:min-h-0"
                data-testid="tm-team-day-sheet-article"
              >
                {{ t('tmExtra.team.daySheet.whatIs') }}
                <span aria-hidden="true">&rarr;</span>
              </RouterLink>
              <RouterLink
                :to="DAY_SHEET_HOW_TO"
                class="inline-flex min-h-[44px] items-center gap-2 text-xs font-bold uppercase tracking-widest text-acid-green underline-offset-4 hover:underline lg:min-h-0"
                data-testid="tm-team-day-sheet-how"
              >
                {{ t('tmExtra.team.daySheet.howItWorks') }}
                <span aria-hidden="true">&rarr;</span>
              </RouterLink>
            </div>
          </div>
        </div>

        <p class="text-sm leading-relaxed text-white/70 md:text-base">
          <RouterLink
            :to="CREW_PORTAL_HOW_TO"
            class="inline-flex min-h-[44px] items-center text-white underline decoration-acid-green underline-offset-4 hover:text-acid-green lg:min-h-0"
            data-testid="tm-team-portal"
          >
            {{ t('tmExtra.team.portal') }}
          </RouterLink>
        </p>
      </section>

      <!-- Franja de confianza -->
      <section
        class="reveal-up border-y border-white/10 py-8"
        :aria-label="t('tmLanding.trust.label')"
      >
        <ul class="grid grid-cols-1 gap-6 sm:grid-cols-3">
          <li
            v-for="item in trust"
            :key="item.id"
            class="flex items-center gap-3"
          >
            <svg
              class="h-6 w-6 shrink-0 text-acid-green"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              aria-hidden="true"
            >
              <path
                v-for="(d, index) in item.paths"
                :key="index"
                :d="d"
              />
            </svg>
            <span class="text-sm font-bold uppercase tracking-tight text-white">
              {{ t(`tmLanding.trust.items.${item.id}`) }}
            </span>
          </li>
        </ul>
      </section>

      <!-- Precios por gira -->
      <section
        class="reveal-up space-y-8"
        aria-labelledby="tm-pricing-title"
        data-testid="tm-pricing"
      >
        <h2
          id="tm-pricing-title"
          class="font-header text-5xl uppercase leading-none md:text-6xl"
        >
          {{ t('tmExtra.pricing.heading') }}
        </h2>
        <ul class="grid grid-cols-1 gap-4 md:grid-cols-3">
          <li
            v-for="plan in pricingPlans"
            :key="plan.id"
            class="glass space-y-3 border p-6"
            :class="plan.id === 'premium' ? 'border-acid-green' : 'border-white/10'"
            :data-testid="`tm-pricing-${plan.id}`"
          >
            <h3
              class="font-header text-3xl uppercase leading-none"
              :class="plan.id === 'premium' ? 'acid-green' : 'text-white'"
            >
              {{ plan.name }}
            </h3>
            <p class="flex items-baseline gap-1">
              <span class="font-header text-4xl uppercase leading-none">{{ plan.price }}</span>
              <span
                v-if="plan.suffix"
                class="font-mono text-xs text-white/60"
              >{{ plan.suffix }}</span>
            </p>
            <p class="text-sm leading-relaxed text-white/70">
              {{ plan.body }}
            </p>
          </li>
        </ul>
        <p class="max-w-3xl text-sm leading-relaxed text-white/70 md:text-base">
          {{ t('tmExtra.pricing.included') }}
        </p>
        <RouterLink
          to="/#precios"
          class="inline-flex min-h-[44px] items-center gap-2 text-xs font-bold uppercase tracking-widest text-acid-green underline-offset-4 hover:underline lg:min-h-0"
          data-testid="tm-pricing-more"
        >
          {{ t('tmExtra.pricing.more') }}
          <span aria-hidden="true">&rarr;</span>
        </RouterLink>
      </section>

      <!-- Preguntas frecuentes -->
      <LandingFaq
        id="preguntas"
        class="reveal-up"
        :heading="t('tmExtra.faq.heading')"
        :items="faqItems"
        :more-link="{ to: '/soporte#faq', label: t('tmExtra.faq.more') }"
      />

      <!-- CTA final -->
      <section
        id="prueba"
        class="reveal-up scroll-mt-32 text-center"
        aria-labelledby="tm-cta-title"
      >
        <h2
          id="tm-cta-title"
          class="font-header text-6xl uppercase leading-[0.85] md:text-8xl"
        >
          {{ t('tmLanding.cta.headingBefore')
          }}<span class="acid-green">{{ t('tmLanding.cta.headingHighlight') }}</span>
        </h2>
        <p class="mx-auto mt-6 max-w-xl text-sm leading-relaxed text-white/70 md:text-base">
          {{ t('tmLanding.cta.text') }}
        </p>

        <div
          v-if="submitted"
          class="py-8"
          role="status"
          data-testid="tm-cta-success"
        >
          <p class="font-header text-4xl uppercase text-acid-green">
            {{ t('tmLanding.cta.successTitle') }}
          </p>
          <p class="mt-2 text-sm text-white/70">
            {{ t('tmLanding.cta.successSub') }}
          </p>
        </div>

        <form
          v-else
          class="mx-auto mt-10 max-w-lg"
          novalidate
          @submit.prevent="handleSubmit"
        >
          <div class="flex flex-col gap-4 sm:flex-row">
            <input
              :value="email"
              type="email"
              :placeholder="t('tmLanding.cta.emailPlaceholder')"
              :disabled="isLoading"
              autocomplete="email"
              inputmode="email"
              :aria-label="t('tmLanding.cta.emailAriaLabel')"
              :aria-invalid="Boolean(emailError)"
              :aria-describedby="emailError ? 'tm-cta-error' : undefined"
              class="min-h-[44px] flex-1 border bg-white/5 px-6 py-4 text-sm font-bold uppercase transition-colors focus:border-acid-green focus:outline-none disabled:cursor-not-allowed disabled:opacity-60"
              :class="emailError ? 'border-red-500/80' : 'border-white/10'"
              @input="onEmailInput"
            >
            <button
              type="submit"
              :disabled="isLoading"
              class="inline-flex min-h-[44px] w-full shrink-0 items-center justify-center whitespace-nowrap bg-acid-green px-8 py-4 text-sm font-bold uppercase tracking-tighter text-black transition-all duration-200 sm:w-auto"
              :class="isLoading ? 'shadow-hard-loading cursor-wait' : 'shadow-hard hover:scale-105'"
            >
              {{ isLoading ? t('tmLanding.cta.submitLoading') : t('tmLanding.cta.submit') }}
            </button>
          </div>
          <p
            v-if="emailError"
            id="tm-cta-error"
            class="mt-4 text-xs font-bold uppercase tracking-[0.12em] text-red-400"
            role="alert"
          >
            {{ emailError }}
          </p>
        </form>

        <p class="mt-8 text-[11px] uppercase tracking-[0.2em] text-white/60">
          {{ t('tmLanding.cta.note') }}
        </p>
      </section>
    </div>

    <DemoVideoModal
      ref="demoModal"
      @closed="onDemoClosed"
    />
  </PublicLayout>
</template>
