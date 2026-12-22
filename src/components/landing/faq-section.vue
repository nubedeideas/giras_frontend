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
import { computed, onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'

// FAQ de las páginas públicas (spec 2026-12-22-contenidos-web §4.1). Patrón acordeón de la APG:
// cada pregunta es un <h3> con un <button> dentro (navegable por encabezados; un <h3> dentro de
// <summary> queda absorbido por el rol de botón). Mejora progresiva: el HTML prerenderizado y la
// página sin JS muestran todas las respuestas; al montar se pliegan y el botón las abre. Sin
// v-html: los enlaces van como RouterLink tras la respuesta.
const props = defineProps<{
  id: string
  heading: string
  items: FaqSectionItem[]
  moreLink?: FaqLink
}>()

const headingId = computed(() => `${props.id}-title`)

/** false en el prerender y hasta hidratar: todo abierto, igual en servidor y cliente. */
const enhanced = ref(false)
const openItems = ref<number[]>([])

const isOpen = (index: number) => !enhanced.value || openItems.value.includes(index)

function toggle(index: number) {
  if (!enhanced.value) return
  openItems.value = openItems.value.includes(index)
    ? openItems.value.filter((i) => i !== index)
    : [...openItems.value, index]
}

onMounted(() => {
  enhanced.value = true
})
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
      <div
        v-for="(item, index) in items"
        :key="item.q"
        data-testid="faq-item"
      >
        <h3 class="text-base font-bold leading-snug text-white md:text-lg">
          <button
            :id="`${id}-q-${index}`"
            type="button"
            class="flex min-h-[44px] w-full items-center justify-between gap-4 py-5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-acid-green"
            :aria-expanded="enhanced ? isOpen(index) : undefined"
            :aria-controls="`${id}-a-${index}`"
            @click="toggle(index)"
          >
            <span>{{ item.q }}</span>
            <svg
              class="h-5 w-5 shrink-0 text-acid-green transition-transform duration-200"
              :class="isOpen(index) ? 'rotate-45' : 'rotate-0'"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              aria-hidden="true"
            >
              <path d="M12 5v14M5 12h14" />
            </svg>
          </button>
        </h3>
        <div
          v-show="isOpen(index)"
          :id="`${id}-a-${index}`"
          class="space-y-3 pb-6 pr-9"
          data-testid="faq-answer"
        >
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
      </div>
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
