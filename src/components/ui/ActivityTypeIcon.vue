<script setup lang="ts">
import { computed } from 'vue'
import { activityTypeIconPaths } from '@/utils/activityTypeIcons'

/**
 * Icono de un tipo de actividad (E10). Hereda el color (`text-ink-2` en los usos): el color del
 * tipo va solo como punto. `v-html` solo con el registro estático de `utils/activityTypeIcons`.
 */
const props = withDefaults(
  defineProps<{ icon?: string | null; category?: string | null; size?: 14 | 16 | 20 }>(),
  { icon: null, category: null, size: 16 }
)

const paths = computed(() => activityTypeIconPaths(props.icon, props.category))
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    class="flex-shrink-0"
    data-test="activity-type-icon"
    v-html="paths"
  />
</template>
