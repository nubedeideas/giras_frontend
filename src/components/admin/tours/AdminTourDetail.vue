<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ArtistAvatar from '@/components/admin/ArtistAvatar.vue'
import AdminState from '@/components/admin/AdminState.vue'
import ChangeSubscriptionPlanModal from '@/components/admin/ChangeSubscriptionPlanModal.vue'
import GlassBlock from '@/components/ui/GlassBlock.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import AdminTourPlanBlock from '@/components/admin/tours/AdminTourPlanBlock.vue'
import PauseTourModal from '@/components/admin/tours/PauseTourModal.vue'
import AdminOpenInAppButton from '@/components/admin/tours/AdminOpenInAppButton.vue'
import AdminTourMoneyCards from '@/components/admin/tours/AdminTourMoneyCards.vue'
import { useAuthStore } from '@/stores/auth'
import {
  useAdminTours,
  type AdminTourDetail,
  type AdminTourPauseResponse,
  type AdminTourResumeResponse,
} from '@/composables/useAdminTours'
import { adminTourBadge } from '@/utils/statusBadge'
import { formatAdminInstant, formatTourDay } from '@/utils/adminTours'
import { formatMoney } from '@/utils/money'

/**
 * Detalle de una gira en el Panel Admin (spec §4.4): datos, avisos (pausa/reanudación del Super
 * Admin), cupo y estimación de WhatsApp, plan y costes. `changed` avisa a la pestaña tras cambiar
 * el plan; pausar y reanudar le pasan la promesa con `actionStarted` (al salir la petición), así
 * la pestaña recarga fila y cifras aunque este detalle se desmonte antes de la respuesta.
 */
const props = defineProps<{ uuid: string }>()
const emit = defineEmits<{
  changed: []
  actionStarted: [request: Promise<AdminTourPauseResponse | AdminTourResumeResponse>]
}>()

const { t, locale } = useI18n()
const api = useAdminTours()
const auth = useAuthStore()

/** F5-f: «Abrir en la app» solo para staff (el panel ya exige superusuario). */
const canOpenInApp = computed(() => !!(auth.user?.is_staff || auth.user?.is_superuser))

const tour = ref<AdminTourDetail | null>(null)
const loading = ref(false)
const loadError = ref('')
/** Mensajes tras pausar o reanudar (`role="status"`). */
const actionInfo = ref<string[]>([])
const modalMode = ref<'pause' | 'resume' | null>(null)
const changingPlan = ref(false)

// Guardia de respuesta obsoleta: cambiar de gira a mitad de carga no pinta la anterior.
let request = 0

async function load({ silent = false } = {}) {
  const id = ++request
  const uuid = props.uuid
  if (!silent) {
    loading.value = true
    tour.value = null
  }
  loadError.value = ''
  try {
    const data = await api.get(uuid)
    if (id !== request) return
    tour.value = data
  } catch (e) {
    if (id !== request) return
    if (!silent || !tour.value) {
      tour.value = null
      loadError.value = t('admin.tours.detailError', {
        error: e instanceof Error ? e.message : String(e),
      })
    }
  } finally {
    if (id === request) loading.value = false
  }
}

watch(
  () => props.uuid,
  () => {
    actionInfo.value = []
    modalMode.value = null
    changingPlan.value = false
    void load()
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  request++
})

const zone = computed(() => tour.value?.timezone || 'UTC')

const dates = computed(() => {
  const d = tour.value
  if (!d) return ''
  const start = formatTourDay(d.start_date, locale.value)
  const end = formatTourDay(d.end_date, locale.value)
  if (start && end) return `${start} – ${end}`
  return start || end || t('admin.tours.noEndDate')
})

const pausedSince = computed(() =>
  formatAdminInstant(tour.value?.notifications.paused_at, locale.value, zone.value)
)

const pauseText = computed(() => {
  const n = tour.value?.notifications
  if (!n || n.enabled) return ''
  const key = n.paused_by_admin ? 'admin.tours.notif.pausedByAdmin' : 'admin.tours.notif.pausedByTm'
  const keyNoDate = n.paused_by_admin
    ? 'admin.tours.notif.pausedByAdminNoDate'
    : 'admin.tours.notif.pausedByTmNoDate'
  return pausedSince.value ? t(key, { date: pausedSince.value }) : t(keyNoDate)
})

const quotaLimit = computed(() => {
  const q = tour.value?.quota
  if (!q) return ''
  // Ilimitado solo con `remaining: null`: un Custom sin cupo llega con limit 0 y remaining 0.
  return q.remaining === null ? '∞' : String(q.limit)
})

const quotaRemaining = computed(() => {
  const q = tour.value?.quota
  if (!q) return ''
  return q.remaining === null ? '∞' : String(q.remaining)
})

function usd(amount: string | null | undefined): string {
  return formatMoney(amount, 'USD', locale.value)
}

// La recarga de la lista y las cifras la hace la pestaña con la promesa de `actionStarted`.
function onPaused(res: AdminTourPauseResponse) {
  modalMode.value = null
  actionInfo.value = res.changed
    ? [
        t('admin.tours.pause.done'),
        ...(res.held > 0 ? [t('admin.tours.pause.held', { n: res.held }, res.held)] : []),
      ]
    : [t('admin.tours.pause.unchanged')]
  void load({ silent: true })
}

function onResumed(res: AdminTourResumeResponse) {
  modalMode.value = null
  actionInfo.value = res.changed
    ? [t('admin.tours.resume.done', { cancelled: res.cancelled, released: res.released })]
    : [t('admin.tours.resume.unchanged')]
  void load({ silent: true })
}

function onPlanChanged() {
  void load({ silent: true })
  emit('changed')
}

function openPause() {
  actionInfo.value = []
  modalMode.value = 'pause'
}

function openResume() {
  actionInfo.value = []
  modalMode.value = 'resume'
}
</script>

<template>
  <div
    class="flex-1 min-h-0 flex flex-col overflow-hidden bg-bg"
    data-testid="admin-tour-detail"
  >
    <div class="flex-1 overflow-y-auto px-4 lg:px-6 py-4">
      <AdminState
        :loading="loading"
        :error="loadError"
        :skeleton-rows="4"
        @retry="load()"
      >
        <template v-if="tour">
          <!-- Cabecera: identidad y, al lado (o debajo si el panel es estrecho), las cards de dinero -->
          <div class="flex flex-wrap items-start gap-3 mb-4">
            <div class="flex items-start gap-3 flex-1 min-w-[240px]">
              <ArtistAvatar
                :image-url="tour.artist_image_url"
                :name="tour.artist_name || tour.name"
                :size="56"
              />
              <div class="flex-1 min-w-0">
                <h2 class="text-[18px] font-bold text-ink leading-tight break-words">
                  {{ tour.name }}
                </h2>
                <p class="text-[14px] text-ink-2 truncate">
                  {{ tour.artist_name }}
                </p>
                <p
                  class="text-[13px] text-ink-2 truncate"
                  data-testid="admin-tour-owner"
                >
                  {{ tour.owner.full_name ? `${tour.owner.full_name} · ` : '' }}{{ tour.owner.email }}
                </p>
                <div class="mt-1.5 flex flex-wrap gap-1.5">
                  <StatusBadge
                    :status="adminTourBadge(tour.admin_state)"
                    :label="t(`admin.tours.state.${tour.admin_state}`)"
                    size="sm"
                  />
                  <!-- Suscripción inactiva ya implica no poder enviar: sustituye a «Supera el cupo». -->
                  <StatusBadge
                    v-if="tour.quota.blocked"
                    status="failed"
                    :label="t('admin.tours.blocked')"
                    size="sm"
                  />
                  <StatusBadge
                    v-else-if="tour.exceeds_quota"
                    status="pending"
                    :label="t('admin.tours.exceeds')"
                    size="sm"
                  />
                </div>
                <AdminOpenInAppButton
                  v-if="canOpenInApp"
                  class="mt-2.5"
                  :uuid="tour.uuid"
                />
              </div>
            </div>
            <AdminTourMoneyCards
              v-if="tour.billing || tour.costs"
              :billing="tour.billing"
              :costs="tour.costs"
              :loading="loading"
            />
          </div>

          <GlassBlock>
            <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
              <dt class="text-ink-2">
                {{ t('admin.tours.detail.dates') }}
              </dt>
              <dd class="text-ink font-time tnum">
                {{ dates }}
              </dd>
              <dt class="text-ink-2">
                {{ t('admin.tours.detail.timezone') }}
              </dt>
              <dd class="text-ink font-time">
                {{ tour.timezone }}
              </dd>
              <dt class="text-ink-2">
                {{ t('admin.tours.detail.created') }}
              </dt>
              <dd class="text-ink font-time tnum">
                {{ formatAdminInstant(tour.created_at, locale, zone) }}
              </dd>
              <dt class="text-ink-2">
                {{ t('admin.tours.detail.members') }}
              </dt>
              <dd class="text-ink font-time tnum">
                {{ tour.members_count }}
              </dd>
              <dt class="text-ink-2">
                {{ t('admin.tours.detail.shows') }}
              </dt>
              <dd class="text-ink font-time tnum">
                {{ tour.shows_count }}
              </dd>
              <dt class="text-ink-2">
                {{ t('admin.tours.detail.activities') }}
              </dt>
              <dd class="text-ink font-time tnum">
                {{
                  t('admin.tours.detail.activitiesValue', {
                    future: tour.activities.future,
                    total: tour.activities.total,
                  })
                }}
              </dd>
            </dl>
          </GlassBlock>

          <!-- Avisos -->
          <GlassBlock
            :title="t('admin.tours.detail.notifications')"
            data-testid="admin-tour-notifications"
          >
            <div class="flex flex-wrap items-center gap-2">
              <StatusBadge
                :status="tour.notifications.enabled ? 'sent' : 'pending'"
                :label="
                  tour.notifications.enabled
                    ? t('admin.tours.notif.enabled')
                    : t('admin.tours.notif.paused')
                "
                size="sm"
                data-testid="admin-tour-notif-state"
              />
              <StatusBadge
                v-if="tour.notifications.paused_by_admin"
                status="off"
                :label="t('admin.tours.pausedByAdmin')"
                size="sm"
              />
            </div>
            <p
              v-if="pauseText"
              class="mt-2 text-[13px] text-ink-2"
              data-testid="admin-tour-pause-text"
            >
              {{ pauseText }}
            </p>
            <p
              v-if="!tour.notifications.enabled && tour.notifications.pause_reason"
              class="mt-1 text-[13px] text-ink-2 break-words"
              data-testid="admin-tour-pause-reason"
            >
              {{ t('admin.tours.notif.reason', { reason: tour.notifications.pause_reason }) }}
            </p>
            <p
              v-if="!tour.notifications.enabled && !tour.notifications.paused_by_admin"
              class="mt-1 text-[13px] text-ink-2"
            >
              {{ t('admin.tours.pause.byTm') }}
            </p>

            <p
              v-for="(line, i) in actionInfo"
              :key="i"
              role="status"
              class="mt-2 text-[13px] text-sent-fg"
              data-testid="admin-tour-action-info"
            >
              {{ line }}
            </p>

            <div class="mt-3 flex flex-wrap gap-1.5">
              <BtnPrimary
                v-if="!tour.notifications.enabled"
                small
                type="button"
                data-testid="admin-tour-resume"
                @click="openResume"
              >
                {{ t('admin.tours.resume.button') }}
              </BtnPrimary>
              <BtnSecondary
                v-if="!tour.notifications.paused_by_admin"
                small
                type="button"
                data-testid="admin-tour-pause"
                @click="openPause"
              >
                {{ t('admin.tours.pause.button') }}
              </BtnSecondary>
            </div>
          </GlassBlock>

          <!-- Cupo y estimación -->
          <GlassBlock
            :title="t('admin.tours.detail.quota')"
            data-testid="admin-tour-quota-block"
          >
            <div
              v-if="tour.quota.blocked"
              class="flex flex-wrap items-center gap-2 mb-3"
              data-testid="admin-tour-quota-blocked"
            >
              <StatusBadge
                status="failed"
                :label="t('admin.tours.blocked')"
                size="sm"
              />
              <p class="text-[13px] text-ink-2">
                {{ t('admin.tours.quotaBlock.blocked') }}
              </p>
            </div>
            <dl class="grid grid-cols-3 gap-2 mb-3">
              <div>
                <dt class="text-[12px] text-ink-2">
                  {{ t('admin.tours.quotaBlock.used') }}
                </dt>
                <dd class="text-[17px] font-bold text-ink font-time tnum">
                  {{ tour.quota.used }}
                </dd>
              </div>
              <div>
                <dt class="text-[12px] text-ink-2">
                  {{ t('admin.tours.quotaBlock.limit') }}
                </dt>
                <dd class="text-[17px] font-bold text-ink font-time tnum">
                  {{ quotaLimit }}
                </dd>
              </div>
              <div>
                <dt class="text-[12px] text-ink-2">
                  {{ t('admin.tours.quotaBlock.remaining') }}
                </dt>
                <dd class="text-[17px] font-bold text-ink font-time tnum">
                  {{ quotaRemaining }}
                </dd>
              </div>
            </dl>

            <p class="text-[13px] font-semibold text-ink mb-1.5">
              {{ t('admin.tours.detail.estimate') }}
            </p>
            <dl
              class="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1 text-[13px]"
              data-testid="admin-tour-estimate"
            >
              <dt class="text-ink-2">
                {{ t('admin.tours.estimate.scheduled') }}
              </dt>
              <dd class="text-ink font-time tnum text-right">
                {{ tour.estimate.scheduled }}
              </dd>
              <dt class="text-ink-2">
                {{ t('admin.tours.estimate.reminders') }}
                <span class="text-ink-3">({{ t('admin.tours.estimate.approx') }})</span>
              </dt>
              <dd class="text-ink font-time tnum text-right">
                {{ tour.estimate.reminders.whatsapp }}
              </dd>
              <dt class="text-ink-2">
                {{ t('admin.tours.estimate.daySheet') }}
                <span class="text-ink-3">({{ t('admin.tours.estimate.approx') }})</span>
              </dt>
              <dd class="text-ink font-time tnum text-right">
                {{ tour.estimate.day_sheet.total }}
              </dd>
              <dt class="text-ink font-semibold border-t border-line pt-1">
                {{ t('admin.tours.estimate.total') }}
              </dt>
              <dd
                class="text-ink font-semibold font-time tnum text-right border-t border-line pt-1"
                data-testid="admin-tour-estimate-total"
              >
                {{ tour.estimate.whatsapp_total }}
              </dd>
              <dt class="text-ink-2">
                {{ t('admin.tours.estimate.cost') }}
              </dt>
              <dd
                class="text-ink font-time tnum text-right"
                data-testid="admin-tour-estimate-cost"
              >
                {{ usd(tour.estimate.cost_usd) }}
              </dd>
            </dl>
          </GlassBlock>

          <AdminTourPlanBlock
            :subscription="tour.subscription"
            @changed="onPlanChanged"
            @change-plan="changingPlan = true"
          />

          <!-- Costes de la gira -->
          <GlassBlock
            :title="t('admin.tours.detail.costs')"
            data-testid="admin-tour-costs"
          >
            <dl class="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-[13px]">
              <dt class="text-ink-2">
                {{ t('admin.tours.costs.whatsapp') }}
              </dt>
              <dd
                class="text-ink font-time tnum"
                data-testid="admin-tour-cost-twilio"
              >
                {{
                  t(
                    'admin.tours.costs.messages',
                    { n: tour.twilio.messages_total, amount: usd(tour.twilio.amount_total_usd) },
                    tour.twilio.messages_total
                  )
                }}
              </dd>
              <dt class="text-ink-2">
                {{ t('admin.tours.costs.ai') }}
              </dt>
              <dd
                class="text-ink"
                :class="tour.ai ? 'font-time tnum' : 'font-sans'"
                data-testid="admin-tour-cost-ai"
              >
                {{
                  tour.ai
                    ? t(
                      'admin.tours.costs.calls',
                      { n: tour.ai.calls_total, amount: usd(tour.ai.cost_usd) },
                      tour.ai.calls_total
                    )
                    : t('admin.tours.costs.noTracking')
                }}
              </dd>
            </dl>
          </GlassBlock>
        </template>
      </AdminState>
    </div>

    <PauseTourModal
      v-if="tour"
      :show="modalMode !== null"
      :mode="modalMode ?? 'pause'"
      :tour-uuid="tour.uuid"
      :tour-name="tour.name"
      @close="modalMode = null"
      @started="emit('actionStarted', $event)"
      @paused="onPaused"
      @resumed="onResumed"
    />

    <ChangeSubscriptionPlanModal
      :show="changingPlan && !!tour?.subscription"
      :subscription="tour?.subscription ?? null"
      @close="changingPlan = false"
      @saved="onPlanChanged"
    />
  </div>
</template>
