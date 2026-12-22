<script setup lang="ts">
import { Translation as I18nT, useI18n } from 'vue-i18n'

defineOptions({ name: 'WhatsappReminderCard' })

// Aviso de WhatsApp estático de /tour-managers (spec 2026-12-22-contenidos-web §4.3.1): copia
// del cuerpo de la plantilla `giras_v2_traslado` (backend, _whatsapp_templates_v2.py, «4.3
// Traslado») con datos de ejemplo, el pie fijo «Giras Pro» y sus dos botones («Confirmar» y la
// URL «Ver Day Sheet»). Textos en `tmExtra.team.whatsapp` (bloque marketing). Si cambia la
// plantilla, cambia esto. Los botones son decorativos: no son enlaces ni botones reales. Los
// datos son los del día de day-sheet-mockup.vue (vie 4/12, Barcelona, Hotel Ritz → Palau,
// 25 min, antes de la prueba de sonido de las 16:15).
const { t } = useI18n()

const base = 'tmExtra.team.whatsapp.message'

// Líneas sin hora, en el orden de la plantilla ({{6}} a {{9}}).
const plainLines = [
  { id: 'distance', emoji: '🛣️' },
  { id: 'vehicle', emoji: '🚙' },
  { id: 'driver', emoji: '👤' },
  { id: 'route', emoji: '🗺️' },
] as const
</script>

<template>
  <div
    class="w-full max-w-md overflow-hidden rounded-2xl border border-white/10 bg-[#0b141a] shadow-[0_40px_100px_rgba(0,0,0,0.6)]"
    data-testid="whatsapp-reminder-card"
  >
    <!-- Cabecera del chat -->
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
        {{ t('tmExtra.team.whatsapp.sender') }}
      </p>
    </div>

    <div class="p-3 sm:p-4">
      <!-- Tarjeta de la plantilla: cuerpo, pie y botones -->
      <div
        class="w-full overflow-hidden rounded-2xl rounded-tl-none bg-[#dcf8c6] text-black shadow-lg sm:w-[94%]"
      >
        <div class="space-y-3 p-4 text-sm leading-snug">
          <p class="font-bold">
            <span aria-hidden="true">🚐</span> {{ t(`${base}.title`) }}
          </p>
          <I18nT
            :keypath="`${base}.greeting`"
            tag="p"
          >
            <template #tour>
              <b>{{ t(`${base}.tour`) }}</b>
            </template>
          </I18nT>
          <ul class="space-y-1">
            <li>
              <span aria-hidden="true">📋</span> {{ t(`${base}.activity`) }}
            </li>
            <li>
              <span aria-hidden="true">🕒</span>
              <I18nT
                :keypath="`${base}.pickup`"
                tag="span"
              >
                <template #when>
                  <span class="font-time tnum">{{ t(`${base}.pickupWhen`) }}</span>
                </template>
              </I18nT>
            </li>
            <li>
              <span aria-hidden="true">🏁</span>
              <I18nT
                :keypath="`${base}.destination`"
                tag="span"
              >
                <template #time>
                  <span class="font-time tnum">16:05</span>
                </template>
              </I18nT>
            </li>
            <li
              v-for="line in plainLines"
              :key="line.id"
            >
              <span aria-hidden="true">{{ line.emoji }}</span> {{ t(`${base}.${line.id}`) }}
            </li>
          </ul>
          <p>{{ t(`${base}.closing`) }}</p>
          <p class="text-xs text-black/60">
            {{ t('tmExtra.team.whatsapp.footer') }}
          </p>
        </div>
        <div
          class="grid grid-cols-1 divide-y divide-black/10 border-t border-black/10 text-center text-sm font-bold text-[#01628d]"
        >
          <span
            class="py-2.5"
            data-testid="whatsapp-reminder-confirm"
          >{{ t('tmExtra.team.whatsapp.confirm') }}</span>
          <span
            class="py-2.5"
            data-testid="whatsapp-reminder-day-sheet"
          >{{ t('tmExtra.team.whatsapp.daySheet') }}</span>
        </div>
      </div>
    </div>
  </div>
</template>
