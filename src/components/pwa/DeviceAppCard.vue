<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import IosInstallSheet from '@/components/pwa/IosInstallSheet.vue'
import { useInstallPrompt } from '@/composables/useInstallPrompt'
import { usePushSubscription } from '@/composables/usePushSubscription'
import { pushBadge } from '@/utils/statusBadge'

/**
 * Configuración › General, debajo de `TmWhatsappChannelCard` (spec 2026-12-21-pwa-spec §4.3 y
 * §4.5). Dos bloques:
 *
 * «App en este dispositivo», un caso por plataforma:
 * - ya instalada (standalone): «Ya usas Giras como app»;
 * - Chrome/Edge/Android con el evento capturado: «Instalar Giras»;
 * - iPhone/iPad en Safari: «Cómo instalarla en tu iPhone» (hoja con los pasos).
 *
 * «Avisos en este dispositivo» (G4): iPhone sin instalar → instalar primero; bloqueados → cómo
 * desbloquearlos; apagados → «Activar avisos»; activados → prueba y desactivar; si falla la
 * comprobación (p. ej. `vapid-public-key`), un error con «Reintentar». Con el push apagado en el
 * servidor (`enabled: false`), sin soporte o mientras carga el bloque no se pinta.
 *
 * Si no aplica ninguno de los dos, la tarjeta no se pinta.
 */
const { t } = useI18n()
const { canPrompt, prompt, installed, ios, standalone } = useInstallPrompt()
const {
  status: pushStatus,
  busy: pushBusy,
  errorKey: pushErrorKey,
  noticeKey: pushNoticeKey,
  refresh: refreshPush,
  enable: enablePush,
  disable: disablePush,
  sendTest: sendTestPush,
} = usePushSubscription()

const showIosSheet = ref(false)
const installing = ref(false)

type Mode = 'installed' | 'prompt' | 'ios' | null

const mode = computed<Mode>(() => {
  if (standalone.value || installed.value) return 'installed'
  if (canPrompt.value) return 'prompt'
  if (ios.value) return 'ios'
  return null
})

const VISIBLE_PUSH = new Set(['needs-install', 'denied', 'off', 'on', 'error'])
const showPush = computed(() => VISIBLE_PUSH.has(pushStatus.value))

async function install() {
  installing.value = true
  try {
    await prompt()
  } finally {
    installing.value = false
  }
}

onMounted(() => {
  void refreshPush()
})
</script>

<template>
  <div
    v-if="mode || showPush"
    data-test="device-app-card"
  >
    <section
      v-if="mode"
      class="mb-8"
      data-test="device-app-install-block"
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
          class="min-h-[44px] lg:min-h-0 disabled:opacity-50 disabled:cursor-not-allowed"
          data-test="device-app-install"
          @click="install"
        >
          {{ t('pwa.install.action') }}
        </BtnPrimary>

        <BtnSecondary
          v-else-if="mode === 'ios'"
          type="button"
          class="min-h-[44px] lg:min-h-0"
          data-test="device-app-ios-how"
          @click="showIosSheet = true"
        >
          {{ t('pwa.install.iosHow') }}
        </BtnSecondary>
      </div>
    </section>

    <section
      v-if="showPush"
      class="mb-8"
      data-test="device-push-block"
      :data-status="pushStatus"
    >
      <h3 class="block text-[12px] font-bold text-ink-2 tracking-[0.6px] uppercase mb-3">
        {{ t('pwa.push.title') }}
      </h3>

      <div class="bg-bg-3 border border-line rounded-xl px-4 py-4 flex flex-col items-start gap-3">
        <!-- iPhone en Safari: el push solo existe con la app instalada -->
        <template v-if="pushStatus === 'needs-install'">
          <p
            class="text-[14px] text-ink-2 leading-relaxed"
            data-test="device-push-needs-install"
          >
            {{ t('pwa.push.needsInstall') }}
          </p>
          <BtnSecondary
            type="button"
            class="min-h-[44px] lg:min-h-0"
            data-test="device-push-ios-how"
            @click="showIosSheet = true"
          >
            {{ t('pwa.install.iosHow') }}
          </BtnSecondary>
        </template>

        <template v-else-if="pushStatus === 'error'">
          <p
            class="text-[14px] text-failed-fg leading-relaxed"
            role="alert"
            data-test="device-push-status-error"
          >
            {{ t('pwa.push.errors.status') }}
          </p>
          <BtnSecondary
            type="button"
            class="min-h-[44px] lg:min-h-0"
            data-test="device-push-retry"
            @click="refreshPush()"
          >
            {{ t('pwa.push.retry') }}
          </BtnSecondary>
        </template>

        <template v-else-if="pushStatus === 'denied'">
          <p
            class="text-[14px] text-ink-2 leading-relaxed"
            data-test="device-push-denied"
          >
            {{ t('pwa.push.denied') }}
          </p>
        </template>

        <template v-else-if="pushStatus === 'off'">
          <p class="text-[14px] text-ink-2 leading-relaxed">
            {{ t('pwa.push.description') }}
          </p>
          <BtnPrimary
            type="button"
            :disabled="pushBusy"
            class="min-h-[44px] lg:min-h-0 disabled:opacity-50 disabled:cursor-not-allowed"
            data-test="device-push-enable"
            @click="enablePush()"
          >
            {{ t('pwa.push.enable') }}
          </BtnPrimary>
        </template>

        <template v-else>
          <StatusBadge
            :status="pushBadge('on')"
            :label="t('pwa.push.enabled')"
            data-test="device-push-on"
          />
          <p class="text-[14px] text-ink-2 leading-relaxed">
            {{ t('pwa.push.description') }}
          </p>
          <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
            <BtnSecondary
              type="button"
              :disabled="pushBusy"
              class="min-h-[44px] lg:min-h-0 disabled:opacity-50 disabled:cursor-not-allowed"
              data-test="device-push-test"
              @click="sendTestPush()"
            >
              {{ t('pwa.push.test') }}
            </BtnSecondary>
            <button
              type="button"
              :disabled="pushBusy"
              class="min-h-[44px] lg:min-h-0 text-[14px] font-semibold text-olive underline underline-offset-2 disabled:opacity-50 disabled:cursor-not-allowed"
              data-test="device-push-disable"
              @click="disablePush()"
            >
              {{ t('pwa.push.disable') }}
            </button>
          </div>
        </template>

        <p
          v-if="pushNoticeKey"
          class="text-[13px] text-sent-fg"
          role="status"
          data-test="device-push-notice"
        >
          {{ t(pushNoticeKey) }}
        </p>
        <p
          v-if="pushErrorKey"
          class="text-[13px] text-failed-fg"
          role="alert"
          data-test="device-push-error"
        >
          {{ t(pushErrorKey) }}
        </p>
      </div>
    </section>

    <IosInstallSheet
      :show="showIosSheet"
      @close="showIosSheet = false"
    />
  </div>
</template>
