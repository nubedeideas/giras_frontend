<script setup lang="ts">
/**
 * Cabecera de cada pestaña del Panel Admin: título, subtítulo opcional y acciones a la derecha.
 * Móvil (< 1024 px): título en una línea con elipsis a todo el ancho, subtítulo oculto (o
 * `subtitleShort`, también en una línea) y las acciones debajo. Escritorio sin cambios.
 */
defineProps<{ title: string; subtitle?: string; subtitleShort?: string }>()
</script>

<template>
  <header
    class="flex-shrink-0 bg-bg-3 border-b border-line px-4 lg:px-6 py-3 flex flex-wrap items-center gap-x-4 gap-y-2"
    data-testid="admin-page-header"
  >
    <!-- w-full en móvil: con flex-1 (base 0) el bloque cabía en la misma línea que las acciones
         y quedaba estrechísimo (título cortado y subtítulo partido palabra a palabra). -->
    <div
      class="min-w-0 w-full lg:w-auto lg:flex-1"
      data-testid="admin-page-header-text"
    >
      <h1
        class="text-[18px] font-bold text-ink tracking-[-0.2px] truncate"
        :title="title"
      >
        {{ title }}
      </h1>
      <p
        v-if="subtitle"
        class="hidden lg:block text-[13px] text-ink-2 mt-0.5"
        data-testid="admin-page-header-subtitle"
      >
        {{ subtitle }}
      </p>
      <p
        v-if="subtitleShort"
        class="lg:hidden text-[13px] text-ink-2 mt-0.5 truncate"
        data-testid="admin-page-header-subtitle-short"
      >
        {{ subtitleShort }}
      </p>
    </div>
    <div
      v-if="$slots.actions"
      class="flex flex-wrap items-center gap-2 min-w-0 max-w-full"
      data-testid="admin-page-header-actions"
    >
      <slot name="actions" />
    </div>
  </header>
</template>
