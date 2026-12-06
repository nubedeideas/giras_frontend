<script setup lang="ts">
/**
 * Tarjeta de cifra del admin: eyebrow, valor en `font-time tnum` y línea secundaria opcional.
 * El slot `value` sustituye a la cifra cuando hace falta más de una línea (Resultado de Facturación).
 * `note` es una segunda línea pequeña que sí parte en varias (avisos: pagos de prueba, pendientes).
 */
withDefaults(
  defineProps<{
    label: string
    value: string | number
    sub?: string
    /** `title` de la línea secundaria (por defecto, el propio `sub`). */
    subTitle?: string
    note?: string
    tone?: 'default' | 'positive' | 'negative'
    loading?: boolean
  }>(),
  { sub: '', subTitle: '', note: '', tone: 'default', loading: false }
)

// Una sola clase de color por tono (sin clase fija que pise a la condicional).
const TONE = {
  default: 'text-ink',
  positive: 'text-sent-fg',
  negative: 'text-failed-fg',
} as const
</script>

<template>
  <div class="bg-bg-3 border border-line rounded-lg p-4 min-w-0">
    <p class="text-[11px] font-bold text-ink-2 tracking-[1px] uppercase truncate">
      {{ label }}
    </p>
    <div
      v-if="loading"
      data-testid="stat-loading"
      class="h-7 w-2/3 mt-1 rounded-sm bg-bg-4 animate-pulse motion-reduce:animate-none"
      aria-busy="true"
    />
    <div
      v-else-if="$slots.value"
      data-testid="stat-value"
      class="mt-1 min-w-0"
    >
      <slot name="value" />
    </div>
    <p
      v-else
      data-testid="stat-value"
      class="mt-1 text-[22px] font-bold font-time tnum truncate"
      :class="TONE[tone]"
      :data-tone="tone"
    >
      {{ value }}
    </p>
    <p
      v-if="sub"
      data-testid="stat-sub"
      class="text-[12px] text-ink-3 truncate"
      :title="subTitle || sub"
    >
      {{ sub }}
    </p>
    <p
      v-if="note && !loading"
      data-testid="stat-note"
      class="mt-0.5 text-[12px] text-ink-3 break-words"
    >
      {{ note }}
    </p>
  </div>
</template>
