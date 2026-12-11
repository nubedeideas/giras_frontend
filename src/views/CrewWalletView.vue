<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useHead } from '@unhead/vue'
import { useNoIndex } from '@/composables/usePageMeta'
import {
  CrewPortalError,
  getWalletMode,
  type CrewErrorCode,
  type WalletMode,
} from '@/composables/useCrewPortal'
import CrewHeader from '@/components/crew/CrewHeader.vue'
import { BTN_PRIMARY_CLASS } from '@/components/ui/btnClasses'

/**
 * Enlace de Wallet `/w/:token` (plantillas v2, §4.1), público y sin sesión como el portal del
 * crew. Pregunta el modo al backend: `agenda` abre el portal con el aviso de «pronto»;
 * `placeholder` (y `pass`, mientras no existan pases) enseña «Muy pronto» con un botón a la
 * agenda. Errores 404/410/429 con los mismos textos que el portal.
 */
const route = useRoute()
const router = useRouter()
const { t } = useI18n()

const token = computed(() => String(route.params.token ?? ''))
const mode = ref<WalletMode | null>(null)
const loading = ref(false)
const error = ref<CrewErrorCode | null>(null)

useNoIndex()
useHead({
  title: computed(() => (mode.value ? t('crewWallet.soonTitle') : t('crewWallet.loading'))),
  // El token va en la URL: ninguna petición a terceros debe llevarlo de Referer.
  meta: [{ name: 'referrer', content: 'no-referrer' }],
})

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
    mode.value = data.mode
  } catch (e) {
    if (req !== request) return
    error.value = e instanceof CrewPortalError ? e.code : 'network'
  } finally {
    if (req === request) loading.value = false
  }
}

onMounted(load)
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

      <!-- «Muy pronto» (placeholder, y pass mientras no haya pases) -->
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
