<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { DateTime } from 'luxon'
import ActivityProposalRow from './ActivityProposalRow.vue'
import type { ActivityProposal } from '@/composables/useActivityProposals'
import { groupProposalsByDay } from '@/utils/activityProposals'

/** Propuestas ordenadas por `scheduled_at` y agrupadas por día local (fase 2b §4.2.4). */
const props = withDefaults(
  defineProps<{ items: ActivityProposal[]; busy?: Set<string>; zoneFallback?: string }>(),
  { busy: () => new Set<string>(), zoneFallback: 'UTC' }
)
const emit = defineEmits<{
  accept: [proposal: ActivityProposal]
  edit: [proposal: ActivityProposal]
  reject: [proposal: ActivityProposal]
}>()

const { locale } = useI18n()

const groups = computed(() =>
  groupProposalsByDay(props.items, props.zoneFallback).map((g) => {
    const dt = DateTime.fromISO(g.day, { zone: g.zone }).setLocale(
      locale.value === 'es' ? 'es-ES' : 'en-GB'
    )
    return { ...g, label: dt.isValid ? dt.toFormat('cccc d LLLL') : '' }
  })
)
</script>

<template>
  <div
    class="flex flex-col gap-3"
    data-test="activity-proposals-list"
  >
    <section
      v-for="g in groups"
      :key="g.day"
      data-test="activity-proposals-day"
    >
      <h4 class="font-time tnum text-[13px] font-bold text-ink-2 first-letter:uppercase">
        {{ g.label }}
      </h4>
      <ul class="flex flex-col divide-y divide-line">
        <ActivityProposalRow
          v-for="p in g.items"
          :key="p.uuid"
          :proposal="p"
          :busy="busy.has(p.uuid)"
          :zone-fallback="zoneFallback"
          @accept="emit('accept', p)"
          @edit="emit('edit', p)"
          @reject="emit('reject', p)"
        />
      </ul>
    </section>
  </div>
</template>
