<script setup lang="ts">
import { computed, ref, useId, watch } from 'vue'

/**
 * Bloque plegable con cabecera accesible (`aria-expanded`/`aria-controls`) y contador opcional.
 * El contenido no se monta hasta la primera apertura (carga perezosa); después se conserva al
 * plegar para no perder su estado. Controlado con `v-model:open` o libre con `defaultOpen`.
 */
const props = withDefaults(
  defineProps<{
    title: string
    count?: number | null
    defaultOpen?: boolean
    open?: boolean
  }>(),
  { count: null, defaultOpen: false, open: undefined }
)
const emit = defineEmits<{ 'update:open': [value: boolean] }>()

const inner = ref(props.open ?? props.defaultOpen)
watch(
  () => props.open,
  (value) => {
    if (value !== undefined) inner.value = value
  }
)
const isOpen = computed(() => props.open ?? inner.value)

const everOpened = ref(isOpen.value)
watch(isOpen, (value) => {
  if (value) everOpened.value = true
})

function toggle() {
  const value = !isOpen.value
  inner.value = value
  emit('update:open', value)
}

const panelId = `collapsible-${useId()}`
</script>

<template>
  <section
    class="bg-bg-3 border border-line rounded-lg"
    data-testid="collapsible"
  >
    <h3 class="m-0">
      <button
        type="button"
        data-testid="collapsible-toggle"
        class="w-full flex items-center gap-2 px-4 py-3 min-h-[44px] text-left bg-transparent border-none rounded-lg cursor-pointer hover:bg-glass-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
        :aria-expanded="isOpen"
        :aria-controls="everOpened ? panelId : undefined"
        @click="toggle"
      >
        <span class="text-[13px] font-bold text-ink-2 tracking-[1px] uppercase truncate">
          {{ title }}
        </span>
        <span
          v-if="count !== null && count > 0"
          data-testid="collapsible-count"
          class="inline-flex items-center justify-center min-w-[22px] h-[22px] px-1.5 rounded-full bg-pending-bg text-pending-fg text-[12px] font-bold font-time tnum"
        >{{ count }}</span>
        <svg
          class="ml-auto flex-shrink-0 text-ink-2 transition-transform duration-200 motion-reduce:transition-none"
          :class="isOpen ? 'rotate-180' : 'rotate-0'"
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
    </h3>
    <div
      v-if="everOpened"
      v-show="isOpen"
      :id="panelId"
      data-testid="collapsible-panel"
      class="px-4 pb-4"
    >
      <slot />
    </div>
  </section>
</template>
