<script setup lang="ts">
/** Buscador de las pestañas del admin. El debounce lo hace la pestaña. */
const model = defineModel<string>({ required: true })
defineProps<{ placeholder?: string; label: string }>()
</script>

<template>
  <div
    class="flex-1 min-w-[200px] flex items-center gap-2 bg-bg-3 border border-line rounded-sm px-3 min-h-[44px] lg:min-h-[36px] focus-within:border-olive focus-within:ring-2 focus-within:ring-olive"
  >
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      stroke-width="2"
      stroke-linecap="round"
      stroke-linejoin="round"
      class="text-ink-2 flex-shrink-0"
      aria-hidden="true"
    >
      <circle
        cx="11"
        cy="11"
        r="8"
      />
      <line
        x1="21"
        y1="21"
        x2="16.65"
        y2="16.65"
      />
    </svg>
    <input
      v-model="model"
      type="search"
      :placeholder="placeholder"
      :aria-label="label"
      class="flex-1 min-w-0 bg-transparent border-none outline-none text-ink text-[14px] placeholder:text-ink-3"
    >
  </div>
</template>
