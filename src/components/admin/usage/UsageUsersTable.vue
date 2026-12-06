<script setup lang="ts">
import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import type { AdminUsageUser, AdminUsageUserRow } from '@/composables/useAdminUsage'
import { sortUsageUsers, totalFailed, type UsageUserSortKey } from '@/utils/adminUsage'
import { formatMoney } from '@/utils/money'

/**
 * Nivel 1 de Logs de uso (spec panel admin v2, §4.6): una fila por usuario con sus envíos por
 * canal, fallidos, cupo y costes. Orden por columna en cliente; clic → sus giras. El enlace
 * «Facturación» de cada fila abre su detalle en la pestaña Usuarios (spec 2026-12-06 §4.3).
 */
const props = defineProps<{ rows: AdminUsageUserRow[]; truncated: boolean }>()
const emit = defineEmits<{ select: [user: AdminUsageUser] }>()

const { t, locale } = useI18n()

const COLUMNS: { key: UsageUserSortKey; label: string; align: 'left' | 'right' }[] = [
  { key: 'user', label: 'admin.usage.columns.user', align: 'left' },
  { key: 'tours', label: 'admin.usage.columns.tours', align: 'right' },
  { key: 'whatsapp', label: 'admin.usage.channels.whatsapp', align: 'right' },
  { key: 'email', label: 'admin.usage.channels.email', align: 'right' },
  { key: 'in_app', label: 'admin.usage.channels.in_app', align: 'right' },
  { key: 'failed', label: 'admin.usage.failed', align: 'right' },
  { key: 'quota_used', label: 'admin.usage.quotaUsed', align: 'right' },
  { key: 'twilio', label: 'admin.usage.twilioCost', align: 'right' },
  { key: 'ai', label: 'admin.usage.aiCost', align: 'right' },
]

const sortKey = ref<UsageUserSortKey>('whatsapp')
const sortDir = ref<'asc' | 'desc'>('desc')

function sortBy(key: UsageUserSortKey) {
  if (sortKey.value === key) {
    sortDir.value = sortDir.value === 'asc' ? 'desc' : 'asc'
    return
  }
  sortKey.value = key
  // Texto de A a Z; cifras de mayor a menor.
  sortDir.value = key === 'user' ? 'asc' : 'desc'
}

function ariaSort(key: UsageUserSortKey): 'ascending' | 'descending' | 'none' {
  if (sortKey.value !== key) return 'none'
  return sortDir.value === 'asc' ? 'ascending' : 'descending'
}

const sorted = computed(() => sortUsageUsers(props.rows, sortKey.value, sortDir.value))

function usd(amount: string | null): string {
  return formatMoney(amount, 'USD', locale.value)
}

const th = 'font-semibold py-1.5 px-2 whitespace-nowrap'
const td = 'py-2 px-2 text-right font-time tnum'
const link =
  'inline-flex items-center min-h-[44px] lg:min-h-0 font-semibold text-olive hover:text-olive-strong no-underline whitespace-nowrap rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive'
</script>

<template>
  <div class="bg-bg-3 border border-line rounded-lg p-[14px_16px]">
    <p class="text-[11px] font-bold text-ink-2 tracking-[1px] uppercase mb-2.5">
      {{ t('admin.usage.users') }}
    </p>

    <div class="overflow-x-auto -mx-2">
      <table
        class="w-full text-[13px] min-w-[900px]"
        data-testid="usage-users-table"
      >
        <thead>
          <tr class="text-[11px] text-ink-2 uppercase tracking-[0.5px]">
            <th
              v-for="col in COLUMNS"
              :key="col.key"
              :class="[th, col.align === 'left' ? 'text-left' : 'text-right']"
              :aria-sort="ariaSort(col.key)"
            >
              <button
                type="button"
                class="inline-flex items-center gap-1 min-h-[44px] lg:min-h-0 uppercase tracking-[0.5px] font-semibold rounded-sm bg-transparent border-none cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
                :class="sortKey === col.key ? 'text-ink' : 'text-ink-2 hover:text-ink'"
                :data-testid="`usage-sort-${col.key}`"
                @click="sortBy(col.key)"
              >
                {{ t(col.label) }}
                <span
                  v-if="sortKey === col.key"
                  aria-hidden="true"
                >{{ sortDir === 'asc' ? '↑' : '↓' }}</span>
              </button>
            </th>
            <th :class="[th, 'text-right']">
              <span class="sr-only">{{ t('admin.usage.billingLink') }}</span>
            </th>
          </tr>
        </thead>
        <tbody class="divide-y divide-line">
          <tr
            v-for="row in sorted"
            :key="row.user.uuid"
            class="cursor-pointer hover:bg-glass-2"
            data-testid="usage-user-row"
            :data-uuid="row.user.uuid"
            @click="emit('select', row.user)"
          >
            <td class="py-1 px-2 text-left max-w-[260px]">
              <button
                type="button"
                class="w-full text-left min-h-[44px] lg:min-h-0 py-1 bg-transparent border-none cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
                data-testid="usage-user-open"
              >
                <span
                  v-if="row.user.full_name"
                  class="block font-semibold text-ink truncate"
                >{{ row.user.full_name }}</span>
                <span class="block text-ink-2 truncate">{{ row.user.email }}</span>
              </button>
            </td>
            <td
              :class="[td, 'text-ink-2']"
              data-testid="usage-user-tours"
            >
              {{
                t('admin.usage.toursCount', { active: row.tours_active, total: row.tours_total })
              }}
            </td>
            <td
              :class="[td, 'text-ink']"
              data-testid="usage-user-whatsapp"
            >
              {{ row.sent.whatsapp }}
            </td>
            <td
              :class="[td, 'text-ink']"
              data-testid="usage-user-email"
            >
              {{ row.sent.email }}
            </td>
            <td
              :class="[td, 'text-ink']"
              data-testid="usage-user-in-app"
            >
              {{ row.sent.in_app }}
            </td>
            <td
              :class="[td, totalFailed(row) > 0 ? 'text-failed-fg' : 'text-ink-2']"
              data-testid="usage-user-failed"
            >
              {{ totalFailed(row) }}
            </td>
            <td :class="[td, 'text-ink-2']">
              {{ row.quota_used }}
            </td>
            <td
              :class="[td, 'text-ink']"
              data-testid="usage-user-twilio"
            >
              {{ usd(row.twilio_cost_usd) }}
            </td>
            <td
              :class="[td, row.ai_cost_usd === null ? 'text-ink-3' : 'text-ink']"
              data-testid="usage-user-ai"
            >
              {{ row.ai_cost_usd === null ? t('admin.usage.aiNoTracking') : usd(row.ai_cost_usd) }}
            </td>
            <td class="py-1 px-2 text-right">
              <RouterLink
                :to="{ path: '/admin', query: { tab: 'users', user: row.user.uuid } }"
                :class="link"
                data-testid="usage-user-billing"
                @click.stop
              >
                {{ t('admin.usage.billingLink') }}
              </RouterLink>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <p
      v-if="truncated"
      data-testid="usage-truncated"
      role="status"
      class="mt-2 bg-pending-bg text-pending-fg rounded p-3 text-[13px]"
    >
      {{ t('admin.usage.truncated', { n: rows.length }) }}
    </p>
  </div>
</template>
