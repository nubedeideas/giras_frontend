<script setup lang="ts">
import { Translation as I18nT, useI18n } from 'vue-i18n'

defineOptions({ name: 'WhatsappDaySheetCard' })

// Mensaje estático del day sheet por WhatsApp (spec 2026-12-22-contenidos-web §4.4.5): copia del
// cuerpo de la plantilla `giras_v2_day_sheet` (backend, _whatsapp_templates_v2.py, «4.16 Day
// Sheet») con datos de ejemplo, el pie fijo «Giras Pro» y sus dos botones («Confirmar» y la URL
// «Ver Day Sheet»). La fecha va en DD/MM/AAAA, como la manda el motor, y el resumen es una línea
// como la que redacta la IA. Mismo día que day-sheet-mockup.vue (vie 4/12, Barcelona). Textos en
// `featurePages.daySheet.whatsapp` (bloque content). Los botones son decorativos.
const { t } = useI18n()

const base = 'featurePages.daySheet.whatsapp'
</script>

<template>
  <div
    class="w-full max-w-md overflow-hidden rounded-2xl border border-white/10 bg-[#0b141a] shadow-[0_40px_100px_rgba(0,0,0,0.6)]"
    data-testid="whatsapp-day-sheet-card"
  >
    <div class="flex items-center gap-3 bg-[#075e54] px-4 py-3">
      <div
        class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/20"
      >
        <img
          src="/assets/giras_icon.svg"
          alt=""
          class="h-6 w-6"
        >
      </div>
      <p class="text-sm font-bold tracking-tight text-white">
        {{ t(`${base}.sender`) }}
      </p>
    </div>

    <div class="p-3 sm:p-4">
      <div
        class="w-full overflow-hidden rounded-2xl rounded-tl-none bg-[#dcf8c6] text-black shadow-lg sm:w-[94%]"
      >
        <div class="space-y-3 p-4 text-sm leading-snug">
          <p class="font-bold">
            <span aria-hidden="true">📋</span>
            <I18nT
              :keypath="`${base}.title`"
              tag="span"
            >
              <template #tour>
                {{ t(`${base}.tour`) }}
              </template>
            </I18nT>
          </p>
          <I18nT
            :keypath="`${base}.greeting`"
            tag="p"
          >
            <template #date>
              <span class="font-time tnum">{{ t(`${base}.date`) }}</span>
            </template>
          </I18nT>
          <I18nT
            :keypath="`${base}.teaser`"
            tag="p"
          >
            <template #flight>
              <span class="font-time tnum">11:35H</span>
            </template>
            <template #soundcheck>
              <span class="font-time tnum">16:15H</span>
            </template>
            <template #show>
              <span class="font-time tnum">21:30H</span>
            </template>
          </I18nT>
          <p>{{ t(`${base}.closing`) }}</p>
          <p class="text-xs text-black/60">
            {{ t(`${base}.footer`) }}
          </p>
        </div>
        <div
          class="grid grid-cols-1 divide-y divide-black/10 border-t border-black/10 text-center text-sm font-bold text-[#01628d]"
        >
          <span
            class="py-2.5"
            data-testid="whatsapp-day-sheet-confirm"
          >{{ t(`${base}.confirm`) }}</span>
          <span
            class="py-2.5"
            data-testid="whatsapp-day-sheet-open"
          >{{ t(`${base}.daySheet`) }}</span>
        </div>
      </div>
    </div>
  </div>
</template>
