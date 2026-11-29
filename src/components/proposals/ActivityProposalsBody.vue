<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import ActivityProposalsList from './ActivityProposalsList.vue'
import ActivityProposalEditModal from './ActivityProposalEditModal.vue'
import type { ActivityProposal } from '@/composables/useActivityProposals'
import { useActivityProposalsStore } from '@/stores/activityProposals'

/**
 * Contenido común del bloque de «Hoy» y del panel de Mi Gira (fase 2b §4.2.4): ayuda, aviso de
 * error o de éxito de la última acción, lista y modal de edición. Las acciones van al store, que
 * quita la propuesta, añade la actividad al store de actividades y recarga ante un 409.
 */
withDefaults(defineProps<{ zoneFallback?: string }>(), {
  zoneFallback: 'UTC',
})

const { t } = useI18n()
const store = useActivityProposalsStore()

const editing = ref<ActivityProposal | null>(null)

async function onAccept(p: ActivityProposal) {
  if (store.busy.has(p.uuid)) return
  // El store deja el error traducido en `actionError`.
  await store.accept(p.uuid).catch(() => undefined)
}

function onEdit(p: ActivityProposal) {
  store.clearMessages()
  editing.value = p
}

function onReject(p: ActivityProposal) {
  if (store.busy.has(p.uuid)) return
  void store.reject(p.uuid)
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <p class="text-[13px] text-ink-2">
      {{ t('activityProposals.help') }}
    </p>

    <p
      v-if="store.actionError"
      role="alert"
      class="rounded-sm bg-failed-bg px-3 py-2 text-[14px] text-failed-fg"
      data-test="activity-proposals-action-error"
    >
      {{ store.actionError }}
    </p>
    <p
      v-else-if="store.lastCreated"
      role="status"
      class="rounded-sm bg-sent-bg px-3 py-2 text-[14px] text-sent-fg"
      data-test="activity-proposals-created"
    >
      {{ t('activityProposals.created', { title: store.lastCreated }) }}
    </p>

    <ActivityProposalsList
      v-if="store.items.length"
      :items="store.items"
      :busy="store.busy"
      :zone-fallback="zoneFallback"
      @accept="onAccept"
      @edit="onEdit"
      @reject="onReject"
    />

    <ActivityProposalEditModal
      :show="!!editing"
      :proposal="editing"
      :zone-fallback="zoneFallback"
      @close="editing = null"
    />
  </div>
</template>
