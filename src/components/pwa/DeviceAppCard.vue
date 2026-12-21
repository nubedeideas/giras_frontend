<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import IosInstallSheet from '@/components/pwa/IosInstallSheet.vue'
import { useInstallPrompt } from '@/composables/useInstallPrompt'

/**
 * Configuración › General › «App en este dispositivo» (spec 2026-12-21-pwa-spec §4.3), debajo de
 * `TmWhatsappChannelCard`. Un caso por plataforma:
 * - ya instalada (standalone): «Ya usas Giras como app»;
 * - Chrome/Edge/Android con el evento capturado: «Instalar Giras»;
 * - iPhone/iPad en Safari: «Cómo instalarla en tu iPhone» (hoja con los pasos).
 * Si no aplica ninguno (p. ej. Firefox de escritorio), la tarjeta no se pinta.
 * El bloque «Avisos en este dispositivo» llega con la pieza G4.
 */
const { t } = useI18n()
const { canPrompt, prompt, installed, ios, standalone } = useInstallPrompt()

const showIosSheet = ref(false)
const installing = ref(false)

type Mode = 'installed' | 'prompt' | 'ios' | null

const mode = computed<Mode>(() => {
  if (standalone.value || installed.value) return 'installed'
  if (canPrompt.value) return 'prompt'
  if (ios.value) return 'ios'
  return null
})

async function install() {
  installing.value = true
  try {
    await prompt()
  } finally {
    installing.value = false
  }
}
</script>

<template>
  <section
    v-if="mode"
    class="mb-8"
    data-test="device-app-card"
  >
    <h3 class="block text-[12px] font-bold text-ink-2 tracking-[0.6px] uppercase mb-3">
      {{ t('pwa.install.title') }}
    </h3>

    <div class="bg-bg-3 border border-line rounded-xl px-4 py-4">
      <p
        v-if="mode === 'installed'"
        class="text-[15px] text-ink"
        data-test="device-app-installed"
      >
        {{ t('pwa.install.installed') }}
      </p>

      <BtnPrimary
        v-else-if="mode === 'prompt'"
        type="button"
        :disabled="installing"
        class="disabled:opacity-50 disabled:cursor-not-allowed"
        data-test="device-app-install"
        @click="install"
      >
        {{ t('pwa.install.action') }}
      </BtnPrimary>

      <BtnSecondary
        v-else-if="mode === 'ios'"
        type="button"
        data-test="device-app-ios-how"
        @click="showIosSheet = true"
      >
        {{ t('pwa.install.iosHow') }}
      </BtnSecondary>
    </div>

    <IosInstallSheet
      :show="showIosSheet"
      @close="showIosSheet = false"
    />
  </section>
</template>
