<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import { usePwaUpdate } from '@/composables/usePwaUpdate'

/** Versión nueva del service worker esperando (spec 2026-12-21-pwa-spec §4.3). */
const { t } = useI18n()
const { needRefresh, applyUpdate } = usePwaUpdate()
</script>

<template>
  <div
    v-if="needRefresh"
    role="status"
    aria-live="polite"
    class="sidebar-dark flex-shrink-0 flex items-center gap-3 bg-night text-on-night border-b border-night-line pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] lg:px-6 py-1.5"
    data-test="pwa-update-banner"
  >
    <p class="flex-1 min-w-0 text-[14px] leading-snug py-1">
      {{ t('pwa.update.message') }}
    </p>
    <BtnPrimary
      type="button"
      small
      class="flex-shrink-0"
      data-test="pwa-update-action"
      @click="applyUpdate"
    >
      {{ t('pwa.update.action') }}
    </BtnPrimary>
  </div>
</template>
