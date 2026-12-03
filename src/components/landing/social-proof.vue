<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import Stat from './stat.vue'

const { t } = useI18n()
</script>

<template>
  <section class="py-16 mt-16 sm:mt-32 bg-acid-green text-black">
    <div class="max-w-7xl mx-auto px-6">
      <div class="grid grid-cols-2 md:grid-cols-4 gap-12 text-center items-center">
        <!-- 3 min: cronómetro -->
        <Stat
          :value="t('landing.socialProof.stat1Value')"
          :sr-value="t('landing.socialProof.stat1Sr')"
          :label="t('landing.socialProof.stat1Label')"
        >
          <template #icon>
            <svg
              viewBox="0 0 24 24"
              class="h-11 w-11"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <circle
                cx="12"
                cy="14"
                r="7.5"
              />
              <path d="M12 14V10.5M10 2.5h4M12 2.5v4M18.5 6.5l1.5-1.5" />
            </svg>
          </template>
        </Stat>
        <!-- 100 %: escudo con check (API oficial) -->
        <Stat
          :value="t('landing.socialProof.stat2Value')"
          :sr-value="t('landing.socialProof.stat2Sr')"
          :label="t('landing.socialProof.stat2Label')"
        >
          <template #icon>
            <svg
              viewBox="0 0 24 24"
              class="h-11 w-11"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M12 2.5 4.5 5.5v6c0 4.6 3.2 8.4 7.5 10 4.3-1.6 7.5-5.4 7.5-10v-6L12 2.5z" />
              <path d="m8.5 12 2.5 2.5 4.5-5" />
            </svg>
          </template>
        </Stat>
        <!-- 1 toque: dedo tocando -->
        <Stat
          :value="t('landing.socialProof.stat3Value')"
          :sr-value="t('landing.socialProof.stat3Sr')"
          :label="t('landing.socialProof.stat3Label')"
        >
          <template #icon>
            <svg
              viewBox="0 0 24 24"
              class="h-11 w-11"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path
                d="M10 13V5.5a1.5 1.5 0 0 1 3 0V11l4.2.9a2 2 0 0 1 1.6 2.2l-.6 4.4a3 3 0 0 1-3 2.5h-4.4a3 3 0 0 1-2.4-1.2L6 16.5a1.5 1.5 0 0 1 2.2-2L10 16"
              />
              <path d="M7 6.5a4.5 4.5 0 0 1 9 0" />
            </svg>
          </template>
        </Stat>
        <!-- 23:30: luna con reloj -->
        <Stat
          :value="t('landing.socialProof.stat4Value')"
          :sr-value="t('landing.socialProof.stat4Sr')"
          :label="t('landing.socialProof.stat4Label')"
        >
          <template #icon>
            <svg
              viewBox="0 0 24 24"
              class="h-11 w-11"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M13.5 3.2A8.5 8.5 0 1 0 20.8 14a6.5 6.5 0 0 1-7.3-10.8z" />
              <circle
                cx="17"
                cy="7"
                r="3.5"
              />
              <path d="M17 5.4V7l1 .8" />
            </svg>
          </template>
        </Stat>
      </div>

      <div class="mt-12 border-t border-black/10 pt-12">
        <div class="max-w-3xl mx-auto italic text-xl md:text-3xl text-center font-header uppercase tracking-tight">
          "{{ t('landing.socialProof.testimonial') }}"
        </div>
      </div>
    </div>
  </section>
</template>
