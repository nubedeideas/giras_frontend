<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import AdminStatCard from '@/components/admin/AdminStatCard.vue'
import Pill from '@/components/ui/Pill.vue'
import type { SubscriptionStats } from '@/composables/useAdminSubscriptions'

/**
 * Resumen de `GET /api/admin/subscriptions/stats/`. Se va con la pestaña en F2 (Giras activas);
 * mientras, los dos datos engañosos de la spec §2.2 llevan su aviso: los ingresos suman pagos de
 * prueba y monedas distintas (E1) y las «enviadas» son solo WhatsApp de los últimos 90 días (E2).
 */
const props = defineProps<{ stats: SubscriptionStats }>()
const { t, te, locale } = useI18n()

function planLabel(code: string): string {
  const key = `admin.plan.${code}`
  return te(key) ? t(key) : code
}

const nf = computed(() => new Intl.NumberFormat(locale.value))
const revenue = computed(() => {
  const n = Number(props.stats.total_revenue)
  return Number.isFinite(n)
    ? new Intl.NumberFormat(locale.value, {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(n)
    : '—'
})
const byPlan = computed(() =>
  Object.entries(props.stats.subscriptions_by_plan ?? {}).map(([code, n]) => ({
    code,
    label: planLabel(code),
    n,
  }))
)
</script>

<template>
  <div class="mb-4 space-y-2">
    <div class="grid grid-cols-2 lg:grid-cols-4 gap-2">
      <AdminStatCard
        data-testid="stat-totalTours"
        :label="t('admin.stats.totalTours')"
        :value="nf.format(stats.total_tours)"
      />
      <AdminStatCard
        data-testid="stat-activeSubscriptions"
        :label="t('admin.stats.activeSubscriptions')"
        :value="nf.format(stats.active_subscriptions)"
      />
      <AdminStatCard
        data-testid="stat-notificationsSent"
        :label="t('admin.stats.notificationsSent')"
        :value="nf.format(stats.total_notifications_sent)"
        :sub="t('admin.stats.notificationsSentNote')"
      />
      <AdminStatCard
        data-testid="stat-totalRevenue"
        :label="t('admin.stats.totalRevenue')"
        :value="revenue"
        :sub="t('admin.stats.totalRevenueNote')"
      />
    </div>
    <div
      v-if="byPlan.length"
      class="flex flex-wrap items-center gap-1.5"
      data-testid="stat-byPlan"
    >
      <span class="text-[11px] font-bold text-ink-2 tracking-[1px] uppercase mr-1">
        {{ t('admin.stats.byPlan') }}
      </span>
      <Pill
        v-for="p in byPlan"
        :key="p.code"
        variant="n"
      >
        {{ p.label }} · <span class="font-time tnum">{{ p.n }}</span>
      </Pill>
    </div>
  </div>
</template>
