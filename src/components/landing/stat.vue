<template>
  <div class="reveal-up">
    <!-- Con icono (slot `icon`): el icono es decorativo y el valor queda para lectores de pantalla -->
    <div
      v-if="$slots.icon"
      class="mb-3 flex justify-center"
    >
      <span
        data-testid="stat-icon"
        class="inline-flex h-12 w-12 items-center justify-center"
        aria-hidden="true"
      >
        <slot name="icon" />
      </span>
      <span class="sr-only">{{ srValue || value }}</span>
    </div>
    <div
      v-else
      class="text-5xl md:text-7xl font-header tracking-tighter leading-none mb-2"
    >
      {{ value }}
    </div>
    <div class="text-[10px] uppercase font-bold tracking-widest opacity-60">
      {{ label }}
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{ value: string; label: string; srValue?: string }>()
</script>
