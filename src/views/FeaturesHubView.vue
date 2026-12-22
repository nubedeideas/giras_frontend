<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import PublicLayout from '@/layouts/PublicLayout.vue'
import BreadcrumbNav from '@/components/landing/breadcrumb-nav.vue'
import FeatureCard from '@/components/landing/feature-card.vue'
import { useJsonLd, usePageMeta } from '@/composables/usePageMeta'
import { FEATURES, FEATURES_HUB_PATH, FEATURE_ORDER } from '@/features/catalog'
import { featuresHubSchema } from '@/features/structuredData'

// Hub /funcionalidades (spec 2026-12-22-contenidos-web §4.4.2): una tarjeta por funcionalidad
// publicada, en el orden de prioridades, y el paso a /tour-managers. Sin FAQ ni formulario.
// TODO(F5): «¿Dudas con algún término?» + enlace a /glosario.
const { t } = useI18n()

const crumbs = computed(() => [
  { name: t('featurePages.common.breadcrumbHome'), path: '/' },
  { name: t('featurePages.common.breadcrumbFeatures'), path: FEATURES_HUB_PATH },
])

usePageMeta({
  title: t('featurePages.hub.meta.title'),
  description: t('featurePages.hub.meta.description'),
  path: FEATURES_HUB_PATH,
  ogImageAlt: t('featurePages.hub.meta.ogImageAlt'),
})

useJsonLd(() =>
  featuresHubSchema({
    path: FEATURES_HUB_PATH,
    name: t('featurePages.hub.meta.title'),
    description: t('featurePages.hub.meta.description'),
    crumbs: crumbs.value,
    items: FEATURE_ORDER.map((id) => ({
      name: t(`featurePages.cards.${id}.title`),
      path: FEATURES[id].path,
    })),
  })
)
</script>

<template>
  <PublicLayout>
    <div
      class="mx-auto max-w-6xl space-y-20 lg:space-y-28"
      data-testid="features-hub"
    >
      <section
        class="-mt-14 space-y-8 lg:mt-0"
        aria-labelledby="features-title"
      >
        <BreadcrumbNav
          :label="t('featurePages.common.breadcrumbLabel')"
          :items="[{ label: crumbs[0].name, to: crumbs[0].path }, { label: crumbs[1].name }]"
        />
        <div class="max-w-3xl space-y-6">
          <p class="text-[11px] font-bold uppercase tracking-[0.4em] text-acid-green">
            {{ t('featurePages.hub.eyebrow') }}
          </p>
          <h1
            id="features-title"
            class="font-header text-5xl uppercase leading-[0.9] tracking-tight sm:text-6xl lg:text-7xl"
          >
            {{ t('featurePages.hub.title') }}
          </h1>
          <p class="text-sm leading-relaxed text-white/70 md:text-base">
            {{ t('featurePages.hub.subtitle') }}
          </p>
        </div>

        <ul
          class="grid grid-cols-1 gap-4 md:grid-cols-2"
          :aria-label="t('featurePages.hub.listLabel')"
        >
          <li
            v-for="id in FEATURE_ORDER"
            :key="id"
          >
            <FeatureCard
              :feature="id"
              heading-level="h2"
            />
          </li>
        </ul>
      </section>

      <section
        class="glass flex flex-col gap-6 border-white/10 p-6 sm:p-8 md:flex-row md:items-center md:justify-between"
        aria-labelledby="features-tm-title"
        data-testid="features-hub-tm"
      >
        <div class="space-y-2">
          <h2
            id="features-tm-title"
            class="font-header text-4xl uppercase leading-none md:text-5xl"
          >
            {{ t('featurePages.hub.tourManagers.heading') }}
          </h2>
          <RouterLink
            to="/tour-managers"
            class="inline-flex min-h-[44px] items-center gap-2 text-xs font-bold uppercase tracking-widest text-acid-green underline-offset-4 hover:underline lg:min-h-0"
            data-testid="features-hub-tm-link"
          >
            {{ t('featurePages.hub.tourManagers.link') }}
            <span aria-hidden="true">&rarr;</span>
          </RouterLink>
        </div>
        <RouterLink
          to="/tour-managers#prueba"
          class="flex min-h-[44px] items-center justify-center bg-acid-green px-8 py-4 text-center text-lg font-bold uppercase tracking-tighter text-black shadow-hard transition-all hover:translate-x-1 hover:translate-y-1 hover:!shadow-none"
          data-testid="features-hub-cta"
        >
          {{ t('featurePages.common.ctaPrimary') }}
        </RouterLink>
      </section>
    </div>
  </PublicLayout>
</template>
