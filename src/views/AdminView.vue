<script setup lang="ts">
import { computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useAuthStore } from '@/stores/auth'
import AdminSidebar from '@/components/admin/AdminSidebar.vue'
import AdminMobileBar from '@/components/admin/AdminMobileBar.vue'
import SubscriptionsTab from '@/components/admin/SubscriptionsTab.vue'
import PlansTab from '@/components/admin/PlansTab.vue'
import CustomPoolsTab from '@/components/admin/CustomPoolsTab.vue'
import PaymentsTab from '@/components/admin/PaymentsTab.vue'
import PaymentProvidersTab from '@/components/admin/PaymentProvidersTab.vue'
import UsageLogTab from '@/components/admin/UsageLogTab.vue'
import AllowlistTab from '@/components/admin/AllowlistTab.vue'
import TwilioCostsTab from '@/components/admin/TwilioCostsTab.vue'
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

/** `?tour=` solo lo usa Costes (enlace "N discrepancias abiertas" de Informes). */
const costsTour = computed(() =>
  typeof route.query.tour === 'string' && route.query.tour ? route.query.tour : null
)
/** Discrepancias desplegadas: llega `?tour=` o `?section=discrepancies` (aviso del inbox). */
const openDiscrepancies = computed(
  () => !!costsTour.value || route.query.section === 'discrepancies'
)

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
        <SubscriptionsTab v-if="activeTab === 'tours'" />
        <PaymentsTab v-else-if="activeTab === 'payments'" />
        <TwilioCostsTab
          v-else-if="activeTab === 'costs'"
          :tour="costsTour"
          :open-discrepancies="openDiscrepancies"
          @clear-tour="
            router.replace({ path: '/admin', query: { tab: 'costs', section: 'discrepancies' } })
          "
        />
        <UsageLogTab v-else-if="activeTab === 'usage'" />
        <PlansTab v-else-if="activeTab === 'plans'" />
        <CustomPoolsTab v-else-if="activeTab === 'pools'" />
        <PaymentProvidersTab v-else-if="activeTab === 'providers'" />
        <AllowlistTab v-else-if="activeTab === 'allowlist'" />
      </main>
    </div>
  </div>
</template>
