<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Stat from './stat.vue'

const { t } = useI18n()
</script>

<template>
  <section class="py-16 mt-16 sm:mt-32 bg-acid-green text-black">
    <div class="max-w-7xl mx-auto px-6">
      <div class="grid grid-cols-2 md:grid-cols-4 gap-12 text-center items-center">
        <Stat
          :value="t('landing.socialProof.stat1Value')"
          :label="t('landing.socialProof.stat1Label')"
        />
        <Stat
          :value="t('landing.socialProof.stat2Value')"
          :label="t('landing.socialProof.stat2Label')"
        />
        <Stat
          :value="t('landing.socialProof.stat3Value')"
          :label="t('landing.socialProof.stat3Label')"
        />
        <Stat
          :value="t('landing.socialProof.stat4Value')"
          :label="t('landing.socialProof.stat4Label')"
        />
      </div>

      <div class="mt-12 border-t border-black/10 pt-12">
        <div class="max-w-3xl mx-auto italic text-xl md:text-3xl text-center font-header uppercase tracking-tight">
          "{{ t('landing.socialProof.testimonial') }}"
        </div>
      </div>
    </div>
  </section>
</template>
