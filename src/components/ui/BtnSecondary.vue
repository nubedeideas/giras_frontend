<script setup lang="ts">
import { BTN_SECONDARY_BASE, BTN_SECONDARY_SIZE, BTN_SECONDARY_SIZE_SMALL } from './btnClasses'

defineProps<{ full?: boolean; small?: boolean }>()
</script>

<template>
  <button
    :class="[
      BTN_SECONDARY_BASE,
      full ? 'w-full justify-center' : '',
      small ? BTN_SECONDARY_SIZE_SMALL : BTN_SECONDARY_SIZE,
    ]"
  >
    <slot />
  </button>
</template>
