<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import DashboardBlock from './DashboardBlock.vue'
import ActivityProposalsBody from '@/components/proposals/ActivityProposalsBody.vue'
import { useToursStore } from '@/stores/tours'
import { useAuthStore } from '@/stores/auth'
import { useProposalsBlock } from '@/composables/useProposalsBlock'
import { browserZone } from '@/utils/datetime'

/**
 * «Propuestas de Giras» en «Hoy» (fase 2b §4.2.4): traslados y check-ins deducidos de los vuelos,
 * pruebas y shows añadidos a mano. Solo admins de la gira, nunca en demo, y solo si hay algo que
 * enseñar (cargando, error o propuestas).
 */
const { t } = useI18n()
const tours = useToursStore()
const auth = useAuthStore()

const tourUuid = computed(() => tours.activeTour?.uuid ?? null)
const isAdmin = computed(() => !!tours.activeTour?.current_user_is_admin && !auth.isDemoMode)
const zoneFallback = computed(() => tours.activeTour?.timezone || browserZone())

const { store, visible, showLoading, showError, retry } = useProposalsBlock(tourUuid, isAdmin)
</script>

<template>
  <DashboardBlock
    v-if="visible"
    :title="t('activityProposals.title')"
    :count="store.items.length"
    :loading="showLoading"
    :skeleton-rows="2"
    :error="showError"
    :error-text="t('activityProposals.loadError')"
    data-testid="dashboard-proposals"
    @retry="retry"
  >
    <ActivityProposalsBody :zone-fallback="zoneFallback" />
  </DashboardBlock>
</template>
