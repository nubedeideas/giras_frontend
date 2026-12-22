<script lang="ts">
export interface FaqLink {
  to: string
  label: string
}

export interface FaqSectionItem {
  q: string
  a: string
  /** Enlace opcional tras la respuesta (no va en el JSON-LD). */
  link?: FaqLink
}
</script>

<script setup lang="ts">
import { computed } from 'vue'
import { RouterLink } from 'vue-router'

// FAQ de las páginas públicas (spec 2026-12-22-contenidos-web §4.1): <details>/<summary> nativos,
// así funciona sin JS y las respuestas salen en el HTML prerenderizado. Sin v-html: los enlaces
// van como RouterLink tras la respuesta.
const props = defineProps<{
  id: string
  heading: string
  items: FaqSectionItem[]
  moreLink?: FaqLink
}>()

const headingId = computed(() => `${props.id}-title`)
</script>

<template>
  <section
    :id="id"
    class="scroll-mt-32"
    :aria-labelledby="headingId"
  >
    <h2
      :id="headingId"
      class="font-header text-5xl uppercase leading-none md:text-6xl"
    >
      {{ heading }}
    </h2>

    <div class="mt-10 divide-y divide-white/10 border-y border-white/10">
      <details
        v-for="item in items"
        :key="item.q"
        class="group"
        data-testid="faq-item"
      >
        <summary
          class="flex min-h-[44px] cursor-pointer list-none items-center justify-between gap-4 py-5 focus:outline-none focus-visible:ring-2 focus-visible:ring-acid-green [&::-webkit-details-marker]:hidden"
        >
          <h3 class="text-base font-bold leading-snug text-white md:text-lg">
            {{ item.q }}
          </h3>
          <svg
            class="h-5 w-5 shrink-0 text-acid-green transition-transform duration-200 group-open:rotate-45"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <path d="M12 5v14M5 12h14" />
          </svg>
        </summary>
        <div class="space-y-3 pb-6 pr-9">
          <p class="text-sm leading-relaxed text-white/70 md:text-base">
            {{ item.a }}
          </p>
          <RouterLink
            v-if="item.link"
            :to="item.link.to"
            class="inline-flex min-h-[44px] items-center gap-2 text-xs font-bold uppercase tracking-widest text-acid-green underline-offset-4 hover:underline lg:min-h-0"
            data-testid="faq-item-link"
          >
            {{ item.link.label }}
            <span aria-hidden="true">&rarr;</span>
          </RouterLink>
        </div>
      </details>
    </div>

    <RouterLink
      v-if="moreLink"
      :to="moreLink.to"
      class="mt-8 inline-flex min-h-[44px] items-center gap-2 text-xs font-bold uppercase tracking-widest text-acid-green underline-offset-4 hover:underline lg:min-h-0"
      data-testid="faq-more-link"
    >
      {{ moreLink.label }}
      <span aria-hidden="true">&rarr;</span>
    </RouterLink>
  </section>
</template>
