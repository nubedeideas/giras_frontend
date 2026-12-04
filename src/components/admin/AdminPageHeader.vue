<script setup lang="ts">
/** Cabecera de cada pestaña del Panel Admin: título, subtítulo opcional y acciones a la derecha. */
defineProps<{ title: string; subtitle?: string }>()
</script>

<template>
  <header
    class="flex-shrink-0 bg-bg-3 border-b border-line px-4 lg:px-6 py-3 flex flex-wrap items-center gap-x-4 gap-y-2"
    data-testid="admin-page-header"
  >
    <div class="min-w-0 flex-1">
      <h1 class="text-[18px] font-bold text-ink tracking-[-0.2px] truncate">
        {{ title }}
      </h1>
      <p
        v-if="subtitle"
        class="text-[13px] text-ink-2 mt-0.5"
      >
        {{ subtitle }}
      </p>
    </div>
    <div
      v-if="$slots.actions"
      class="flex flex-wrap items-center gap-2"
    >
      <slot name="actions" />
    </div>
  </header>
</template>
