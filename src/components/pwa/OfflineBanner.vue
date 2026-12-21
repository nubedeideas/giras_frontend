<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { useOnlineStatus } from '@/composables/useOnlineStatus'

/** Sin red (spec 2026-12-21-pwa-spec §4.3): lo que se ve puede ser viejo y no se puede enviar. */
const { t } = useI18n()
const { online } = useOnlineStatus()
</script>

<template>
  <div
    v-if="!online"
    role="status"
    aria-live="polite"
    class="flex-shrink-0 flex items-center bg-pending-bg text-pending-fg border-b border-line pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] lg:px-6 py-1.5"
    data-test="offline-banner"
  >
    <p class="flex-1 min-w-0 text-[13px] leading-snug py-1">
      {{ t('pwa.offline.message') }}
    </p>
  </div>
</template>
