<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import ArtistAvatar from '@/components/admin/ArtistAvatar.vue'
import Pill from '@/components/ui/Pill.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import type { AdminUsageTourRow } from '@/composables/useAdminUsage'
import { formatTourDay } from '@/utils/adminTours'
import { totalFailed } from '@/utils/adminUsage'
import { formatMoney } from '@/utils/money'
import { adminTourBadge } from '@/utils/statusBadge'

/**
 * Nivel 2 de Logs de uso (spec panel admin v2, §4.6): las giras de un usuario con su estado,
 * fin, plan, cupo, envíos por canal, programados y costes. Clic en una gira → filtra los envíos.
 * «Facturación» abre el detalle del usuario en la pestaña Usuarios (spec 2026-12-06 §4.3): todas
 * las filas son del mismo dueño, así que el enlace va una vez en la cabecera del bloque.
 */
defineProps<{ rows: AdminUsageTourRow[]; selectedTour: string; userUuid: string }>()
const emit = defineEmits<{ select: [tourUuid: string] }>()

const { t, te, locale } = useI18n()

function usd(amount: string | null): string {
  return formatMoney(amount, 'USD', locale.value)
}

function planLabel(code: string | null): string {
  if (!code) return t('admin.tours.noPlan')
  const key = `admin.plan.${code}`
  return te(key) ? t(key) : code
}

function quotaLabel(row: AdminUsageTourRow): string {
  const q = row.quota
  // Ilimitado solo con `remaining: null` (un Custom sin cupo llega con limit 0 y remaining 0).
  return q.remaining === null
    ? t('admin.tours.quotaUnlimited', { used: q.used })
    : t('admin.tours.quota', { used: q.used, limit: q.limit })
}

function endLabel(row: AdminUsageTourRow): string {
  return formatTourDay(row.end_date, locale.value) || t('admin.tours.noEndDate')
}

const th = 'font-semibold py-1.5 px-2 whitespace-nowrap'
const td = 'py-2 px-2 text-right font-time tnum'
</script>

<template>
  <div class="bg-bg-3 border border-line rounded-lg p-[14px_16px]">
    <div class="flex items-center justify-between gap-2 mb-2.5">
      <p class="text-[11px] font-bold text-ink-2 tracking-[1px] uppercase">
        {{ t('admin.usage.tours') }}
      </p>
      <RouterLink
        :to="{ path: '/admin', query: { tab: 'users', user: userUuid } }"
        class="inline-flex items-center min-h-[44px] lg:min-h-0 text-[13px] font-semibold text-olive hover:text-olive-strong no-underline rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
        data-testid="usage-tours-billing"
      >
        {{ t('admin.usage.billingLink') }}
      </RouterLink>
    </div>

    <div class="overflow-x-auto -mx-2">
      <table
        class="w-full text-[13px] min-w-[1040px]"
        data-testid="usage-tours-table"
      >
        <thead>
          <tr class="text-[11px] text-ink-2 uppercase tracking-[0.5px]">
            <th :class="[th, 'text-left']">
              {{ t('admin.usage.columns.tour') }}
            </th>
            <th :class="[th, 'text-left']">
              {{ t('admin.usage.columns.state') }}
            </th>
            <th :class="[th, 'text-left']">
              {{ t('admin.usage.columns.end') }}
            </th>
            <th :class="[th, 'text-left']">
              {{ t('admin.usage.columns.plan') }}
            </th>
            <th :class="[th, 'text-right']">
              {{ t('admin.usage.columns.quota') }}
            </th>
            <th :class="[th, 'text-right']">
              {{ t('admin.usage.channels.whatsapp') }}
            </th>
            <th :class="[th, 'text-right']">
              {{ t('admin.usage.channels.email') }}
            </th>
            <th :class="[th, 'text-right']">
              {{ t('admin.usage.channels.in_app') }}
            </th>
            <th :class="[th, 'text-right']">
              {{ t('admin.usage.failed') }}
            </th>
            <th :class="[th, 'text-right']">
              {{ t('admin.usage.columns.scheduled') }}
            </th>
            <th :class="[th, 'text-right']">
              {{ t('admin.usage.twilioCost') }}
            </th>
            <th :class="[th, 'text-right']">
              {{ t('admin.usage.aiCost') }}
            </th>
          </tr>
        </thead>
        <tbody class="divide-y divide-line">
          <tr
            v-for="row in rows"
            :key="row.tour_uuid"
            class="cursor-pointer"
            :class="selectedTour === row.tour_uuid ? 'bg-glass-active' : 'bg-transparent hover:bg-glass-2'"
            data-testid="usage-tour-row"
            :data-uuid="row.tour_uuid"
            @click="emit('select', row.tour_uuid)"
          >
            <td class="py-1 px-2 text-left max-w-[280px]">
              <button
                type="button"
                class="w-full flex items-center gap-2.5 text-left min-h-[44px] lg:min-h-0 py-1 bg-transparent border-none cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
                :aria-pressed="selectedTour === row.tour_uuid"
                data-testid="usage-tour-open"
              >
                <ArtistAvatar
                  :image-url="row.artist_image_url"
                  :name="row.artist_name || row.tour_name"
                  :size="36"
                />
                <span class="min-w-0">
                  <span class="block font-semibold text-ink truncate">{{ row.tour_name }}</span>
                  <span class="block text-ink-2 truncate">{{ row.artist_name }}</span>
                </span>
              </button>
            </td>
            <td class="py-2 px-2">
              <StatusBadge
                :status="adminTourBadge(row.admin_state)"
                :label="t(`admin.tours.state.${row.admin_state}`)"
                size="sm"
              />
            </td>
            <td class="py-2 px-2 text-ink-2 font-time tnum whitespace-nowrap">
              {{ endLabel(row) }}
            </td>
            <td class="py-2 px-2">
              <Pill variant="n">
                {{ planLabel(row.plan_code) }}
              </Pill>
            </td>
            <td :class="[td, 'text-ink-2 whitespace-nowrap']">
              {{ quotaLabel(row) }}
            </td>
            <td :class="[td, 'text-ink']">
              {{ row.sent.whatsapp }}
            </td>
            <td :class="[td, 'text-ink']">
              {{ row.sent.email }}
            </td>
            <td :class="[td, 'text-ink']">
              {{ row.sent.in_app }}
            </td>
            <td :class="[td, totalFailed(row) > 0 ? 'text-failed-fg' : 'text-ink-2']">
              {{ totalFailed(row) }}
            </td>
            <td :class="[td, 'text-ink-2']">
              {{ row.whatsapp_scheduled }}
            </td>
            <td :class="[td, 'text-ink']">
              {{ usd(row.twilio_cost_usd) }}
            </td>
            <td
              :class="[td, row.ai_cost_usd === null ? 'text-ink-3' : 'text-ink']"
              data-testid="usage-tour-ai"
            >
              {{ row.ai_cost_usd === null ? t('admin.usage.aiNoTracking') : usd(row.ai_cost_usd) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </div>
</template>
