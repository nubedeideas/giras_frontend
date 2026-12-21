<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useRoute } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useAuthStore } from '@/stores/auth'
import { useUIState } from '@/composables/useUIState'
import { useIsMobile } from '@/composables/useIsMobile'
import InboxBell from '@/components/inbox/InboxBell.vue'
import InboxPanel from '@/components/inbox/InboxPanel.vue'
import TourSelect from '@/components/TourSelect.vue'
import TourMenuPanel from '@/components/TourMenuPanel.vue'
import CreateTourModal from '@/components/modals/CreateTourModal.vue'
import logoIcon from '@/assets/logo-icon.svg'
import { userInitials } from '@/utils/userInitials'
import { isStandalone } from '@/pwa/platform'

const route = useRoute()
const { t } = useI18n()
const auth = useAuthStore()
const { openSettings } = useUIState()
const { isMobile } = useIsMobile()

const TITLE_KEYS: Record<string, string> = {
  home: 'nav.home',
  events: 'nav.events',
  calendar: 'calendar.title',
  contacts: 'contacts.title',
  tour: 'nav.tourHub',
  'tour-import': 'importer.title',
  reports: 'reports.title',
  settings: 'settings.title',
  'billing-return': 'billingReturn.title',
}

const title = computed(() => t(TITLE_KEYS[route.name as string] ?? 'nav.home'))

// Selector de gira: el header abre TourMenuPanel anclado bajo el pill (escritorio)
// o como hoja inferior sobre el MobileNav (móvil).
const showTours = ref(false)
const toursAnchor = ref<{ top: number; left: number; bottom: number; width: number } | null>(null)

function toggleTours(rect: DOMRect) {
  if (!showTours.value) {
    toursAnchor.value = { top: rect.top, left: rect.left, bottom: rect.bottom, width: rect.width }
  }
  showTours.value = !showTours.value
}

// «+ Nueva gira» del panel: se cierra el panel y se abre el modal de alta.
const showCreateTour = ref(false)

function openCreateTour() {
  showTours.value = false
  showCreateTour.value = true
}

// Alta con cartel en la que el cartel no se pudo subir: la gira ya está creada y activa.
const posterWarning = ref(false)
let posterWarningTimer: ReturnType<typeof setTimeout> | null = null

function onTourCreated(_tour: unknown, posterFailed: boolean) {
  if (!posterFailed) return
  posterWarning.value = true
  if (posterWarningTimer) clearTimeout(posterWarningTimer)
  posterWarningTimer = setTimeout(() => {
    posterWarning.value = false
  }, 10000)
}

function dismissPosterWarning() {
  posterWarning.value = false
  if (posterWarningTimer) clearTimeout(posterWarningTimer)
}

onBeforeUnmount(() => {
  if (posterWarningTimer) clearTimeout(posterWarningTimer)
})

const initials = computed(() => userInitials(auth.user))

// PWA (spec 2026-12-21-pwa-spec §4.3): la app instalada no tiene barra del navegador ni
// pull-to-refresh fiable; botón Recargar en móvil, solo en standalone.
const standalone = ref(false)
onMounted(() => {
  standalone.value = isStandalone()
})

function reloadApp() {
  window.location.reload()
}
</script>

<template>
  <header
    class="flex-shrink-0 flex items-center justify-between gap-2 lg:gap-4 min-h-[56px] pt-[calc(0.5rem+env(safe-area-inset-top))] pb-2 pl-[max(1rem,env(safe-area-inset-left))] pr-[max(1rem,env(safe-area-inset-right))] lg:px-6 lg:pt-2 bg-bg-3 border-b border-line"
    data-test="app-header"
  >
    <!-- Móvil: a la izquierda solo el logo (flex-none) y el grupo de la derecha encoge (el nombre
         de la gira se corta con elipsis); en escritorio, el título ocupa el hueco (flex-1). -->
    <div class="flex items-center gap-2.5 flex-none lg:flex-1 lg:min-w-0">
      <!-- Desktop already shows the logo in AppSidebar — mobile-only here -->
      <img
        :src="logoIcon"
        alt="Giras"
        class="lg:hidden w-7 h-7 flex-shrink-0"
      >
      <!-- Móvil: sin nombre de sección visible (se cortaba junto al selector de gira; la pestaña
           activa ya la marca la MobileNav). Se queda para lectores de pantalla. -->
      <h1
        class="sr-only lg:not-sr-only text-[17px] font-bold text-ink tracking-[-0.3px] lg:truncate"
        data-test="header-title"
      >
        {{ title }}
      </h1>
    </div>

    <div class="flex items-center gap-1 lg:gap-2 min-w-0 lg:flex-shrink-0">
      <TourSelect
        :open="showTours"
        @toggle="toggleTours"
      />

      <button
        v-if="standalone"
        type="button"
        class="lg:hidden w-11 h-11 flex-shrink-0 flex items-center justify-center rounded-full bg-transparent border-none text-ink-2 cursor-pointer hover:text-ink hover:bg-glass-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
        :aria-label="t('pwa.reload')"
        :title="t('pwa.reload')"
        data-test="header-reload"
        @click="reloadApp"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M21 12a9 9 0 0 1-15.36 6.36L3 16" />
          <path d="M3 21v-5h5" />
          <path d="M3 12a9 9 0 0 1 15.36-6.36L21 8" />
          <path d="M21 3v5h-5" />
        </svg>
      </button>

      <!-- Sin inbox en modo demo: no hay sesión contra la API -->
      <InboxBell v-if="!auth.isDemoMode" />

      <!-- Panel Admin en móvil (solo superusuarios; en escritorio está en el sidebar) -->
      <RouterLink
        v-if="auth.user?.is_superuser"
        to="/admin"
        class="lg:hidden w-11 h-11 flex-shrink-0 flex items-center justify-center rounded-full text-ink-2 no-underline hover:text-ink hover:bg-glass-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
        :aria-label="t('header.openAdmin')"
        :title="t('nav.admin')"
        data-test="header-admin"
      >
        <svg
          width="20"
          height="20"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
          aria-hidden="true"
        >
          <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
        </svg>
      </RouterLink>

      <button
        type="button"
        class="w-11 h-11 lg:w-8 lg:h-8 flex-shrink-0 flex items-center justify-center rounded-full border-none bg-transparent cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
        :aria-label="t('header.openSettings')"
        :title="auth.user?.full_name"
        data-test="header-avatar"
        @click="openSettings('general')"
      >
        <span
          class="w-8 h-8 rounded-full overflow-hidden flex items-center justify-center bg-acid"
        >
          <img
            v-if="auth.user?.avatar"
            :src="auth.user.avatar"
            alt=""
            class="w-full h-full object-cover"
          >
          <span
            v-else
            class="text-[12px] font-bold text-ink"
          >{{ initials }}</span>
        </span>
      </button>
    </div>

    <InboxPanel v-if="!auth.isDemoMode" />

    <TourMenuPanel
      :show="showTours"
      :anchor="toursAnchor"
      :mobile="isMobile"
      align="end"
      @close="showTours = false"
      @create="openCreateTour"
    />

    <CreateTourModal
      :show="showCreateTour"
      @close="showCreateTour = false"
      @created="onTourCreated"
    />

    <div
      v-if="posterWarning"
      role="alert"
      class="fixed z-[60] top-[calc(64px+env(safe-area-inset-top))] right-[max(1rem,env(safe-area-inset-right))] left-[max(1rem,env(safe-area-inset-left))] sm:left-auto sm:max-w-sm flex items-start gap-2 rounded bg-pending-bg text-pending-fg border border-line px-3.5 py-3 shadow-[0_12px_32px_var(--shadow-md)]"
      data-test="tour-poster-warning"
    >
      <p class="flex-1 text-[14px] leading-snug">
        {{ t('tourForm.posterUploadAfterCreateError') }}
      </p>
      <button
        type="button"
        class="flex-shrink-0 w-11 h-11 lg:w-7 lg:h-7 -m-1.5 flex items-center justify-center rounded-sm bg-transparent border-none text-pending-fg cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
        :aria-label="t('common.close')"
        data-test="tour-poster-warning-close"
        @click="dismissPosterWarning"
      >
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.5"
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
    </div>
  </header>
</template>
