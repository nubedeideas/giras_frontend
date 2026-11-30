<script setup lang="ts">
import { computed, ref, watch } from 'vue'

/**
 * Avatar redondo de un contacto: la foto de Google (`photo_url`) si la hay y carga; si no, o si
 * falla, las iniciales sobre el color del rol. La URL es de Google (`lh3.googleusercontent.com`):
 * `referrerpolicy="no-referrer"` evita mandarle la ruta de Giras y que rechace la imagen.
 */
const props = withDefaults(
  defineProps<{
    photoUrl?: string | null
    firstName?: string | null
    lastName?: string | null
    /** Para empresas o contactos sin nombre. */
    fallbackName?: string | null
    /** Color de fondo de las iniciales (color del rol). */
    bg?: string | null
    /** Tamaño y tipografía del círculo (clases Tailwind). */
    sizeClass?: string
    textClass?: string
  }>(),
  {
    photoUrl: '',
    firstName: '',
    lastName: '',
    fallbackName: '',
    bg: null,
    sizeClass: 'w-7 h-7',
    textClass: 'text-[12px] font-bold text-ink-2',
  }
)

const failed = ref(false)
watch(
  () => props.photoUrl,
  () => {
    failed.value = false
  }
)

const showPhoto = computed(() => !!props.photoUrl && !failed.value)

const initials = computed(() => {
  const fromName = `${props.firstName?.trim().charAt(0) ?? ''}${props.lastName?.trim().charAt(0) ?? ''}`
  return (fromName || props.fallbackName?.trim().charAt(0) || '').toUpperCase()
})
</script>

<template>
  <div
    class="rounded-full overflow-hidden flex-shrink-0 flex items-center justify-center"
    :class="sizeClass"
    :style="showPhoto ? undefined : { background: bg ?? 'var(--avatar-bg)' }"
    data-test="contact-avatar"
  >
    <img
      v-if="showPhoto"
      :src="photoUrl ?? ''"
      alt=""
      referrerpolicy="no-referrer"
      loading="lazy"
      class="w-full h-full object-cover"
      data-test="contact-avatar-photo"
      @error="failed = true"
    >
    <span
      v-else
      :class="textClass"
      data-test="contact-avatar-initials"
    >{{ initials }}</span>
  </div>
</template>
