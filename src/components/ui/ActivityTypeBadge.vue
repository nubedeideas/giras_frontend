<script setup lang="ts">
import ActivityTypeIcon from '@/components/ui/ActivityTypeIcon.vue'

/**
 * Cuadrado del tipo de actividad (E11): icono en `text-ink-2` y el color del tipo solo como punto
 * en la esquina inferior derecha.
 */
withDefaults(
  defineProps<{
    icon?: string | null
    category?: string | null
    color?: string | null
    size?: 'sm' | 'md'
  }>(),
  { icon: null, category: null, color: null, size: 'md' }
)
</script>

<template>
  <span
    class="relative flex items-center justify-center flex-shrink-0 rounded-lg bg-bg-2 border border-line text-ink-2"
    :class="size === 'sm' ? 'w-[26px] h-[26px]' : 'w-[30px] h-[30px]'"
    aria-hidden="true"
    data-test="activity-type-badge"
  >
    <ActivityTypeIcon
      :icon="icon"
      :category="category"
      :size="size === 'sm' ? 14 : 16"
    />
    <span
      class="absolute -bottom-0.5 -right-0.5 w-2 h-2 rounded-full ring-2 ring-bg-3"
      :style="{ background: color || 'var(--ink-3)' }"
      data-test="activity-type-dot"
    />
  </span>
</template>
