<template>
  <div
    :class="[
      'flex items-center justify-between gap-2 border',
      compact ? 'p-2' : 'p-3',
      active ? 'border-acid-green bg-acid-green/5' : 'border-white/5',
    ]"
  >
    <div class="flex min-w-0 items-center gap-2">
      <span :class="['shrink-0 font-mono opacity-50', compact ? 'text-[10px]' : 'text-xs']">{{
        time
      }}</span>
      <span :class="['truncate font-bold uppercase', compact ? 'text-[10px]' : 'text-xs']">{{
        label
      }}</span>
    </div>
    <span
      :class="[
        'shrink-0 whitespace-nowrap border font-bold uppercase tracking-tight',
        compact ? 'px-1.5 py-0.5 text-[8px]' : 'px-2 py-0.5 text-[9px]',
        tone === 'sent'
          ? 'bg-acid-green text-black border-acid-green'
          : tone === 'changed'
            ? 'border-acid-green text-acid-green'
            : 'border-white/20 opacity-50',
      ]"
    >
      {{ status }}
    </span>
  </div>
</template>

<script setup lang="ts">
withDefaults(
  defineProps<{
    time: string
    label: string
    status: string
    /** sent: lime fill · changed: lime outline (an edit was re-sent) · scheduled: dim outline */
    tone?: 'sent' | 'changed' | 'scheduled'
    active?: boolean
    compact?: boolean
  }>(),
  { tone: 'scheduled', active: false, compact: false }
)
</script>
