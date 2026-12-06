<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ArtistAvatar from '@/components/admin/ArtistAvatar.vue'
import AdminState from '@/components/admin/AdminState.vue'
import AdminStatCard from '@/components/admin/AdminStatCard.vue'
import GlassBlock from '@/components/ui/GlassBlock.vue'
import Pill from '@/components/ui/Pill.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import { useAdminUsers, type AdminUserDetail } from '@/composables/useAdminUsers'
import { useAdminPayments, type AdminPaymentListItem } from '@/composables/useAdminPayments'
import { ApiError } from '@/utils/apiClient'
import { formatAdminInstant, formatTourDay } from '@/utils/adminTours'
import { formatAdminDay } from '@/utils/adminUsers'
import { formatPoolDate } from '@/utils/customPool'
import { formatMoney } from '@/utils/money'
import { adminTourBadge, customPoolBadge, type BadgeStatus } from '@/utils/statusBadge'

/**
 * Detalle de un usuario en el Panel Admin (spec 2026-12-06 panel admin ajustes, §4.3): cifras de
 * por vida (pagado neto en EUR, costes en USD, giras), facturación con los últimos pagos, plan
 * Custom y giras como dueño. Solo lectura; enlaza a Facturación, Cupos Custom, Logs de uso y
 * Giras activas (`?tab=tours&tour=`).
 */
const props = defineProps<{ uuid: string }>()

const { t, te, locale } = useI18n()
const api = useAdminUsers()
const paymentsApi = useAdminPayments()

const user = ref<AdminUserDetail | null>(null)
const loading = ref(false)
const loadError = ref('')

const payments = ref<AdminPaymentListItem[]>([])
const paymentsLoading = ref(false)
const paymentsError = ref(false)

// Guardias de respuesta obsoleta: cambiar de usuario a mitad de carga no pinta el anterior.
let request = 0
let paymentsRequest = 0

async function load() {
  const id = ++request
  const uuid = props.uuid
  loading.value = true
  loadError.value = ''
  user.value = null
  try {
    const data = await api.get(uuid)
    if (id !== request) return
    user.value = data
  } catch (e) {
    if (id !== request) return
    // Nunca el `e.message` crudo (puede traer el inglés de DRF): texto i18n propio salvo el 404.
    if (!(e instanceof ApiError && e.status === 404)) console.error('[AdminUserDetail] detalle', e)
    loadError.value =
      e instanceof ApiError && e.status === 404
        ? t('admin.users.notFound')
        : t('admin.users.detailError')
  } finally {
    if (id === request) loading.value = false
  }
}

async function loadPayments() {
  const id = ++paymentsRequest
  const uuid = props.uuid
  paymentsLoading.value = true
  paymentsError.value = false
  payments.value = []
  try {
    const data = await paymentsApi.list({ user: uuid, page_size: 10 })
    if (id !== paymentsRequest) return
    payments.value = data.results
  } catch (e) {
    if (id !== paymentsRequest) return
    console.error('[AdminUserDetail] pagos', e)
    paymentsError.value = true
  } finally {
    if (id === paymentsRequest) paymentsLoading.value = false
  }
}

function reload() {
  void load()
  void loadPayments()
}

watch(() => props.uuid, reload, { immediate: true })

onBeforeUnmount(() => {
  request++
  paymentsRequest++
})

function eur(amount: string | null | undefined): string {
  return formatMoney(amount, 'EUR', locale.value)
}
function usd(amount: string | null | undefined): string {
  return formatMoney(amount, 'USD', locale.value)
}
function planLabel(code: string | null | undefined, name?: string): string {
  if (!code) return t('admin.tours.noPlan')
  const key = `admin.plan.${code}`
  return te(key) ? t(key) : name || code
}

const PAYMENT_BADGE: Record<string, BadgeStatus> = {
  completed: 'sent',
  pending: 'pending',
  failed: 'failed',
  refunded: 'off',
  cancelled: 'off',
}
function paymentStatusLabel(status: string): string {
  const key = `admin.paymentStatus.${status}`
  return te(key) ? t(key) : status
}
function poolStateLabel(state: string): string {
  const key = `customPlan.state.${state}`
  return te(key) ? t(key) : state
}
function poolPeriod(from: string | null, until: string | null): string {
  const f = formatPoolDate(from, locale.value)
  const u = formatPoolDate(until, locale.value)
  if (f && u) return t('admin.pools.period', { from: f, until: u })
  if (u) return t('admin.pools.until', { until: u })
  return t('admin.pools.noExpiry')
}

const displayName = computed(() => user.value?.full_name || user.value?.email || '')

const joined = computed(() => formatAdminInstant(user.value?.date_joined, locale.value))
const lastLogin = computed(() => formatAdminInstant(user.value?.last_login, locale.value))

const paidSub = computed(() => {
  const b = user.value?.billing
  if (!b) return ''
  return t('admin.users.detail.paidSub', {
    gross: eur(b.gross_eur),
    refunded: eur(b.refunded_eur),
  })
})
const costsSub = computed(() => {
  const c = user.value?.costs
  if (!c) return ''
  return t('admin.tours.money.costsSub', { twilio: usd(c.twilio_usd), ai: usd(c.ai_usd) })
})
const toursSub = computed(() => {
  const n = user.value?.tours?.active ?? 0
  return t('admin.users.toursActive', { n }, n)
})

const unconvertedText = computed(() => {
  const list = user.value?.billing?.unconverted ?? []
  if (!list.length) return ''
  return t('admin.tours.money.unconverted', {
    list: list.map((u) => formatMoney(u.amount, u.currency, locale.value)).join(' · '),
  })
})

const testExcluded = computed(() => user.value?.billing?.test_payments_excluded ?? 0)

const linkClass =
  'inline-flex items-center min-h-[44px] lg:min-h-0 text-[13px] font-semibold text-olive hover:text-olive-strong no-underline rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive'
</script>

<template>
  <div
    class="flex-1 min-h-0 flex flex-col overflow-hidden bg-bg"
    data-testid="admin-user-detail"
  >
    <div class="flex-1 overflow-y-auto px-4 lg:px-6 py-4">
      <AdminState
        :loading="loading"
        :error="loadError"
        :skeleton-rows="4"
        @retry="reload"
      >
        <template v-if="user">
          <!-- Cabecera -->
          <div class="flex items-start gap-3 mb-4">
            <ArtistAvatar
              :name="displayName"
              :size="56"
            />
            <div class="flex-1 min-w-0">
              <h2 class="text-[18px] font-bold text-ink leading-tight break-words">
                {{ displayName }}
              </h2>
              <p
                v-if="user.full_name"
                class="text-[14px] text-ink-2 truncate"
              >
                {{ user.email }}
              </p>
              <p class="text-[13px] text-ink-2 font-time tnum">
                <span
                  v-if="joined"
                  data-testid="admin-user-joined"
                >{{ t('admin.users.joined', { date: joined }) }}</span>
                <template v-if="joined && lastLogin">
                  ·
                </template>
                <span
                  v-if="lastLogin"
                  data-testid="admin-user-last-login"
                >{{ t('admin.users.lastLogin', { date: lastLogin }) }}</span>
              </p>
              <div class="mt-1.5 flex flex-wrap gap-1.5">
                <StatusBadge
                  v-if="user.is_superuser"
                  status="off"
                  :label="t('admin.users.superAdmin')"
                  size="sm"
                />
                <StatusBadge
                  v-if="user.billing?.has_other_currency"
                  status="pending"
                  :label="t('admin.users.otherCurrency')"
                  size="sm"
                />
              </div>
              <RouterLink
                :to="{ path: '/admin', query: { tab: 'usage', user: user.uuid } }"
                :class="linkClass"
                data-testid="admin-user-usage-link"
              >
                {{ t('admin.users.detail.seeUsage') }}
              </RouterLink>
            </div>
          </div>

          <div
            class="grid grid-cols-1 sm:grid-cols-3 gap-2 mb-3"
            data-testid="admin-user-cards"
          >
            <AdminStatCard
              :label="t('admin.users.paid')"
              :value="eur(user.billing?.net_eur)"
              :sub="paidSub"
              data-testid="admin-user-card-paid"
            />
            <AdminStatCard
              :label="t('admin.users.costs')"
              :value="usd(user.costs?.total_usd)"
              :sub="costsSub"
              :sub-title="`${costsSub} · ${t('admin.tours.money.excludes')}`"
              data-testid="admin-user-card-costs"
            />
            <AdminStatCard
              :label="t('admin.users.tours')"
              :value="user.tours?.total ?? 0"
              :sub="toursSub"
              data-testid="admin-user-card-tours"
            />
          </div>

          <!-- Facturación -->
          <GlassBlock
            :title="t('admin.users.detail.billing')"
            data-testid="admin-user-billing"
          >
            <dl class="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-[13px]">
              <dt class="text-ink-2">
                {{ t('admin.users.detail.tourPlans') }}
              </dt>
              <dd
                class="text-ink font-time tnum text-right"
                data-testid="admin-user-by-kind-tour"
              >
                {{ eur(user.billing?.by_kind?.tour_plan) }}
              </dd>
              <dt class="text-ink-2">
                {{ t('admin.users.detail.customPlans') }}
              </dt>
              <dd
                class="text-ink font-time tnum text-right"
                data-testid="admin-user-by-kind-custom"
              >
                {{ eur(user.billing?.by_kind?.custom_pool) }}
              </dd>
              <dt class="text-ink-2">
                {{ t('admin.users.order.lastPayment') }}
              </dt>
              <dd class="text-ink font-time tnum text-right">
                {{ formatAdminDay(user.billing?.last_payment_at, locale) || '—' }}
              </dd>
            </dl>
            <p
              v-if="testExcluded > 0"
              class="mt-2 text-[13px] text-ink-2"
              data-testid="admin-user-test-excluded"
            >
              {{ t('admin.tours.money.testExcluded', { n: testExcluded }, testExcluded) }}
            </p>
            <p
              v-if="unconvertedText"
              class="mt-1 text-[13px] text-ink-2 font-time tnum"
              data-testid="admin-user-unconverted"
            >
              {{ unconvertedText }}
            </p>

            <p class="mt-3 mb-1.5 text-[13px] font-semibold text-ink">
              {{ t('admin.users.detail.lastPayments') }}
            </p>
            <div
              v-if="paymentsLoading"
              class="h-[44px] rounded bg-bg-4 animate-pulse motion-reduce:animate-none"
              aria-busy="true"
              data-testid="admin-user-payments-loading"
            />
            <p
              v-else-if="paymentsError"
              role="alert"
              class="text-[13px] text-failed-fg"
              data-testid="admin-user-payments-error"
            >
              {{ t('admin.users.detail.paymentsError') }}
            </p>
            <p
              v-else-if="payments.length === 0"
              class="text-[13px] text-ink-2"
              data-testid="admin-user-payments-empty"
            >
              {{ t('admin.users.detail.noPayments') }}
            </p>
            <ul
              v-else
              class="flex flex-col divide-y divide-line"
              data-testid="admin-user-payments"
            >
              <li
                v-for="p in payments"
                :key="p.uuid"
                class="flex flex-wrap items-center gap-x-2.5 gap-y-1 py-2 text-[13px]"
                data-testid="admin-user-payment"
              >
                <span class="text-ink-2 font-time tnum whitespace-nowrap">
                  {{ formatAdminDay(p.payment_date || p.created_at, locale) }}
                </span>
                <span class="flex-1 min-w-[120px] text-ink truncate">
                  {{ p.kind === 'custom_pool' ? t('admin.users.detail.customPlans') : p.tour_name || '—' }}
                </span>
                <span class="text-ink font-time tnum whitespace-nowrap">
                  {{ formatMoney(p.amount, p.currency, locale) }}
                </span>
                <StatusBadge
                  :status="PAYMENT_BADGE[p.status] ?? 'off'"
                  :label="paymentStatusLabel(p.status)"
                  size="sm"
                />
                <StatusBadge
                  v-if="p.is_test"
                  status="pending"
                  :label="t('admin.users.detail.test')"
                  size="sm"
                  data-testid="admin-user-payment-test"
                />
              </li>
            </ul>
            <RouterLink
              :to="{ path: '/admin', query: { tab: 'payments', search: user.email } }"
              :class="linkClass"
              data-testid="admin-user-payments-link"
            >
              {{ t('admin.users.detail.seeAllPayments') }}
            </RouterLink>
          </GlassBlock>

          <!-- Plan Custom -->
          <GlassBlock
            v-if="user.custom_pools?.length"
            :title="t('admin.users.detail.customPlan')"
            data-testid="admin-user-pools"
          >
            <ul class="flex flex-col divide-y divide-line">
              <li
                v-for="pool in user.custom_pools"
                :key="pool.uuid"
                class="py-2 text-[13px] flex flex-col gap-1"
                data-testid="admin-user-pool"
              >
                <span class="flex flex-wrap items-center gap-2">
                  <StatusBadge
                    :status="customPoolBadge(pool.state)"
                    :label="poolStateLabel(pool.state)"
                    size="sm"
                  />
                  <span class="text-ink-2 font-time tnum">{{ poolPeriod(pool.valid_from, pool.valid_until) }}</span>
                </span>
                <span class="flex flex-wrap gap-x-3 gap-y-0.5 text-ink-2 font-time tnum">
                  <span>{{
                    t('admin.pools.usage', {
                      used: pool.notifications_used,
                      total: pool.total_notifications,
                    })
                  }}</span>
                  <span>{{ t('admin.pools.price') }}: {{ formatMoney(pool.price, pool.currency, locale) }}</span>
                  <span class="text-ink">{{ t('admin.users.paid') }} {{ eur(pool.paid_net_eur) }}</span>
                </span>
              </li>
            </ul>
            <RouterLink
              :to="{ path: '/admin', query: { tab: 'pools' } }"
              :class="linkClass"
              data-testid="admin-user-pools-link"
            >
              {{ t('admin.users.detail.managePools') }}
            </RouterLink>
          </GlassBlock>

          <!-- Giras como dueño -->
          <GlassBlock
            :title="t('admin.users.detail.tours')"
            data-testid="admin-user-tours"
          >
            <p
              v-if="!user.tours_detail?.length"
              class="text-[13px] text-ink-2"
              data-testid="admin-user-tours-empty"
            >
              {{ t('admin.users.detail.noTours') }}
            </p>
            <ul
              v-else
              class="flex flex-col gap-1"
            >
              <li
                v-for="tour in user.tours_detail"
                :key="tour.uuid"
              >
                <RouterLink
                  :to="{ path: '/admin', query: { tab: 'tours', tour: tour.uuid } }"
                  class="flex items-start gap-2.5 px-2 py-2 min-h-[44px] rounded border border-line bg-bg-3 hover:bg-glass-2 hover:border-line-2 no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
                  data-testid="admin-user-tour"
                  :data-uuid="tour.uuid"
                >
                  <ArtistAvatar
                    :image-url="tour.artist_image_url"
                    :name="tour.artist_name || tour.name"
                    :size="36"
                  />
                  <span class="flex-1 min-w-0">
                    <span class="flex items-start gap-2">
                      <span class="flex-1 min-w-0">
                        <span class="block text-[14px] font-semibold text-ink truncate">{{ tour.name }}</span>
                        <span class="block text-[13px] text-ink-2 truncate">{{ tour.artist_name }}</span>
                      </span>
                      <StatusBadge
                        :status="adminTourBadge(tour.admin_state)"
                        :label="t(`admin.tours.state.${tour.admin_state}`)"
                        size="sm"
                      />
                    </span>
                    <span class="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-ink-2">
                      <span class="font-time tnum">{{
                        formatTourDay(tour.end_date, locale)
                          ? t('admin.tours.endsOn', { date: formatTourDay(tour.end_date, locale) })
                          : t('admin.tours.noEndDate')
                      }}</span>
                      <Pill variant="n">{{ planLabel(tour.plan?.code, tour.plan?.name) }}</Pill>
                      <span
                        class="font-time tnum text-ink"
                        data-testid="admin-user-tour-paid"
                      >{{ t('admin.users.paid') }} {{ eur(tour.paid_net_eur) }}</span>
                      <span
                        class="font-time tnum"
                        data-testid="admin-user-tour-costs"
                      >{{ t('admin.users.costs') }} {{ usd(tour.costs_total_usd) }}</span>
                    </span>
                  </span>
                </RouterLink>
              </li>
            </ul>
          </GlassBlock>
        </template>
      </AdminState>
    </div>
  </div>
</template>
