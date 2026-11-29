<script setup lang="ts">
import { computed, toRef } from 'vue'
import { useI18n } from 'vue-i18n'
import GlassBlock from '@/components/ui/GlassBlock.vue'
import ActivityProposalsBody from '@/components/proposals/ActivityProposalsBody.vue'
import { useAuthStore } from '@/stores/auth'
import { useProposalsBlock } from '@/composables/useProposalsBlock'
import { browserZone } from '@/utils/datetime'

/**
 * «Propuestas de Giras» en Mi Gira › Datos (fase 2b §4.2.4), encima de los datos de la gira. Solo
 * admins (rol que decide `TourView`), nunca en demo, y solo si hay algo que enseñar.
 */
const props = defineProps<{ tourUuid: string; isAdmin: boolean; timezone?: string | null }>()

const { t } = useI18n()
const auth = useAuthStore()

const enabled = computed(() => props.isAdmin && !auth.isDemoMode)
const zoneFallback = computed(() => props.timezone || browserZone())

const { visible, showLoading, showError, retry } = useProposalsBlock(
  toRef(props, 'tourUuid'),
  enabled
)
</script>

<template>
  <GlassBlock
    v-if="visible"
    :title="t('activityProposals.title')"
    data-testid="tour-proposals"
  >
    <div
      v-if="showLoading"
      class="flex flex-col gap-2.5"
      aria-busy="true"
      data-testid="tour-proposals-loading"
    >
      <div
        v-for="i in 2"
        :key="i"
        class="h-[44px] rounded-lg bg-bg-4 animate-pulse motion-reduce:animate-none"
      />
    </div>
    <div
      v-else-if="showError"
      class="flex flex-wrap items-center gap-3"
      role="alert"
      data-testid="tour-proposals-error"
    >
      <p class="flex-1 min-w-0 text-[15px] text-failed-fg">
        {{ t('activityProposals.loadError') }}
      </p>
      <button
        type="button"
        class="min-h-[44px] px-4 rounded-sm bg-bg-3 border border-line-2 text-ink text-[14px] font-medium cursor-pointer hover:bg-glass-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
        data-testid="tour-proposals-retry"
        @click="retry"
      >
        {{ t('activityProposals.retry') }}
      </button>
    </div>
    <ActivityProposalsBody
      v-else
      :zone-fallback="zoneFallback"
    />
  </GlassBlock>
</template>
