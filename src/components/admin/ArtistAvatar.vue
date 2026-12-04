<script setup lang="ts">
import { computed, ref, watch } from 'vue'

/** Foto del artista en círculo; sin imagen (o si no carga), su inicial. */
const props = withDefaults(
  defineProps<{ imageUrl?: string | null; name: string; size?: 36 | 56 }>(),
  { imageUrl: null, size: 36 }
)

const failed = ref(false)
watch(
  () => props.imageUrl,
  () => {
    failed.value = false
  }
)

const showImage = computed(() => !!props.imageUrl && !failed.value)
const initial = computed(() => props.name.trim().charAt(0).toLocaleUpperCase() || '?')
const SIZE = { 36: 'w-9 h-9 text-[15px]', 56: 'w-14 h-14 text-[20px]' } as const
</script>

<template>
  <span
    class="inline-flex flex-shrink-0 items-center justify-center rounded-full border border-line overflow-hidden bg-bg-4"
    :class="SIZE[size]"
    :role="showImage ? undefined : 'img'"
    :aria-label="showImage ? undefined : name"
    data-testid="artist-avatar"
  >
    <img
      v-if="showImage"
      :src="imageUrl ?? undefined"
      :alt="name"
      class="w-full h-full object-cover"
      loading="lazy"
      @error="failed = true"
    >
    <span
      v-else
      class="font-bold text-ink-2"
      aria-hidden="true"
      data-testid="artist-avatar-initial"
    >{{ initial }}</span>
  </span>
</template>
