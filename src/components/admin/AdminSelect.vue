<script setup lang="ts" generic="T extends string">
/** Desplegable de filtro de las pestañas del admin; `label` (nombre accesible) obligatorio (no hay `<label>`). */
const model = defineModel<T>({ required: true })
defineProps<{ options: { value: T; label: string; disabled?: boolean }[]; label: string }>()
</script>

<template>
  <select
    v-model="model"
    :aria-label="label"
    class="bg-bg-3 border border-line rounded-sm px-3 py-1.5 min-h-[44px] lg:min-h-[36px] max-w-full text-[13px] text-ink cursor-pointer outline-none focus-visible:border-olive focus-visible:ring-2 focus-visible:ring-olive"
  >
    <option
      v-for="o in options"
      :key="o.value"
      :value="o.value"
      :disabled="o.disabled"
    >
      {{ o.label }}
    </option>
  </select>
</template>
