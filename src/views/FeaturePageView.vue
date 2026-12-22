<script setup lang="ts">
import { computed, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import PublicLayout from '@/layouts/PublicLayout.vue'
import BreadcrumbNav from '@/components/landing/breadcrumb-nav.vue'
import DemoVideoModal from '@/components/landing/demo-video-modal.vue'
import FeatureCard from '@/components/landing/feature-card.vue'
import LandingFaq, { type FaqSectionItem } from '@/components/landing/faq-section.vue'
import LeadForm from '@/components/landing/lead-form.vue'
import WhatsappReminderCard from '@/components/landing/whatsapp-reminder-card.vue'
import WhatsappDaySheetCard from '@/components/landing/whatsapp-day-sheet-card.vue'
import DaySheetMockup from '@/components/landing/day-sheet-mockup.vue'
import { useJsonLd, usePageMeta } from '@/composables/usePageMeta'
import { DEMO_VIDEO, FEATURES, FEATURES_HUB_PATH, type FeatureId } from '@/features/catalog'
import { featurePageSchema } from '@/features/structuredData'
import { trackDemoOpen } from '@/utils/analytics'

// Plantilla de las páginas de funcionalidad (spec 2026-12-22-contenidos-web §4.4.1): hero con
// breadcrumb y visual, secciones H2 del catálogo, FAQ, «Sigue explorando» y CTA final con el
// formulario de lead. Estática: no llama a la API al cargar (solo el formulario al enviar).
const props = defineProps<{ feature: FeatureId }>()

const { t, tm } = useI18n()

// La ruta fija la prop. Entre páginas de funcionalidad la vista se recrea por el `key` de App.vue
// (nombre de ruta), así que `entry` y las metas se calculan una vez por página.
const entry = FEATURES[props.feature]
const k = (key: string) => `${entry.i18nKey}.${key}`

const faqItems = computed(() => tm(k('faq')) as unknown as FaqSectionItem[])

const crumbs = computed(() => [
  { name: t('featurePages.common.breadcrumbHome'), path: '/' },
  { name: t('featurePages.common.breadcrumbFeatures'), path: FEATURES_HUB_PATH },
  { name: t(k('name')), path: entry.path },
])

usePageMeta({
  title: t(k('meta.title')),
  description: t(k('meta.description')),
  path: entry.path,
  ogImage: entry.ogImage,
  ogImageAlt: t(k('meta.ogImageAlt')),
})

// Getter: el bloque sigue al idioma activo. Solo la importación lleva la demo como VideoObject.
useJsonLd(() =>
  featurePageSchema({
    path: entry.path,
    name: t(k('meta.title')),
    description: t(k('meta.description')),
    crumbs: crumbs.value,
    faq: faqItems.value.map(({ q, a }) => ({ q, a })),
    video:
      entry.visual === 'demoVideo'
        ? {
            name: t('tmLanding.meta.demoVideoName'),
            description: t('tmLanding.meta.demoVideoDescription'),
            ...DEMO_VIDEO,
          }
        : undefined,
  })
)

// ── Demo de 45 s (importación) ──
// Se llama al modal en el mismo clic para que su play() con sonido cuente como gesto del
// usuario; el disparador se pasa para devolverle el foco.
const demoModal = ref<InstanceType<typeof DemoVideoModal> | null>(null)
const demoOpen = ref(false)

function openDemo(event: MouseEvent) {
  trackDemoOpen('feature_import')
  demoOpen.value = true
  demoModal.value?.open(event.currentTarget as HTMLElement | null)
}
</script>

<template>
  <PublicLayout>
    <div
      class="mx-auto max-w-6xl space-y-20 lg:space-y-28"
      :inert="demoOpen || undefined"
      :data-testid="`feature-page-${feature}`"
    >
      <!-- Hero -->
      <section
        class="-mt-14 space-y-8 lg:mt-0"
        aria-labelledby="feature-title"
      >
        <BreadcrumbNav
          :label="t('featurePages.common.breadcrumbLabel')"
          :items="[
            { label: crumbs[0].name, to: crumbs[0].path },
            { label: crumbs[1].name, to: crumbs[1].path },
            { label: crumbs[2].name },
          ]"
        />
        <div class="grid grid-cols-1 items-center gap-10 lg:grid-cols-12 lg:gap-12">
          <div class="space-y-6 lg:col-span-7">
            <p class="text-[11px] font-bold uppercase tracking-[0.4em] text-acid-green">
              {{ t('featurePages.common.eyebrow') }}
            </p>
            <h1
              id="feature-title"
              class="font-header text-5xl uppercase leading-[0.9] tracking-tight sm:text-6xl lg:text-7xl"
            >
              {{ t(k('title')) }}
            </h1>
            <p class="max-w-xl text-sm leading-relaxed text-white/70 md:text-base">
              {{ t(k('subtitle')) }}
            </p>
            <div class="flex flex-col gap-4 pt-2 sm:flex-row">
              <a
                href="#prueba"
                class="flex min-h-[44px] items-center justify-center bg-acid-green px-8 py-4 text-center text-lg font-bold uppercase tracking-tighter text-black shadow-hard transition-all hover:translate-x-1 hover:translate-y-1 hover:!shadow-none"
                data-testid="feature-cta-primary"
              >
                {{ t('featurePages.common.ctaPrimary') }}
              </a>
              <button
                v-if="entry.secondaryCta.kind === 'demo'"
                type="button"
                class="glass flex min-h-[44px] items-center justify-center gap-3 border border-white/20 px-8 py-4 text-lg font-bold uppercase tracking-tighter transition-all hover:border-acid-green"
                data-testid="feature-cta-secondary"
                @click="openDemo"
              >
                <svg
                  class="h-4 w-4 text-acid-green"
                  viewBox="0 0 24 24"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <path d="M6 4l14 8-14 8z" />
                </svg>
                {{ t(k('ctaSecondary')) }}
              </button>
              <RouterLink
                v-else-if="entry.secondaryCta.kind === 'link'"
                :to="entry.secondaryCta.to"
                class="glass flex min-h-[44px] items-center justify-center border border-white/20 px-8 py-4 text-center text-lg font-bold uppercase tracking-tighter transition-all hover:border-acid-green"
                data-testid="feature-cta-secondary"
              >
                {{ t(k('ctaSecondary')) }}
              </RouterLink>
              <a
                v-else
                :href="entry.secondaryCta.href"
                class="glass flex min-h-[44px] items-center justify-center border border-white/20 px-8 py-4 text-center text-lg font-bold uppercase tracking-tighter transition-all hover:border-acid-green"
                data-testid="feature-cta-secondary"
              >
                {{ t(k('ctaSecondary')) }}
              </a>
            </div>
          </div>

          <div class="lg:col-span-5">
            <button
              v-if="entry.visual === 'demoVideo'"
              type="button"
              class="group relative mx-auto block aspect-[4/5] w-full max-w-md overflow-hidden border border-white/15 transition-shadow hover:ring-2 hover:ring-acid-green focus:outline-none focus-visible:ring-4 focus-visible:ring-acid-green"
              :aria-label="t('tmLanding.steps.watchAria')"
              data-testid="feature-open-demo"
              @click="openDemo"
            >
              <img
                src="/video/como-funciona.jpg"
                :alt="t('tmLanding.steps.imageAlt')"
                width="900"
                height="1125"
                decoding="async"
                class="absolute inset-0 h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
              >
              <span
                class="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent"
                aria-hidden="true"
              />
              <span
                class="absolute inset-0 flex items-center justify-center"
                aria-hidden="true"
              >
                <span
                  class="flex h-20 w-20 items-center justify-center rounded-full bg-acid-green text-black shadow-hard transition-transform group-hover:scale-110"
                >
                  <svg
                    class="ml-1 h-9 w-9"
                    viewBox="0 0 24 24"
                    fill="currentColor"
                  >
                    <path d="M6 4l14 8-14 8z" />
                  </svg>
                </span>
              </span>
              <span
                class="absolute inset-x-0 bottom-0 p-5 text-left text-xs font-bold uppercase tracking-[0.3em] text-acid-green"
                aria-hidden="true"
              >
                {{ t('tmLanding.steps.watchMeta') }}
              </span>
            </button>
            <!-- Day sheet: el WhatsApp real de la víspera junto a la página del día que abre -->
            <div
              v-else-if="entry.visual === 'daySheet'"
              class="mx-auto grid max-w-md grid-cols-1 items-center gap-6 sm:max-w-2xl sm:grid-cols-2 lg:max-w-none lg:grid-cols-1 xl:grid-cols-2"
              role="group"
              :aria-label="t(k('exampleLabel'))"
              data-testid="feature-visual-day-sheet"
            >
              <WhatsappDaySheetCard />
              <div class="mx-auto w-full max-w-[280px]">
                <DaySheetMockup />
              </div>
            </div>
            <!-- Portal: la vista del día en el teléfono (no hay mockup propio del portal) -->
            <div
              v-else-if="entry.visual === 'daySheetPhone'"
              class="mx-auto w-full max-w-[300px]"
              role="group"
              :aria-label="t(k('exampleLabel'))"
              data-testid="feature-visual-portal"
            >
              <DaySheetMockup />
            </div>
            <div
              v-else
              id="ejemplo"
              class="mx-auto max-w-md scroll-mt-32"
              role="group"
              :aria-label="t(k('exampleLabel'))"
            >
              <WhatsappReminderCard />
            </div>
          </div>
        </div>
      </section>

      <!-- Secciones del catálogo -->
      <section
        v-for="section in entry.sections"
        :key="section.id"
        class="space-y-8"
        :aria-labelledby="`feature-${section.id}-title`"
        :data-testid="`feature-section-${section.id}`"
      >
        <h2
          :id="`feature-${section.id}-title`"
          class="font-header text-5xl uppercase leading-none md:text-6xl"
        >
          {{ t(k(`sections.${section.id}.heading`)) }}
        </h2>

        <ol
          v-if="section.kind === 'steps'"
          class="grid grid-cols-1 gap-5 md:grid-cols-3 md:gap-6"
        >
          <li
            v-for="(item, index) in section.items"
            :key="item"
            class="flex gap-4"
          >
            <span
              class="font-header text-4xl leading-none text-acid-green"
              aria-hidden="true"
            >0{{ index + 1 }}</span>
            <div class="space-y-1">
              <h3 class="text-base font-bold uppercase tracking-tight text-white">
                {{ t(k(`sections.${section.id}.items.${item}.title`)) }}
              </h3>
              <p class="text-sm leading-relaxed text-white/70">
                {{ t(k(`sections.${section.id}.items.${item}.body`)) }}
              </p>
            </div>
          </li>
        </ol>

        <ul
          v-else-if="section.kind === 'points'"
          class="grid grid-cols-1 gap-4 md:grid-cols-2"
        >
          <li
            v-for="item in section.items"
            :key="item"
            class="glass space-y-2 border-white/10 p-6"
          >
            <h3 class="text-base font-bold leading-snug text-white">
              {{ t(k(`sections.${section.id}.items.${item}.title`)) }}
            </h3>
            <p class="text-sm leading-relaxed text-white/70">
              {{ t(k(`sections.${section.id}.items.${item}.body`)) }}
            </p>
          </li>
        </ul>

        <div
          v-else
          class="max-w-3xl space-y-4"
        >
          <p class="text-sm leading-relaxed text-white/70 md:text-base">
            {{ t(k(`sections.${section.id}.body`)) }}
          </p>
          <RouterLink
            v-if="section.link"
            :to="FEATURES[section.link].path"
            class="inline-flex min-h-[44px] items-center gap-2 text-xs font-bold uppercase tracking-widest text-acid-green underline-offset-4 hover:underline lg:min-h-0"
            :data-testid="`feature-section-link-${section.id}`"
          >
            {{ t(k(`sections.${section.id}.link`)) }}
            <span aria-hidden="true">&rarr;</span>
          </RouterLink>
        </div>
      </section>

      <!-- Preguntas frecuentes -->
      <LandingFaq
        id="preguntas"
        :heading="t(k('faqHeading'))"
        :items="faqItems"
        :more-link="{ to: '/soporte#faq', label: t('featurePages.common.faqMore') }"
      />

      <!-- Sigue explorando -->
      <section
        class="space-y-8"
        aria-labelledby="feature-explore-title"
        data-testid="feature-explore"
      >
        <h2
          id="feature-explore-title"
          class="font-header text-5xl uppercase leading-none md:text-6xl"
        >
          {{ t('featurePages.common.explore.heading') }}
        </h2>
        <ul class="grid grid-cols-1 gap-4 md:grid-cols-3">
          <li
            v-for="id in entry.related"
            :key="id"
          >
            <FeatureCard :feature="id" />
          </li>
        </ul>
        <RouterLink
          to="/tour-managers"
          class="inline-flex min-h-[44px] items-center gap-2 text-xs font-bold uppercase tracking-widest text-acid-green underline-offset-4 hover:underline lg:min-h-0"
          data-testid="feature-explore-tm"
        >
          {{ t('featurePages.common.explore.tourManagers') }}
          <span aria-hidden="true">&rarr;</span>
        </RouterLink>
      </section>

      <!-- CTA final -->
      <section
        id="prueba"
        class="scroll-mt-32 text-center"
        aria-labelledby="feature-cta-title"
      >
        <h2
          id="feature-cta-title"
          class="font-header text-5xl uppercase leading-[0.9] md:text-7xl"
        >
          {{ t('featurePages.common.cta.heading') }}
        </h2>
        <p class="mx-auto mt-6 max-w-xl text-sm leading-relaxed text-white/70 md:text-base">
          {{ t('featurePages.common.cta.text') }}
        </p>
        <LeadForm
          :cta-source="entry.ctaSource"
          :id-prefix="`feature-${feature}-cta`"
        />
      </section>
    </div>

    <DemoVideoModal
      v-if="entry.visual === 'demoVideo'"
      ref="demoModal"
      @closed="demoOpen = false"
    />
  </PublicLayout>
</template>
