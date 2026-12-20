<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppModal from '@/components/ui/AppModal.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import { useModalA11y } from '@/composables/useModalA11y'

/**
 * Confirmación de «Descartar» (manual) o «Cancelar envío» (automático) de un aviso de cambio
 * (spec 2026-12-19, §5.14). Foco en el diálogo al abrir, Escape cierra y el foco vuelve al botón
 * que lo abrió.
 */
const props = defineProps<{ show: boolean; message: string; confirmLabel: string; busy?: boolean }>()
const emit = defineEmits<{ confirm: []; close: [] }>()

const { t } = useI18n()
const dialog = ref<HTMLElement | null>(null)

useModalA11y(
  () => props.show,
  dialog,
  () => {
    if (!props.busy) emit('close')
  }
)
</script>

<template>
  <AppModal
    :show="show"
    @close="emit('close')"
  >
    <div
      ref="dialog"
      role="alertdialog"
      aria-modal="true"
      tabindex="-1"
      class="outline-none"
      data-test="change-notice-confirm"
    >
      <p class="text-[15px] text-ink leading-relaxed">
        {{ message }}
      </p>
      <div class="flex flex-wrap justify-end gap-2 mt-4">
        <BtnSecondary
          type="button"
          class="min-h-[44px] lg:min-h-0"
          data-test="change-notice-confirm-keep"
          @click="emit('close')"
        >
          {{ t('activities.changeBanner.keep') }}
        </BtnSecondary>
        <BtnPrimary
          type="button"
          class="min-h-[44px] lg:min-h-0 disabled:opacity-50 disabled:cursor-not-allowed"
          :disabled="busy"
          data-test="change-notice-confirm-ok"
          @click="emit('confirm')"
        >
          {{ confirmLabel }}
        </BtnPrimary>
      </div>
    </div>
  </AppModal>
</template>
