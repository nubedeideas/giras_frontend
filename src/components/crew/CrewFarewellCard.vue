<script setup lang="ts">
import { useI18n } from 'vue-i18n'

/**
 * Card de despedida «Fin de gira 👋» (spec day sheet ajustes, AJ15). La vista decide cuándo sale
 * (`showFarewell` de `utils/tourEnd`: desde el último día de la gira, nunca antes). El emoji es
 * decorativo: el título accesible es solo el texto.
 */
const { t } = useI18n()

const titleId = 'crew-farewell-title'
</script>

<template>
  <section
    data-testid="crew-farewell"
    :aria-labelledby="titleId"
    class="bg-bg-3 border border-line rounded-lg p-4 mt-4"
  >
    <h2
      :id="titleId"
      class="text-[17px] font-semibold text-ink"
    >
      {{ t('crewPortal.farewell.title') }} <span aria-hidden="true">👋</span>
    </h2>
    <p class="text-[15px] text-ink-2 mt-1">
      {{ t('crewPortal.farewell.body') }}
    </p>
  </section>
</template>
