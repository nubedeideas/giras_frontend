<template>
  <div>
    <div
      :class="[
        'flex items-center justify-between border-b border-white/10',
        compact ? 'mb-2 pb-2' : 'mb-4 pb-3',
      ]"
    >
      <span
        :class="[
          'font-bold uppercase tracking-widest text-acid-green',
          compact ? 'text-[8px]' : 'text-[9px]',
        ]"
      >{{ t('landing.hero.trafficControl.title') }}</span>
      <span
        :class="['font-mono uppercase opacity-50', compact ? 'text-[7px]' : 'text-[9px]']"
        data-testid="traffic-clock"
      >{{ timeString ?? t('landing.hero.trafficControl.clockPlaceholder') }}</span>
    </div>
    <div :class="compact ? 'space-y-1.5' : 'space-y-3'">
      <ScheduleItem
        v-for="item in items"
        :key="item.id"
        :time="item.time"
        :label="t(`landing.hero.trafficControl.items.${item.id}.label`)"
        :status="t(`landing.hero.trafficControl.items.${item.id}.status`)"
        :tone="item.tone"
        :active="item.active"
        :compact="compact"
      />
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref, onMounted, onUnmounted } from 'vue'
import { useI18n } from 'vue-i18n'
import ScheduleItem from './schedule-item.vue'

const { t, locale } = useI18n()

withDefaults(defineProps<{ compact?: boolean }>(), { compact: false })

// Mismo día que el mockup de WhatsApp: salida 08:00, vuelo 11:35, prueba movida a 16:15, show 21:30.
const items = [
  { id: 'departure', time: '08:00', tone: 'sent', active: false },
  { id: 'flight', time: '11:35', tone: 'sent', active: false },
  { id: 'soundcheck', time: '16:15', tone: 'changed', active: true },
  { id: 'show', time: '21:30', tone: 'scheduled', active: false },
] as const

// Sin hora en el prerender (ni en el primer render del cliente, para hidratar igual): el HTML
// estático llevaba la hora del build. Se pone al montar, en 24 h y en el idioma de la interfaz.
const timeString = ref<string | null>(null)
let timer: ReturnType<typeof setInterval>

function tick() {
  timeString.value = new Intl.DateTimeFormat(locale.value, {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).format(new Date())
}

onMounted(() => {
  tick()
  timer = setInterval(tick, 1000)
})

onUnmounted(() => clearInterval(timer))
</script>
