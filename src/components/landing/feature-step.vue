<template>
  <!-- El enlace «Cómo funciona» va fuera del botón (un enlace no puede ir dentro de un botón) y
       siempre está en el HTML prerenderizado, también en los pasos no activos. -->
  <div>
    <button
      v-bind="$attrs"
      :class="[
        'w-full text-left group border-l-2 pl-6 py-6 transition-all duration-500 outline-none focus-visible:ring-2 focus-visible:ring-acid-green focus-visible:ring-offset-2 focus-visible:ring-offset-black',
        active
          ? 'border-acid-green bg-acid-green/5 translate-x-4'
          : 'border-white/10 opacity-45 hover:opacity-70 hover:translate-x-2',
      ]"
      :aria-pressed="active"
      @click="emit('click')"
    >
      <div
        :class="[
          'text-[10px] mb-2 tracking-[0.3em] font-bold',
          active ? 'text-acid-green' : 'text-white',
        ]"
      >
        {{ number }}
      </div>
      <h3 :class="['font-header text-4xl uppercase mb-2 transition-all', active ? 'italic' : '']">
        {{ title }}
      </h3>
      <p class="text-xs leading-relaxed max-w-sm font-mono">
        {{ desc }}
      </p>
    </button>
    <RouterLink
      v-if="howTo"
      :to="howTo"
      :aria-label="howAria"
      class="ml-6 mt-1 inline-flex items-center gap-2 text-xs font-bold uppercase tracking-widest text-acid-green underline-offset-4 hover:underline"
      data-testid="showcase-how-link"
    >
      {{ howLabel }}
      <span aria-hidden="true">&rarr;</span>
    </RouterLink>
  </div>
</template>

<script setup lang="ts">
import { RouterLink } from 'vue-router'

// `aria-label` y `aria-current` (los pasa showcase.vue) son del botón, no del div envoltorio.
defineOptions({ inheritAttrs: false })

defineProps<{
  number: string
  title: string
  desc: string
  active: boolean
  /** Página de la funcionalidad del paso (enlace «Cómo funciona»). */
  howTo?: string
  howLabel?: string
  howAria?: string
}>()
const emit = defineEmits<{ click: [] }>()
</script>
