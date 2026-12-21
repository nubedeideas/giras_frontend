<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import type { WalletPassLinks } from '@/composables/useCrewPortal'
import type { WalletDevice } from '@/wallet/device'
import { WALLET_BADGE_HEIGHT, walletBadge } from '@/wallet/badges'
import {
  BTN_PRIMARY_CLASS,
  BTN_SECONDARY_BASE,
  BTN_SECONDARY_SIZE,
} from '@/components/ui/btnClasses'

/**
 * Pase de Wallet en `/w/<token>` (spec W5 §4.2). No llama a la API: la vista le pasa las URLs de
 * descarga y el dispositivo. En iPhone y Android, el distintivo oficial de su plataforma (enlace
 * normal: Safari abre el diálogo nativo del `.pkpass`, Google redirige a su save link); en el
 * ordenador, un QR con esta misma página. Sin URL de la plataforma, «Muy pronto».
 */
const props = defineProps<{ token: string; links: WalletPassLinks; device: WalletDevice }>()

const { t, locale } = useI18n()
const router = useRouter()

const agendaLink = computed(() => ({ name: 'crew-portal', params: { token: props.token } }))

/** URL del distintivo de la plataforma del dispositivo, o null. */
const addUrl = computed<string | null>(() => {
  if (props.device === 'ios') return props.links.apple_url
  if (props.device === 'android') return props.links.google_url
  return null
})

const badge = computed(() =>
  props.device === 'desktop'
    ? null
    : walletBadge(props.device === 'ios' ? 'apple' : 'google', locale.value)
)
const badgeWidth = computed(() =>
  badge.value ? Math.round((badge.value.width / badge.value.height) * WALLET_BADGE_HEIGHT) : 0
)

const hasAnyUrl = computed(() => !!(props.links.apple_url || props.links.google_url))
const showQrBlock = computed(() => props.device === 'desktop' && hasAnyUrl.value)
const soonKey = computed(() => {
  if (props.device === 'ios') return 'crewWallet.platformSoon.ios'
  if (props.device === 'android') return 'crewWallet.platformSoon.android'
  return 'crewWallet.soonBody'
})

// ─── QR (solo escritorio, `uqr` con import() perezoso) ────────────────────────

/** Tramos oscuros por fila: un `<rect>` por tramo en vez de uno por módulo. */
const qr = ref<{ size: number; runs: { x: number; y: number; w: number }[] } | null>(null)

async function buildQr() {
  try {
    const { encode } = await import('uqr')
    const href = router.resolve({ name: 'crew-wallet', params: { token: props.token } }).href
    const { data, size } = encode(`${window.location.origin}${href}`, { ecc: 'M', border: 2 })
    const runs: { x: number; y: number; w: number }[] = []
    data.forEach((row, y) => {
      let start = -1
      row.forEach((dark, x) => {
        if (dark && start < 0) start = x
        if ((!dark || x === row.length - 1) && start >= 0) {
          runs.push({ x: start, y, w: (dark ? x + 1 : x) - start })
          start = -1
        }
      })
    })
    qr.value = { size, runs }
  } catch {
    // Sin red para el chunk: se queda el texto con el botón a la agenda, sin error visible.
    qr.value = null
  }
}

onMounted(() => {
  if (showQrBlock.value) buildQr()
})
</script>

<template>
  <section class="bg-bg-3 border border-line rounded-lg p-5">
    <p class="text-[15px] text-ink-2 leading-relaxed">
      {{ t('crewWallet.passBody') }}
    </p>

    <!-- Distintivo oficial (iPhone / Android), sin modificar, con su espacio libre -->
    <div
      v-if="addUrl && badge"
      class="mt-4 p-2 -mx-2 flex"
    >
      <a
        :href="addUrl"
        rel="nofollow noreferrer"
        class="inline-flex rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
        :data-testid="device === 'ios' ? 'wallet-add-apple' : 'wallet-add-google'"
      >
        <img
          :src="badge.src"
          :alt="t(device === 'ios' ? 'crewWallet.badge.apple' : 'crewWallet.badge.google')"
          :width="badgeWidth"
          :height="WALLET_BADGE_HEIGHT"
          class="block h-12 w-auto max-w-none"
        >
      </a>
    </div>

    <!-- Escritorio con alguna URL: QR de esta misma página -->
    <div
      v-else-if="showQrBlock"
      class="mt-4"
    >
      <p class="text-[15px] text-ink leading-relaxed">
        {{ t('crewWallet.desktopBody') }}
      </p>
      <svg
        v-if="qr"
        data-testid="wallet-qr"
        role="img"
        :aria-label="t('crewWallet.qrAlt')"
        :viewBox="`0 0 ${qr.size} ${qr.size}`"
        width="200"
        height="200"
        shape-rendering="crispEdges"
        class="mt-3 block text-ink bg-bg-3"
      >
        <rect
          v-for="(r, i) in qr.runs"
          :key="i"
          :x="r.x"
          :y="r.y"
          :width="r.w"
          height="1"
          fill="currentColor"
        />
      </svg>
    </div>

    <!-- Sin URL de su plataforma -->
    <p
      v-else
      data-testid="wallet-platform-soon"
      class="mt-3 text-[15px] text-ink leading-relaxed"
    >
      {{ t(soonKey) }}
    </p>

    <p
      v-if="device === 'android'"
      data-testid="wallet-android-note"
      class="mt-3 text-[13px] text-ink-2 leading-relaxed"
    >
      {{ t('crewWallet.androidNote') }}
    </p>

    <RouterLink
      data-testid="wallet-agenda"
      :to="agendaLink"
      :class="[
        addUrl ? `${BTN_SECONDARY_BASE} ${BTN_SECONDARY_SIZE}` : BTN_PRIMARY_CLASS,
        'mt-4 justify-center no-underline',
      ]"
    >
      {{ t('crewWallet.viewAgenda') }}
    </RouterLink>
  </section>
</template>
