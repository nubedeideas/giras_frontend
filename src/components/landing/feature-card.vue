<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { FEATURES, type FeatureId } from '@/features/catalog'

// Tarjeta de una funcionalidad: hub /funcionalidades y «Sigue explorando» de cada página (spec
// 2026-12-22-contenidos-web §4.4.1-§4.4.2). Toda la tarjeta enlaza a la página. `headingLevel`:
// h2 en el hub, h3 dentro de «Sigue explorando».
const props = withDefaults(defineProps<{ feature: FeatureId; headingLevel?: 'h2' | 'h3' }>(), {
  headingLevel: 'h3',
})

const { t } = useI18n()

const entry = computed(() => FEATURES[props.feature])
</script>

<template>
  <RouterLink
    :to="entry.path"
    class="glass group flex h-full flex-col gap-4 border border-white/10 p-6 transition-colors hover:border-acid-green focus:outline-none focus-visible:ring-2 focus-visible:ring-acid-green"
    :data-testid="`feature-card-${feature}`"
  >
    <svg
      class="h-7 w-7 shrink-0 text-acid-green"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      aria-hidden="true"
    >
      <path
        v-for="(d, index) in entry.icon"
        :key="index"
        :d="d"
      />
    </svg>
    <component
      :is="headingLevel"
      class="font-header text-3xl uppercase leading-none text-white md:text-4xl"
    >
      {{ t(`featurePages.cards.${feature}.title`) }}
    </component>
    <p class="text-sm leading-relaxed text-white/70 md:text-base">
      {{ t(`featurePages.cards.${feature}.body`) }}
    </p>
    <span
      class="mt-auto inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-acid-green group-hover:underline"
    >
      {{ t('featurePages.common.seeHow') }}
      <span aria-hidden="true">&rarr;</span>
    </span>
  </RouterLink>
</template>
