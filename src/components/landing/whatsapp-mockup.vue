<template>
  <div
    class="glass relative aspect-[9/18.5] w-full overflow-hidden rounded-[2.5rem] border-[10px] border-white/10 p-4"
  >
    <div class="-mx-4 -mt-4 mb-3 flex items-center gap-3 rounded-t-[1.8rem] bg-[#075e54] p-4">
      <div
        class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/20"
      >
        <img
          src="/assets/giras_icon.svg"
          alt=""
          class="h-6 w-6"
        >
      </div>
      <div>
        <div class="text-[11px] font-bold tracking-tight text-white">
          {{ t('landing.hero.whatsapp.name') }}
        </div>
        <div class="flex items-center gap-1 text-[9px] text-acid-green">
          <span class="h-1.5 w-1.5 animate-pulse rounded-full bg-acid-green" />
          {{ t('landing.hero.whatsapp.online') }}
        </div>
      </div>
    </div>
    <div class="space-y-2.5 px-1">
      <!-- Burbuja 1: day sheet -->
      <div
        class="w-[92%] overflow-hidden rounded-2xl rounded-tl-none bg-[#dcf8c6] text-[11px] text-black shadow-lg"
      >
        <div class="p-3 pb-2">
          <div class="flex items-center gap-1.5 text-[9px] font-bold uppercase">
            <span>📋</span> {{ t('landing.hero.whatsapp.daySheetTitle') }}
          </div>
          <div class="mb-2 text-[9px] opacity-70">
            {{ t('landing.hero.whatsapp.tour') }}
          </div>
          <div class="mb-2 grid grid-cols-3 gap-1">
            <div
              v-for="key in keyTimes"
              :key="key.id"
              class="rounded bg-white/70 p-1.5"
            >
              <div class="text-[9px] uppercase opacity-80">
                {{ t(`landing.hero.whatsapp.keys.${key.id}`) }}
              </div>
              <div class="font-time tnum text-[13px] font-bold leading-tight">
                {{ key.time }}
              </div>
            </div>
          </div>
          <p class="text-[10px] leading-snug opacity-80">
            {{ t('landing.hero.whatsapp.daySheetLine') }}
          </p>
        </div>
        <div class="border-t border-black/10 py-1.5 text-center text-[10px] font-bold text-[#027eb5]">
          {{ t('landing.hero.whatsapp.cta') }}
        </div>
      </div>

      <!-- Burbuja 2: cambio urgente -->
      <div
        class="w-[92%] overflow-hidden rounded-2xl rounded-tl-none bg-[#dcf8c6] text-[11px] text-black shadow-lg"
      >
        <div class="p-3 pb-2">
          <div class="mb-1 flex items-center gap-1.5 text-[9px] font-bold uppercase text-red-600">
            <span>🚨</span> {{ t('landing.hero.whatsapp.urgentTitle') }}
          </div>
          <p class="leading-snug opacity-80">
            {{ t('landing.hero.whatsapp.urgentBody') }} <b class="font-time tnum">16:15</b>.
          </p>
        </div>
        <div class="border-t border-black/10 py-1.5 text-center text-[10px] font-bold text-[#027eb5]">
          {{ t('landing.hero.whatsapp.quickReply') }}
        </div>
      </div>

      <!-- Burbuja 3: respuesta del crew -->
      <div
        class="ml-auto w-[60%] rounded-2xl rounded-tr-none bg-white px-3 py-2 text-[11px] text-black shadow-lg"
      >
        <p>{{ t('landing.hero.whatsapp.reply') }}</p>
        <div class="flex items-center justify-end gap-1 text-[9px] opacity-80">
          <span class="font-time tnum">22:41</span>
          <span
            class="tracking-[-0.35em] text-[#53bdeb]"
            aria-hidden="true"
          >✓✓</span>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { useI18n } from 'vue-i18n'

defineOptions({ name: 'WhatsappMockup' })

const { t } = useI18n()

// Horas fijas de ejemplo: no se traducen.
const keyTimes = [
  { id: 'departure', time: '08:00' },
  { id: 'flight', time: '11:35' },
  { id: 'show', time: '21:30' },
] as const
</script>
