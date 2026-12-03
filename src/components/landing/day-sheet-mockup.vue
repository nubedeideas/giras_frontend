<template>
  <!-- Mockup estático de la vista Day sheet (DaySheetView): mismo día que el mockup de WhatsApp
       y la tarjeta de la agenda. Claro, como la tarjeta de la agenda, con la cabecera oscura. -->
  <div
    class="w-full overflow-hidden rounded-[2rem] border-[8px] border-white/10 bg-[#f5f5f0] text-[#111] shadow-[0_40px_100px_rgba(0,0,0,0.6)]"
  >
    <div class="space-y-2 p-2.5">
      <!-- Cabecera oscura -->
      <div class="rounded-[0.9rem] bg-[#111] p-3 text-white">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[9px] font-bold uppercase tracking-[0.12em] text-acid-green">
            {{ t('landing.showcase.daySheetCard.brand') }}
          </span>
          <img
            src="/assets/giras_icon.svg"
            alt=""
            class="h-4 w-auto shrink-0"
          >
        </div>
        <div class="mt-1.5 text-[10px] text-white/60">
          {{ t('landing.showcase.daySheetCard.greeting') }}
        </div>
        <div class="text-[15px] font-bold leading-tight">
          {{ t('landing.showcase.daySheetCard.tour') }}
        </div>
        <div class="mt-0.5 font-time tnum text-[10px] text-white/70">
          {{ t('landing.showcase.daySheetCard.date') }}
        </div>
      </div>

      <!-- Horas clave -->
      <div class="grid grid-cols-3 gap-1.5">
        <div
          v-for="key in keyTimes"
          :key="key.id"
          class="rounded-lg border border-[#e2e2dc] bg-white px-2 py-1.5"
        >
          <div class="text-[8px] font-bold uppercase tracking-wider text-[#54545a]">
            {{ t(`landing.showcase.daySheetCard.keys.${key.id}`) }}
          </div>
          <div class="font-time tnum text-[14px] font-bold leading-tight">
            {{ key.time }}
          </div>
        </div>
      </div>

      <!-- Agenda -->
      <div>
        <div class="mb-1 text-[8px] font-bold uppercase tracking-wider text-[#54545a]">
          {{ t('landing.showcase.daySheetCard.scheduleTitle') }}
        </div>
        <div class="space-y-1">
          <template
            v-for="item in agenda"
            :key="item.id"
          >
            <div
              class="flex items-center gap-2 rounded-lg border border-[#e2e2dc] bg-white px-2 py-1 text-[10px]"
            >
              <span
                class="h-1.5 w-1.5 shrink-0 rounded-full"
                :style="{ backgroundColor: item.color }"
              />
              <span class="font-time tnum text-[9px] text-[#6e6e74]">{{ item.time }}</span>
              <span class="truncate font-bold">
                {{ t(`landing.showcase.calendarCard.items.${item.id}`) }}
              </span>
            </div>
            <div
              v-if="item.id === 'checkin'"
              class="ml-5 inline-flex rounded-full bg-[#f4fadb] px-2 py-0.5 text-[9px] font-bold text-[#4a5e00]"
            >
              {{ t('landing.showcase.daySheetCard.transfer') }}
            </div>
          </template>
        </div>
      </div>

      <!-- Contactos -->
      <div>
        <div class="mb-1 text-[8px] font-bold uppercase tracking-wider text-[#54545a]">
          {{ t('landing.showcase.daySheetCard.contactsTitle') }}
        </div>
        <div class="flex items-center gap-2 rounded-lg border border-[#e2e2dc] bg-white px-2 py-1.5">
          <div class="min-w-0 flex-1">
            <div class="truncate text-[10px] font-bold">
              {{ t('landing.showcase.daySheetCard.contactName') }}
            </div>
            <div class="truncate text-[9px] text-[#54545a]">
              {{ t('landing.showcase.daySheetCard.contactRole') }}
            </div>
          </div>
          <span
            class="shrink-0 rounded-md border border-[#cfcfc8] px-1.5 py-1 text-[9px] font-bold"
          >{{ t('landing.showcase.daySheetCard.call') }}</span>
          <span
            class="shrink-0 rounded-md bg-[#128c4a] px-1.5 py-1 text-[9px] font-bold text-white"
          >{{ t('landing.showcase.daySheetCard.whatsapp') }}</span>
        </div>
      </div>
    </div>

    <!-- Barra inferior -->
    <div class="grid grid-cols-2 border-t border-[#e2e2dc] bg-white text-center text-[10px]">
      <span class="border-b-2 border-[#4a5e00] py-2 font-bold">
        {{ t('landing.showcase.daySheetCard.navSchedule') }}
      </span>
      <span class="border-b-2 border-transparent py-2 text-[#54545a]">
        {{ t('landing.showcase.daySheetCard.navContacts') }}
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineOptions({ name: 'DaySheetMockup' })

const { t } = useI18n()

// Horas fijas de ejemplo (las mismas del mockup de WhatsApp y de la agenda): no se traducen.
const keyTimes = [
  { id: 'departure', time: '08:00' },
  { id: 'flight', time: '11:35' },
  { id: 'show', time: '21:30' },
] as const

const agenda = [
  { id: 'departure', time: '08:00', color: '#6e6e74' },
  { id: 'flight', time: '11:35', color: '#1d4ed8' },
  { id: 'checkin', time: '15:00', color: '#b45309' },
  { id: 'soundcheck', time: '16:15', color: '#7e22ce' },
  { id: 'show', time: '21:30', color: '#d4f25a' },
] as const
</script>
