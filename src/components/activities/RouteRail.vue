<script setup lang="ts">
import ActivityTypeIcon from '@/components/ui/ActivityTypeIcon.vue'

/**
 * Raíl de ruta entre dos bloques (salida arriba, llegada abajo) del vuelo y del traslado
 * compactos (spec day sheet ajustes, AJ4). El raíl es decorativo (`aria-hidden`): el orden de
 * lectura es bloque de salida → etiqueta del medio (su texto `sr-only` si hay `middleAria`) →
 * bloque de llegada.
 */
withDefaults(
  defineProps<{
    /** Clave del registro de iconos (`plane`, `bus`) */
    icon: string
    /** Duración o distancia entre los dos bloques; '' sin etiqueta */
    middleLabel?: string
    /** Texto accesible de la etiqueta («Duración del vuelo: 2 h 15 min») */
    middleAria?: string
  }>(),
  { middleLabel: '', middleAria: '' }
)
</script>

<template>
  <div
    class="grid grid-cols-[20px_1fr] gap-x-3"
    data-test="route-rail"
  >
    <div
      class="row-span-3 flex flex-col items-center py-3"
      aria-hidden="true"
      data-test="route-rail-line"
    >
      <span class="w-2.5 h-2.5 rounded-full bg-ink flex-shrink-0" />
      <span class="flex-1 min-h-[8px] border-l-2 border-dashed border-line-2" />
      <span
        class="w-5 h-5 rounded-full bg-bg-3 border border-line text-ink-2 flex items-center justify-center flex-shrink-0"
      >
        <ActivityTypeIcon
          :icon="icon"
          :size="14"
        />
      </span>
      <span class="flex-1 min-h-[8px] border-l-2 border-dashed border-line-2" />
      <span class="w-2.5 h-2.5 rounded-full bg-acid ring-1 ring-olive flex-shrink-0" />
    </div>

    <div
      class="min-w-0"
      data-test="route-rail-start"
    >
      <slot name="start" />
    </div>

    <div
      class="min-w-0 flex items-center min-h-[12px] py-1.5"
      data-test="route-rail-middle"
    >
      <template v-if="middleLabel">
        <!-- aria-label en un <span> sin rol no lo lee nadie: texto sr-only y el visible oculto -->
        <span
          class="text-[13px] text-ink-2 font-time tnum"
          :aria-hidden="middleAria ? 'true' : undefined"
          data-test="route-rail-label"
        >{{ middleLabel }}</span>
        <span
          v-if="middleAria"
          class="sr-only"
          data-test="route-rail-label-sr"
        >{{ middleAria }}</span>
      </template>
    </div>

    <div
      class="min-w-0"
      data-test="route-rail-end"
    >
      <slot name="end" />
    </div>
  </div>
</template>
