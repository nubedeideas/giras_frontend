<script setup lang="ts">
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import AdminSidebar from '@/components/admin/AdminSidebar.vue'
import AdminMobileBar from '@/components/admin/AdminMobileBar.vue'
import ToursTab from '@/components/admin/tours/ToursTab.vue'
import PlansTab from '@/components/admin/PlansTab.vue'
import CustomPoolsTab from '@/components/admin/CustomPoolsTab.vue'
import BillingTab from '@/components/admin/billing/BillingTab.vue'
import CostsTab from '@/components/admin/costs/CostsTab.vue'
import PaymentProvidersTab from '@/components/admin/PaymentProvidersTab.vue'
import UsageTab from '@/components/admin/usage/UsageTab.vue'
import UsersTab from '@/components/admin/users/UsersTab.vue'
import AllowlistTab from '@/components/admin/AllowlistTab.vue'
import FeaturesTab from '@/components/admin/features/FeaturesTab.vue'
import { useNoIndex } from '@/composables/usePageMeta'
import { resolveAdminTab, type AdminTab } from '@/utils/adminTabs'

useNoIndex()

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const resolved = computed(() => resolveAdminTab(route.query.tab))
const activeTab = computed<AdminTab>(() => resolved.value.tab)

// Alias de enlaces antiguos (`?tab=subscriptions` → `tours`): se reescribe la URL sin entrada
// nueva en el historial y conservando el resto de la query.
watch(
  resolved,
  ({ tab, redirect }) => {
    if (redirect) router.replace({ path: '/admin', query: { ...route.query, tab } })
  },
  { immediate: true }
)

function selectTab(tab: AdminTab) {
  if (tab === activeTab.value) return
  router.replace({ path: '/admin', query: { tab } })
}

/**
 * `?tour=` lo leen varias pestañas: Giras activas (gira abierta), Logs de uso (filtro de envíos) y
 * Costes (enlace "N discrepancias abiertas" de Informes). A Costes solo le llega con `tab=costs`.
 */
const costsTour = computed(() =>
  activeTab.value === 'costs' && typeof route.query.tour === 'string' && route.query.tour
    ? route.query.tour
    : null
)
/** Discrepancias desplegadas: llega `?tour=` o `?section=discrepancies` (aviso del inbox). */
const openDiscrepancies = computed(
  () => !!costsTour.value || route.query.section === 'discrepancies'
)

/** Quita `tour` de Costes conservando el periodo (`month` o `from`/`to`). */
function clearCostsTour() {
  const query: Record<string, string> = { tab: 'costs', section: 'discrepancies' }
  for (const key of ['month', 'from', 'to']) {
    const value = route.query[key]
    if (typeof value === 'string' && value) query[key] = value
  }
  router.replace({ path: '/admin', query })
}

async function signOut() {
  await auth.logout()
  router.push('/login')
}
</script>

<template>
  <!-- Mismo marco que AppLayout: negro exterior y tarjeta papel con borde lima (.app-frame). -->
  <div
    class="h-viewport bg-black lg:p-6 xl:p-8 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
    data-test="admin-root"
  >
    <div
      class="app-frame flex flex-col lg:flex-row h-full overflow-hidden bg-bg lg:max-w-[1800px] lg:mx-auto lg:rounded-3xl"
      data-testid="admin-frame"
    >
      <AdminSidebar
        :active="activeTab"
        @select="selectTab"
        @sign-out="signOut"
      />
      <AdminMobileBar
        :active="activeTab"
        @select="selectTab"
        @sign-out="signOut"
      />

      <main
        class="flex-1 min-h-0 min-w-0 overflow-hidden"
        data-testid="admin-content"
      >
        <ToursTab v-if="activeTab === 'tours'" />
        <UsersTab v-else-if="activeTab === 'users'" />
        <BillingTab v-else-if="activeTab === 'payments'" />
        <CostsTab
          v-else-if="activeTab === 'costs'"
          :tour="costsTour"
          :open-discrepancies="openDiscrepancies"
          @clear-tour="clearCostsTour"
        />
        <UsageTab v-else-if="activeTab === 'usage'" />
        <PlansTab v-else-if="activeTab === 'plans'" />
        <CustomPoolsTab v-else-if="activeTab === 'pools'" />
        <PaymentProvidersTab v-else-if="activeTab === 'providers'" />
        <AllowlistTab v-else-if="activeTab === 'allowlist'" />
        <FeaturesTab v-else-if="activeTab === 'features'" />
      </main>
    </div>
  </div>
</template>
