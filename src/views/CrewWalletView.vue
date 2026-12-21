<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useHead } from '@unhead/vue'
import { useNoIndex } from '@/composables/usePageMeta'
import {
  CrewPortalError,
  getWalletMode,
  type CrewErrorCode,
  type WalletMode,
  type WalletPassLinks,
} from '@/composables/useCrewPortal'
import CrewHeader from '@/components/crew/CrewHeader.vue'
import CrewWalletPass from '@/components/crew/CrewWalletPass.vue'
import { detectWalletDevice, type WalletDevice } from '@/wallet/device'
import { BTN_PRIMARY_CLASS } from '@/components/ui/btnClasses'

/**
 * Enlace de Wallet `/w/:token` (plantillas v2, §4.1), público y sin sesión como el portal del
 * crew. Pregunta el modo al backend: `agenda` abre el portal con el aviso de «pronto»;
 * `placeholder` enseña «Muy pronto» con un botón a la agenda; `pass` con alguna URL de descarga
 * (W5, B-2) pinta `CrewWalletPass` según el dispositivo, y sin URLs (o con un backend anterior a
 * B-2) se queda en «Muy pronto». Errores 404/410/429 con los mismos textos que el portal.
 */
const route = useRoute()
const router = useRouter()
const { t } = useI18n()

const token = computed(() => String(route.params.token ?? ''))
const mode = ref<WalletMode | null>(null)
const passLinks = ref<WalletPassLinks | null>(null)
/** Se calcula en `onMounted` (vite-ssg no admite `navigator` fuera de ahí). */
const device = ref<WalletDevice>('desktop')
/**
 * La descarga del pase falló (W2/W3: plataforma sin configurar o error de Apple/Google) y el
 * backend redirigió a `/w/<token>?wallet=unavailable`. Se avisa una vez y se quita el parámetro.
 */
const downloadFailed = ref(false)
const loading = ref(false)
const error = ref<CrewErrorCode | null>(null)

useNoIndex()
useHead({
  title: computed(() => {
    if (!mode.value) return t('crewWallet.loading')
    return showPass.value ? t('crewWallet.passTitle') : t('crewWallet.soonTitle')
  }),
  // El token va en la URL: ninguna petición a terceros debe llevarlo de Referer.
  meta: [{ name: 'referrer', content: 'no-referrer' }],
})

/** Modo `pass` con alguna URL de descarga: el pase. Si no, «Muy pronto». */
const showPass = computed(
  () =>
    mode.value === 'pass' && !!(passLinks.value?.apple_url || passLinks.value?.google_url)
)

const agendaLink = computed(() => ({ name: 'crew-portal', params: { token: token.value } }))

let request = 0

async function load() {
  if (!token.value) {
    error.value = 'invalid'
    return
  }
  const req = ++request
  loading.value = true
  error.value = null
  try {
    const data = await getWalletMode(token.value)
    if (req !== request) return
    if (data.mode === 'agenda') {
      await router.replace({ ...agendaLink.value, query: { wallet: 'soon' } })
      return
    }
    passLinks.value = data.mode === 'pass' ? (data.pass ?? null) : null
    mode.value = data.mode
  } catch (e) {
    if (req !== request) return
    error.value = e instanceof CrewPortalError ? e.code : 'network'
  } finally {
    if (req === request) loading.value = false
  }
}

function consumeWalletQuery() {
  if (route.query?.wallet !== 'unavailable') return
  downloadFailed.value = true
  const query = { ...route.query }
  delete query.wallet
  // Sin el parámetro, recargar la página no vuelve a mostrar el aviso.
  router.replace({ name: route.name ?? 'crew-wallet', params: route.params, query, hash: route.hash })
}

onMounted(() => {
  device.value = detectWalletDevice(navigator.userAgent)
  consumeWalletQuery()
  load()
})
// La misma vista se reutiliza si cambia el token: el guard descarta la respuesta anterior.
watch(token, () => {
  mode.value = null
  passLinks.value = null
  load()
})
</script>

<template>
  <!-- Contenedor de scroll propio, como el portal (main.css bloquea el scroll de html/body). -->
  <div
    data-testid="wallet-scroll"
    class="h-viewport overflow-y-auto overscroll-contain bg-bg text-ink pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
  >
    <main
      class="max-w-md mx-auto px-4 pt-[calc(1.25rem+env(safe-area-inset-top))] pb-[calc(2.5rem+env(safe-area-inset-bottom))]"
    >
      <p
        v-if="downloadFailed"
        data-testid="wallet-download-failed"
        role="status"
        class="mb-4 text-[14px] bg-pending-bg text-pending-fg rounded px-3 py-2.5"
      >
        {{ t('crewWallet.downloadFailed') }}
      </p>

      <!-- Error -->
      <div
        v-if="error"
        data-testid="wallet-error"
        :data-code="error"
        class="mt-16 bg-bg-3 border border-line rounded-lg p-6 text-center"
      >
        <p class="text-[15px] font-semibold text-ink mb-2">
          {{ t('crewPortal.errorTitle') }}
        </p>
        <p class="text-[15px] text-ink-2 leading-relaxed">
          {{ t(`crewPortal.errors.${error}`) }}
        </p>
        <button
          v-if="error === 'network' || error === 'rate_limited'"
          type="button"
          data-testid="wallet-retry"
          :class="[BTN_PRIMARY_CLASS, 'mt-5 justify-center']"
          @click="load"
        >
          {{ t('crewPortal.retry') }}
        </button>
      </div>

      <!-- Pase (modo pass con alguna URL de descarga) -->
      <template v-else-if="mode && !loading && showPass && passLinks">
        <CrewHeader
          :brand="t('crewPortal.brand')"
          :image-url="null"
          greeting=""
          :title="t('crewWallet.passTitle')"
          date-line=""
        />
        <CrewWalletPass
          data-testid="wallet-pass"
          :data-device="device"
          :token="token"
          :links="passLinks"
          :device="device"
        />
      </template>

      <!-- «Muy pronto» (placeholder, y pass mientras no haya URLs de descarga) -->
      <template v-else-if="mode && !loading">
        <CrewHeader
          :brand="t('crewPortal.brand')"
          :image-url="null"
          greeting=""
          :title="t('crewWallet.soonTitle')"
          date-line=""
        />
        <section
          data-testid="wallet-soon"
          :data-mode="mode"
          class="bg-bg-3 border border-line rounded-lg p-5"
        >
          <p class="text-[15px] text-ink-2 leading-relaxed">
            {{ t('crewWallet.soonBody') }}
          </p>
          <RouterLink
            data-testid="wallet-agenda"
            :to="agendaLink"
            :class="[BTN_PRIMARY_CLASS, 'mt-4 justify-center no-underline']"
          >
            {{ t('crewWallet.viewAgenda') }}
          </RouterLink>
        </section>
      </template>

      <!-- Cargando (también mientras redirige a la agenda) -->
      <div
        v-else
        data-testid="wallet-loading"
        class="space-y-3"
        aria-busy="true"
      >
        <span class="sr-only">{{ t('crewWallet.loading') }}</span>
        <div class="h-24 rounded-lg bg-bg-4 animate-pulse motion-reduce:animate-none" />
        <div class="h-20 rounded-lg bg-bg-4 animate-pulse motion-reduce:animate-none" />
      </div>
    </main>
  </div>
</template>
