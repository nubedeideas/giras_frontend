<script setup lang="ts">
import { nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import { useInstallPrompt } from '@/composables/useInstallPrompt'

/**
 * Hoja inferior con los pasos para instalar Giras en el iPhone (spec 2026-12-21-pwa-spec §4.3):
 * Safari no tiene `beforeinstallprompt`. Se abre una vez en `/home` (AppLayout) y desde Ajustes
 * (DeviceAppCard). Al cerrarla queda marcada como vista (`gs_ios_install_hint_seen`).
 * Foco al abrir, devuelto al disparador al cerrar, y Escape escuchado en `document`.
 */
const props = defineProps<{ show: boolean }>()
const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()
const { dismissIosHint } = useInstallPrompt()

const sheet = ref<HTMLElement | null>(null)
let opener: HTMLElement | null = null
const titleId = `ios-install-title-${Math.random().toString(36).slice(2, 8)}`

function close() {
  dismissIosHint()
  emit('close')
}

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') close()
}

watch(
  () => props.show,
  async (show) => {
    if (show) {
      opener = document.activeElement instanceof HTMLElement ? document.activeElement : null
      document.addEventListener('keydown', onKeydown)
      await nextTick()
      sheet.value?.focus()
    } else {
      document.removeEventListener('keydown', onKeydown)
      opener?.focus?.()
      opener = null
    }
  },
  { immediate: true }
)

onBeforeUnmount(() => document.removeEventListener('keydown', onKeydown))

const STEPS = ['pwa.ios.step1', 'pwa.ios.step2', 'pwa.ios.step3'] as const
</script>

<template>
  <Teleport to="body">
    <div
      v-if="show"
      class="fixed inset-0 z-[120] flex items-end justify-center bg-black/50"
      data-test="ios-install-backdrop"
      @click.self="close"
    >
      <div
        ref="sheet"
        role="dialog"
        aria-modal="true"
        :aria-labelledby="titleId"
        tabindex="-1"
        class="w-full max-w-[460px] bg-bg-3 border border-line rounded-t-lg shadow-[0_-12px_40px_var(--shadow-lg)] pt-5 px-[max(1.25rem,env(safe-area-inset-left))] pb-[max(1.25rem,env(safe-area-inset-bottom))] outline-none"
        data-test="ios-install-sheet"
      >
        <h2
          :id="titleId"
          class="text-[17px] font-bold text-ink tracking-[-0.3px] mb-4"
        >
          {{ t('pwa.ios.title') }}
        </h2>
        <ol class="space-y-3 mb-5">
          <li
            v-for="(key, i) in STEPS"
            :key="key"
            class="flex items-start gap-3 text-[15px] text-ink leading-snug"
          >
            <span
              class="flex-shrink-0 w-7 h-7 rounded-full bg-acid text-night text-[13px] font-bold flex items-center justify-center"
              aria-hidden="true"
            >{{ i + 1 }}</span>
            <span class="pt-0.5">{{ t(key) }}</span>
          </li>
        </ol>
        <BtnPrimary
          type="button"
          full
          data-test="ios-install-dismiss"
          @click="close"
        >
          {{ t('pwa.ios.dismiss') }}
        </BtnPrimary>
      </div>
    </div>
  </Teleport>
</template>
