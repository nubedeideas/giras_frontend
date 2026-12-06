<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useToursStore } from '@/stores/tours'

/**
 * F5-f del panel admin: aviso fijo bajo la cabecera mientras la gira activa se abrió como soporte
 * (`viaStaff`) y el usuario es staff. Lo que cambie el staff afecta a la gira del cliente.
 */
const { t } = useI18n()
const toursStore = useToursStore()

// Solo para staff: otra sesión que herede la gira por error nunca ve el aviso.
const tour = computed(() =>
  toursStore.isSupportTour(toursStore.activeTour) ? toursStore.activeTour : null
)
const owner = computed(() => tour.value?.owner_name || tour.value?.owner_email || '')
</script>

<template>
  <div
    v-if="tour"
    role="status"
    class="flex-shrink-0 flex items-center gap-2 bg-pending-bg text-pending-fg border-b border-line pl-[max(1rem,env(safe-area-inset-left))] pr-[max(0.5rem,env(safe-area-inset-right))] lg:pl-6 lg:pr-4 py-1 lg:py-1.5"
    data-test="staff-tour-banner"
  >
    <p class="flex-1 min-w-0 text-[13px] leading-snug py-1">
      {{ t('header.staffNotice', { owner }) }}
    </p>
    <button
      type="button"
      class="flex-shrink-0 w-11 h-11 lg:w-7 lg:h-7 flex items-center justify-center rounded-sm bg-transparent border-none text-pending-fg cursor-pointer hover:bg-bg-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
      :aria-label="t('header.staffNoticeClose')"
      :title="t('header.staffNoticeClose')"
      data-test="staff-tour-banner-close"
      @click="toursStore.closeStaffTour(tour.uuid)"
    >
      <svg
        width="12"
        height="12"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2.5"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <line
          x1="18"
          y1="6"
          x2="6"
          y2="18"
        /><line
          x1="6"
          y1="6"
          x2="18"
          y2="18"
        />
      </svg>
    </button>
  </div>
</template>
