<script setup lang="ts">
import { RouterLink } from 'vue-router'

export interface BreadcrumbItem {
  label: string
  /** Sin `to`: es la página actual (último elemento, `aria-current="page"`). */
  to?: string
}

// Breadcrumb visible de las páginas públicas de contenido (spec 2026-12-22-contenidos-web
// §4.4.1): «Inicio › Funcionalidades › {nombre}». El BreadcrumbList del JSON-LD va aparte.
defineProps<{
  items: BreadcrumbItem[]
  label: string
}>()
</script>

<template>
  <nav
    :aria-label="label"
    data-testid="breadcrumb"
  >
    <ol class="flex flex-wrap items-center gap-x-2 text-xs font-bold uppercase tracking-widest">
      <li
        v-for="(item, index) in items"
        :key="item.label"
        class="flex items-center gap-2"
      >
        <span
          v-if="index > 0"
          class="text-white/40"
          aria-hidden="true"
        >›</span>
        <RouterLink
          v-if="item.to"
          :to="item.to"
          class="inline-flex min-h-[44px] items-center text-white/60 underline-offset-4 hover:text-acid-green hover:underline lg:min-h-0"
        >
          {{ item.label }}
        </RouterLink>
        <span
          v-else
          class="text-acid-green"
          aria-current="page"
        >{{ item.label }}</span>
      </li>
    </ol>
  </nav>
</template>
