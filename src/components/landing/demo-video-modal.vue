<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'

// Modal «Cómo funciona» de /tour-managers: vídeo demo de 45 s. Se abre con `open(trigger)`
// (expuesto) llamado dentro del propio clic: así el `play()` con sonido sale en el mismo gesto
// del usuario, que es lo que exige Safari. Sigue montado aunque esté cerrado (v-show) para que
// `preload="none"` no descargue nada hasta abrir. Va por encima del banner de cookies
// (ConsentBanner usa z-[200]). Solo se cierra con sus botones (la X y «Cerrar»): ni el fondo
// ni Escape lo cierran, a propósito.
const emit = defineEmits<{ closed: [] }>()

const { t } = useI18n()

const isOpen = ref(false)
const dialogRef = ref<HTMLElement | null>(null)
const videoRef = ref<HTMLVideoElement | null>(null)
const closeRef = ref<HTMLButtonElement | null>(null)
const closeTextRef = ref<HTMLButtonElement | null>(null)
let opener: HTMLElement | null = null
let previousHtmlOverflow = ''
let previousBodyOverflow = ''

// Trampa de foco. Orden de tabulación: vídeo (controles), X y «Cerrar». Si el navegador no
// deja enfocar el <video> (p. ej. Safari por defecto), el ciclo queda entre los dos botones.
function focusVideoOr(fallback: HTMLElement | null) {
  videoRef.value?.focus()
  if (document.activeElement !== videoRef.value) fallback?.focus()
}

function onKeydown(event: KeyboardEvent) {
  if (event.key !== 'Tab') return
  const video = videoRef.value
  const closeX = closeRef.value
  const closeText = closeTextRef.value
  if (!video || !closeX || !closeText) return
  const active = document.activeElement
  const inside = !!active && !!dialogRef.value?.contains(active)
  if (event.shiftKey) {
    if (!inside || active === video) {
      event.preventDefault()
      closeText.focus()
    } else if (active === closeX) {
      event.preventDefault()
      focusVideoOr(closeText)
    }
  } else if (!inside || active === closeText) {
    event.preventDefault()
    focusVideoOr(closeX)
  }
}

function lockScroll() {
  previousHtmlOverflow = document.documentElement.style.overflow
  previousBodyOverflow = document.body.style.overflow
  document.documentElement.style.overflow = 'hidden'
  document.body.style.overflow = 'hidden'
}

function unlockScroll() {
  document.documentElement.style.overflow = previousHtmlOverflow
  document.body.style.overflow = previousBodyOverflow
}

function stopVideo() {
  const video = videoRef.value
  if (!video) return
  video.pause()
  video.currentTime = 0
}

/** `trigger`: el botón que lo abre (event.currentTarget). En Safari un clic no enfoca el
 *  botón y `document.activeElement` es body, así que solo queda de respaldo. */
function open(trigger?: HTMLElement | null) {
  if (isOpen.value) return
  const active = document.activeElement
  opener =
    trigger ?? (active instanceof HTMLElement && active !== document.body ? active : null)
  isOpen.value = true
  const video = videoRef.value
  if (video) {
    video.muted = false
    // Si el navegador no deja reproducir con sonido, se queda en pausa con los controles.
    const playing = video.play()
    if (playing && typeof playing.catch === 'function') playing.catch(() => {})
  }
  document.addEventListener('keydown', onKeydown)
  lockScroll()
  nextTick(() => closeRef.value?.focus())
}

function close() {
  if (!isOpen.value) return
  isOpen.value = false
  stopVideo()
  document.removeEventListener('keydown', onKeydown)
  unlockScroll()
  const target = opener
  opener = null
  nextTick(() => target?.focus())
  emit('closed')
}

defineExpose({ open, close })

onBeforeUnmount(() => {
  if (!isOpen.value) return
  stopVideo()
  document.removeEventListener('keydown', onKeydown)
  unlockScroll()
})
</script>

<template>
  <div
    v-show="isOpen"
    class="fixed inset-0 z-[300] flex items-center justify-center bg-black/90 backdrop-blur-sm pt-[max(1rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))] pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))]"
    data-testid="demo-modal-backdrop"
  >
    <div
      ref="dialogRef"
      role="dialog"
      aria-modal="true"
      aria-labelledby="demo-video-title"
      class="flex max-h-[90dvh] w-full flex-col items-center"
    >
      <h2
        id="demo-video-title"
        class="sr-only"
      >
        {{ t('tmLanding.demo.title') }}
      </h2>
      <!-- Alto del vídeo = 90dvh menos el botón «Cerrar» (44 px) y su margen -->
      <div
        class="relative aspect-[9/16] w-[min(100%,calc((90dvh-3.5rem)*9/16))] border border-white/15 bg-black shadow-[0_30px_80px_rgba(192,255,0,0.12)]"
      >
        <video
          ref="videoRef"
          class="h-full w-full object-contain bg-black"
          src="/video/giras-demo-45s.mp4"
          poster="/video/giras-demo-45s-poster.jpg"
          preload="none"
          controls
          playsinline
        />
        <button
          ref="closeRef"
          type="button"
          class="absolute right-2 top-2 z-10 flex h-11 w-11 items-center justify-center rounded-full border border-white/20 bg-black/70 text-white transition-colors hover:border-acid-green hover:text-acid-green focus:outline-none focus-visible:ring-2 focus-visible:ring-acid-green"
          :aria-label="t('tmLanding.demo.close')"
          @click="close"
        >
          <svg
            class="h-5 w-5"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
            aria-hidden="true"
          >
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
      </div>
      <button
        ref="closeTextRef"
        type="button"
        class="mt-3 min-h-[44px] border border-white/20 bg-black/70 px-8 text-sm font-bold uppercase tracking-widest text-white transition-colors hover:border-acid-green hover:text-acid-green focus:outline-none focus-visible:ring-2 focus-visible:ring-acid-green"
        data-testid="demo-modal-close-text"
        @click="close"
      >
        {{ t('tmLanding.demo.closeText') }}
      </button>
    </div>
  </div>
</template>
