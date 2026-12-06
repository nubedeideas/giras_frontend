<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Pill from '@/components/ui/Pill.vue'

/**
 * Cabecera común del day sheet y del portal del crew (spec day sheet y login, D13 y §5.2):
 * tarjeta nocturna con la marca, el icono de Giras, el avatar del artista (56 px, opción A),
 * saludo, nombre de la gira, fecha(s), pill y zona. El slot va al final.
 */
const props = withDefaults(
  defineProps<{
    brand: string
    imageUrl: string | null
    /** '' sin saludo */
    greeting: string
    title: string
    /** Artista (solo el portal) */
    subtitle?: string
    /** Fecha o rango, en `font-time tnum` */
    dateLine: string
    isToday?: boolean
    pill?: string
    /** Segunda pill (p. ej. «Fin de gira» el último día) */
    extraPill?: string
    zoneText?: string
  }>(),
  { subtitle: '', isToday: false, pill: '', extraPill: '', zoneText: '' }
)

const { t } = useI18n()

// Foto de Spotify caída o bloqueada: se oculta sin romper la maquetación.
const imageFailed = ref(false)
watch(
  () => props.imageUrl,
  () => {
    imageFailed.value = false
  }
)
</script>

<template>
  <header class="sidebar-dark bg-bg text-ink rounded-lg p-4 mb-3">
    <div class="flex items-center justify-between gap-3">
      <p
        data-testid="header-brand"
        class="text-[11px] font-bold uppercase tracking-[1px] text-acid"
      >
        {{ brand }}
      </p>
      <!-- Icono de Giras en lima y blanco: se ve sobre el fondo oscuro sin filtros -->
      <img
        data-testid="header-logo"
        src="/assets/giras_icon.svg"
        alt=""
        aria-hidden="true"
        class="h-6 w-auto shrink-0"
      >
    </div>

    <div class="flex items-center gap-3 mt-3">
      <!-- El token del crew va en la URL: la foto (i.scdn.co) se pide sin Referer. -->
      <img
        v-if="imageUrl && !imageFailed"
        data-testid="header-avatar"
        :src="imageUrl"
        alt=""
        referrerpolicy="no-referrer"
        width="56"
        height="56"
        class="w-14 h-14 rounded-full object-cover ring-2 ring-line flex-shrink-0"
        @error="imageFailed = true"
      >
      <div class="min-w-0 flex-1">
        <p
          v-if="greeting"
          data-testid="header-greeting"
          class="text-[14px] text-ink-2"
        >
          {{ greeting }}
        </p>
        <h1 class="text-[24px] font-bold leading-tight text-ink break-words">
          {{ title }}
        </h1>
        <p
          v-if="subtitle"
          data-testid="header-subtitle"
          class="text-[15px] text-ink-2 mt-0.5 break-words"
        >
          {{ subtitle }}
        </p>
      </div>
    </div>

    <p
      v-if="isToday"
      data-testid="header-today"
      class="text-[11px] font-bold uppercase tracking-[1px] text-olive mt-3"
    >
      {{ t('daySheet.today') }}
    </p>
    <p
      data-testid="header-date"
      class="font-time tnum text-[15px] text-ink-2 break-words"
      :class="isToday ? 'mt-1' : 'mt-3'"
    >
      {{ dateLine }}
    </p>
    <div
      v-if="pill || extraPill || zoneText"
      class="flex flex-wrap items-center gap-x-2 gap-y-1 mt-2"
    >
      <Pill
        v-if="pill"
        data-testid="header-pill"
        variant="n"
      >
        {{ pill }}
      </Pill>
      <Pill
        v-if="extraPill"
        data-testid="header-extra-pill"
        variant="n"
      >
        {{ extraPill }}
      </Pill>
      <span
        v-if="zoneText"
        data-testid="header-zone"
        class="text-[13px] text-ink-2"
      >{{ zoneText }}</span>
    </div>
    <slot />
  </header>
</template>
