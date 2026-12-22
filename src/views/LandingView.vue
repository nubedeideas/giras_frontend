<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import '@/assets/landing.css'
import { usePageMeta, useJsonLd } from '@/composables/usePageMeta'
import { homeSchema } from '@/utils/structuredData'
import { LANDING_PLANS } from '@/utils/landingPlans'
import LandingHeader from '@/components/landing/header.vue'
import LandingHero from '@/components/landing/hero.vue'
import LandingNarrative from '@/components/landing/narrative.vue'
import LandingShowcase from '@/components/landing/showcase.vue'
import LandingSocialProof from '@/components/landing/social-proof.vue'
import LandingPricing from '@/components/landing/pricing-section.vue'
import LandingBentoFeatures from '@/components/landing/bento-features.vue'
import LandingFaq, { type FaqSectionItem } from '@/components/landing/faq-section.vue'
import LandingCTASection from '@/components/landing/cta-section.vue'
import LandingFooter from '@/components/landing/footer.vue'
import DemoVideoModal from '@/components/landing/demo-video-modal.vue'
import { trackDemoOpen } from '@/utils/analytics'

const { t, tm } = useI18n()

// FAQ (spec 2026-12-22-contenidos-web §4.2). Enlace por item (índice → ruta); los items 3-5
// apuntan a /soporte hasta que existan las páginas de funcionalidades (F3/F4).
// TODO(F3/F4): cambiar los enlaces 2-4 (items 3-5) a /funcionalidades/importar-itinerario-con-ia,
// /funcionalidades/avisos-whatsapp-equipo y /funcionalidades/day-sheet (spec §4.2).
const FAQ_LINKS: Record<number, { to: string; label: string }> = {
  1: { to: '/tour-managers', label: 'tourManagers' },
  2: { to: '/soporte#agenda', label: 'schedule' },
  3: { to: '/soporte#notificaciones', label: 'notifications' },
  4: { to: '/soporte#day-sheet', label: 'daySheet' },
  5: { to: '/#precios', label: 'pricing' },
}

// tm() (no t()): `items` es un array.
const faqItems = computed<FaqSectionItem[]>(() =>
  (tm('landingFaq.items') as unknown as { q: string; a: string }[]).map((item, index) => {
    const link = FAQ_LINKS[index]
    return {
      q: item.q,
      a: item.a,
      ...(link ? { link: { to: link.to, label: t(`landingFaq.links.${link.label}`) } } : {}),
    }
  })
)

usePageMeta({
  title: t('landing.meta.title'),
  description: t('landing.meta.description'),
  path: '/',
  ogImageAlt: t('landing.meta.ogImageAlt'),
})

// Un solo bloque @graph: organización, sitio, aplicación (con precios por gira), la página y la
// FAQ. Getter: el bloque sigue al idioma activo.
useJsonLd(() =>
  homeSchema({
    name: t('landing.meta.title'),
    description: t('landing.meta.description'),
    offers: LANDING_PLANS.flatMap((p) =>
      p.price === null ? [] : [{ name: p.name, price: String(p.price), priceCurrency: 'EUR' }]
    ),
    faq: faqItems.value.map(({ q, a }) => ({ q, a })),
  })
)

// Modal «Cómo funciona» (vídeo demo de 45 s), el mismo de /tour-managers. Se abre dentro del clic
// del hero para que el play() con sonido cuente como gesto del usuario (Safari).
const demoModal = ref<InstanceType<typeof DemoVideoModal> | null>(null)

function openDemo(event: MouseEvent) {
  trackDemoOpen('home_hero')
  demoModal.value?.open(event.currentTarget as HTMLElement | null)
}

let observer: IntersectionObserver

onMounted(() => {
  // Dashboard global CSS sets overflow:hidden + height:100% on html/body and height:100vh on
  // #app. Override those here so the landing can scroll normally. Resetting body's height is
  // required too: with height:100% left in place, body becomes its own fixed-size scroll
  // container (since it also gets overflow:auto), so window.scrollTo/scrollBehavior — which
  // scroll the window/documentElement — silently do nothing.
  document.documentElement.style.overflow = 'auto'
  document.body.style.overflow = 'auto'
  document.body.style.height = 'auto'
  const app = document.getElementById('app')
  if (app) app.style.height = 'auto'

  observer = new IntersectionObserver(
    (entries) =>
      entries.forEach((e) => {
        if (e.isIntersecting) e.target.classList.add('active')
      }),
    { threshold: 0.1 }
  )
  document.querySelectorAll('.reveal-up').forEach((el) => observer.observe(el))
})

onUnmounted(() => {
  // Restore dashboard scroll containment before navigating back.
  document.documentElement.style.removeProperty('overflow')
  document.body.style.removeProperty('overflow')
  document.body.style.removeProperty('height')
  const app = document.getElementById('app')
  if (app) app.style.removeProperty('height')
  observer?.disconnect()
})
</script>

<template>
  <div class="landing-body pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]">
    <div class="min-h-screen grid-bg">
      <LandingHeader />
      <main>
        <LandingHero @open-demo="openDemo" />
        <LandingNarrative />
        <LandingShowcase />
        <LandingSocialProof />
        <LandingPricing />
        <LandingBentoFeatures />
        <LandingFaq
          id="preguntas"
          class="reveal-up mx-auto max-w-7xl px-6 py-16"
          :heading="t('landingFaq.heading')"
          :items="faqItems"
          :more-link="{ to: '/soporte#faq', label: t('landingFaq.more') }"
        />
        <LandingCTASection />
      </main>
      <LandingFooter />
    </div>
    <DemoVideoModal ref="demoModal" />
  </div>
</template>
