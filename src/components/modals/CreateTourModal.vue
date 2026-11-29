<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import AppModal from '@/components/ui/AppModal.vue'
import TourForm, { type TourSavedInfo } from '@/components/tour/TourForm.vue'
import { useToursStore } from '@/stores/tours'
import type { Tour } from '@/types'

/**
 * Alta de gira desde el selector del header («+ Nueva gira»). Único camino de alta en el shell:
 * el panel `TourMenuPanel` ya no tiene modo de creación. Al crear, la gira pasa a ser la activa
 * (`createTour` del store ya la añade a la lista).
 */
defineProps<{ show: boolean }>()
// `posterFailed`: la gira se creó pero el cartel no se subió; quien abre el modal avisa.
const emit = defineEmits<{ close: []; created: [tour: Tour, posterFailed: boolean] }>()

const { t } = useI18n()
const toursStore = useToursStore()

function onSaved(tour: Tour, info: TourSavedInfo) {
  toursStore.setActiveTour(tour.id)
  emit('created', tour, info.posterFailed)
  emit('close')
}
</script>

<template>
  <AppModal
    :show="show"
    @close="emit('close')"
  >
    <button
      type="button"
      class="absolute top-3.5 right-3.5 flex items-center justify-center w-11 h-11 lg:w-[26px] lg:h-[26px] rounded-[7px] border border-line bg-glass text-ink-2 cursor-pointer hover:bg-glass-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
      :aria-label="t('common.close')"
      data-testid="create-tour-close"
      @click="emit('close')"
    >
      <svg
        width="11"
        height="11"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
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

    <div class="mb-[18px] pr-12 lg:pr-8">
      <h2
        id="create-tour-title"
        class="text-[17px] font-bold text-ink"
      >
        {{ t('modal.createTour') }}
      </h2>
      <p class="text-[14px] text-ink-2 mt-0.5">
        {{ t('modal.createTourSub') }}
      </p>
    </div>

    <TourForm
      v-if="show"
      mode="create"
      layout="modal"
      @saved="onSaved"
      @cancel="emit('close')"
    />
  </AppModal>
</template>
