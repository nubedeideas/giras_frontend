<script setup lang="ts">
import { onMounted, ref, computed, watch } from 'vue'
import { RouterView, useRoute } from 'vue-router'
import AppSidebar from '@/components/AppSidebar.vue'
import MobileNav from '@/components/MobileNav.vue'
import SubscriptionUsageBanner from '@/components/SubscriptionUsageBanner.vue'
import DashboardHeader from '@/components/DashboardHeader.vue'
import StaffTourBanner from '@/components/StaffTourBanner.vue'
import OnboardingWizard from '@/components/onboarding/OnboardingWizard.vue'
import PlanIntentHost from '@/components/billing/PlanIntentHost.vue'
import { useToursStore } from '@/stores/tours'
import { useAuthStore } from '@/stores/auth'
import { useUIState } from '@/composables/useUIState'
import { useUIStore } from '@/stores/ui'
import { useNoIndex } from '@/composables/usePageMeta'
import { useInboxPolling } from '@/composables/useInboxPolling'
import { takeOnboardingResume } from '@/utils/googleOAuth'
import { clearPlanIntent, peekPlanIntent } from '@/utils/planIntent'

useNoIndex()
const route = useRoute()
// Contador del inbox: un único polling para toda la app autenticada.
useInboxPolling()

const {
  openSettings,
  wizardOpen,
  wizardDismissed,
  wizardResume,
  openWizard,
  closeWizard,
  dismissWizard,
} = useUIState()
const toursStore = useToursStore()
const authStore = useAuthStore()
// El store aún aplica data-theme a <html>, pero ya no hay CSS asociado (Paleta B, tema único).
useUIStore()

const toursLoaded = ref(false)

// Auto-show only when: tours loaded successfully, user is real (not demo), and has no tours yet
const autoShowWizard = computed(
  () =>
    toursLoaded.value &&
    authStore.isLoggedIn &&
    !authStore.isDemoMode &&
    toursStore.error === null &&
    toursStore.tours.length === 0 &&
    !wizardDismissed.value,
)

const showWizard = computed(() => autoShowWizard.value || wizardOpen.value)

// El asistente que sale solo (0 giras) depende de `tours.length === 0`: al crear la gira en el
// primer paso dejaría de cumplirse y se desmontaría a mitad. Se fija como abierto para que llegue
// a `complete` (y desde ahí, con intención de plan, al modal de planes). Si ya está abierto (vuelta
// del OAuth con su paso y gira), no se toca.
watch(autoShowWizard, (show) => {
  if (show && !wizardOpen.value) openWizard()
})

const planIntentHost = ref<InstanceType<typeof PlanIntentHost> | null>(null)

function onOnboardingComplete(tourId: number | null) {
  closeWizard()
  if (tourId === null) return
  toursStore.setActiveTour(tourId)
  // F7: plan elegido en la landing → «Elegir plan» para la gira recién creada.
  const tour = toursStore.tours.find((t) => t.id === tourId)
  if (tour && peekPlanIntent()) planIntentHost.value?.openForTour(tour.uuid)
}

function onWizardClose() {
  dismissWizard()
  // Descartar sin gira: la intención de plan ya no tiene gira a la que ir. Con gira (X en Equipo
  // o Agenda), se conserva y PlanIntentHost abre el modal al desaparecer el asistente.
  if (toursStore.tours.length === 0) clearPlanIntent()
}

onMounted(async () => {
  await toursStore.loadTours()
  toursLoaded.value = true
  // Vuelta de Google tras conectar Calendar o Contactos desde el asistente: mismo paso y gira.
  const resume = authStore.isDemoMode ? null : takeOnboardingResume()
  // La gira se resuelve por uuid: el id sintético del store depende del orden de `GET /tours/`
  // y tras la recarga del OAuth el número guardado podría ser otra gira.
  if (resume) {
    const tour = resume.tourUuid
      ? toursStore.tours.find((tr) => tr.uuid === resume.tourUuid)
      : undefined
    openWizard({ step: resume.step, tourId: tour?.id ?? null })
  }
})
</script>

<template>
  <!-- Marco exterior negro (escritorio); la tarjeta papel lleva el borde lima con brillo
       (.app-frame). El overflow-hidden va en la tarjeta para no cortar el halo. -->
  <div class="h-viewport bg-black lg:p-6 xl:p-8">
    <div class="app-frame flex h-full overflow-hidden bg-bg lg:max-w-[1800px] lg:mx-auto lg:rounded-3xl">
      <AppSidebar @open-settings="openSettings('general')" />

      <div class="flex-1 overflow-hidden flex flex-col">
        <DashboardHeader />
        <StaffTourBanner />
        <!-- En /home el dashboard ya enseña el aviso de cupo; en la vuelta del pago el cupo
             del plan anterior confundiría -->
        <SubscriptionUsageBanner v-if="route.name !== 'home' && route.name !== 'billing-return'" />
        <!-- Móvil: hueco para la pastilla flotante de la MobileNav (alto + margen inferior, que
             ya cuenta el inset de la barra de inicio, + aire) y los insets laterales en
             horizontal; el gutter propio de cada vista va encima. -->
        <div
          class="flex-1 overflow-hidden pb-[var(--mobile-nav-clearance)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)] lg:p-0"
          data-test="app-content"
        >
          <RouterView />
        </div>
      </div>

      <MobileNav />

      <OnboardingWizard
        v-if="showWizard"
        :initial-step="wizardResume?.step"
        :initial-tour-id="wizardResume?.tourId ?? null"
        @complete="onOnboardingComplete"
        @close="onWizardClose"
      />

      <PlanIntentHost
        ref="planIntentHost"
        :tours-loaded="toursLoaded"
        :wizard-visible="showWizard"
      />
    </div>
  </div>
</template>
