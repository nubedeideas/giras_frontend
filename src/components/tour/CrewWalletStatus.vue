<script setup lang="ts">
import { computed } from 'vue'
import { Translation as I18nT, useI18n } from 'vue-i18n'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import type { CrewWallet } from '@/composables/useCrewLinks'
import { walletPassBadge } from '@/utils/statusBadge'
import { formatWalletWhen, walletSummary } from '@/utils/walletPass'

/**
 * Estado del pase de Wallet de una persona del crew (spec W5 §4.3 b): estado resumido, móviles
 * en los que lo tiene y último aviso reflejado, en la zona del pase (`wallet.timezone`, la misma
 * que pinta el pase). `timezone` (zona de la gira) solo es el respaldo de respuestas antiguas.
 */
const props = defineProps<{ wallet: CrewWallet; timezone: string }>()

const zone = computed(() => props.wallet.timezone || props.timezone || 'UTC')
const { t, locale } = useI18n()

const summary = computed(() => walletSummary(props.wallet))

const platforms = computed(() => {
  const on = summary.value.installedOn
  if (on.length === 2) return t('tourHub.crew.wallet.platforms.both')
  if (on.length === 1) return t(`tourHub.crew.wallet.platforms.${on[0]}`)
  return ''
})

const lastNotice = computed(() =>
  props.wallet.last_notice_at
    ? formatWalletWhen(props.wallet.last_notice_at, zone.value, locale.value)
    : ''
)
</script>

<template>
  <div
    data-testid="crew-wallet-status"
    :data-state="summary.state"
    class="flex flex-wrap items-center gap-x-2 gap-y-1 mt-1.5"
  >
    <StatusBadge
      size="sm"
      :status="walletPassBadge(summary.state)"
      :label="t(`tourHub.crew.wallet.states.${summary.state}`)"
    />
    <span
      v-if="platforms"
      class="text-[12px] text-ink-2"
    >{{ platforms }}</span>
    <I18nT
      v-if="lastNotice"
      keypath="tourHub.crew.wallet.lastNotice"
      tag="span"
      data-testid="crew-wallet-last-notice"
      class="text-[12px] text-ink-2"
    >
      <template #date>
        <span class="font-time tnum">{{ lastNotice }}</span>
      </template>
    </I18nT>
  </div>
</template>
