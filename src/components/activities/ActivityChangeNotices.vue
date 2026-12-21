<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Translation as I18nT, useI18n } from 'vue-i18n'
import { useOnlineStatus } from '@/composables/useOnlineStatus'
import {
  useChangeNotices,
  type ChangeNotice,
  type ChangeNoticeDetail,
  type NotifyExtraResponse,
} from '@/composables/useChangeNotices'
import { useChangeNoticesStore } from '@/stores/changeNotices'
import { useAuthStore } from '@/stores/auth'
import {
  activityNotStarted,
  changeNoticeErrorMessage,
  changeStatusLabel,
  heldCounts,
  isStaleChangeNotice,
  latestBannerNotice,
  latestNotifiableChange,
  zonedClock,
} from '@/utils/changeNotices'
import { formatOffset } from '@/utils/reminders'
import { changeNoticeBadge } from '@/utils/statusBadge'
import ChangeNoticeLine from '@/components/tour/notices/ChangeNoticeLine.vue'
import ChangeNoticeSheet from '@/components/tour/notices/ChangeNoticeSheet.vue'
import ChangeNoticeConfirm from '@/components/tour/notices/ChangeNoticeConfirm.vue'
import NotifyExtraModal from '@/components/activities/NotifyExtraModal.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'

/**
 * Banner de avisos de cambios de la ficha (spec 2026-12-19, §5.14 y §5.16), solo TM. Lee
 * `GET /change-notices/?tour=&activity=` (ya no los borradores `OnDemandNotice` de cambio) en los
 * dos modos y enseña el aviso más reciente con estado distinto de `none`:
 * - `held` (manual): avisos preparados, «Enviar» y «Descartar», con el resumen del lote;
 * - `pending` (automático): a quién y a qué hora sale, y «Cancelar envío»;
 * - `sent`/`partial`: a cuántos se avisó (y cuántos sin entregar); `day_sheet`; `cancelled`.
 * Debajo, «Avisar a alguien más» si la actividad no ha empezado y tiene algún cambio registrado.
 * Un fallo de carga deja la ficha sin banner (no es un error de la actividad).
 */
const props = defineProps<{ activityUuid: string; tourUuid: string; scheduledAt?: string | null }>()

const { t } = useI18n()
// Sin red no se envía (spec PWA §4.3): el botón se desactiva y dice por qué.
const { online } = useOnlineStatus()
const api = useChangeNotices()
const store = useChangeNoticesStore()
const auth = useAuthStore()

const busy = ref(false)
const errorMessage = ref('')
const confirmOpen = ref(false)
const sheetUuid = ref<string | null>(null)
const notifyOpen = ref(false)
const okMessage = ref('')
let okTimer: ReturnType<typeof setTimeout> | null = null

const list = computed<ChangeNotice[]>(() =>
  store.tourUuid === props.tourUuid ? store.forActivity(props.activityUuid) : []
)
const notice = computed(() => latestBannerNotice(list.value))
const detail = computed<ChangeNoticeDetail | null>(() =>
  notice.value ? (store.details.get(notice.value.uuid) ?? null) : null
)
const zone = computed(() => notice.value?.activity?.timezone ?? null)

const notifiable = computed(() => latestNotifiableChange(list.value))
const canNotifyExtra = computed(
  () => !!notifiable.value && activityNotStarted(props.scheduledAt ?? notice.value?.activity?.scheduled_at)
)

function load() {
  // En demo no hay API de avisos: no se pide nada.
  if (!props.tourUuid || !props.activityUuid || auth.isDemoMode) return
  void store.loadActivity(props.tourUuid, props.activityUuid, { quiet: true }).catch(() => undefined)
}

watch(
  () => [props.tourUuid, props.activityUuid] as const,
  () => {
    errorMessage.value = ''
    load()
  },
  { immediate: true }
)

watch(
  () => props.activityUuid,
  () => {
    sheetUuid.value = null
    confirmOpen.value = false
    notifyOpen.value = false
    okMessage.value = ''
  }
)

// Detalle (resumen, `channel_note`) solo de lo que aún no ha salido; se pide de nuevo si el
// listado cambia (estado o recuentos).
const noticeVersion = computed(() => {
  const n = notice.value
  return n ? `${n.uuid}|${n.status}|${JSON.stringify(n.counts)}|${n.due_at ?? ''}` : ''
})
watch(
  noticeVersion,
  () => {
    const n = notice.value
    if (!n || (n.status !== 'held' && n.status !== 'pending')) return
    const cached = store.details.get(n.uuid)
    const same =
      cached &&
      cached.status === n.status &&
      JSON.stringify(cached.counts) === JSON.stringify(n.counts)
    if (!same) void store.fetchDetail(n.uuid, { force: true }).catch(() => undefined)
  },
  { immediate: true }
)

const heldInfo = computed(() => (notice.value ? heldCounts(notice.value, detail.value) : null))

const headline = computed(() => {
  const n = notice.value
  if (!n) return ''
  switch (n.status) {
    case 'held': {
      const info = heldInfo.value ?? { notices: 0, people: 0 }
      const people = t('activities.changeBanner.people', { n: info.people }, info.people)
      return t('activities.changeBanner.held', { n: info.notices, people }, info.notices)
    }
    case 'sent':
    case 'partial': {
      const count = n.counts.sent + n.counts.failed
      return n.released_via === 'app'
        ? t('activities.changeBanner.sentByYou', { n: count }, count)
        : t('activities.changeBanner.autoSent', { n: count }, count)
    }
    case 'day_sheet':
      return t('activities.changeBanner.autoDaySheet')
    case 'cancelled':
      return t('activities.changeBanner.cancelledNotice')
    default:
      return ''
  }
})

const summaryPeople = computed(() =>
  (detail.value?.summary?.people ?? []).map((p) => p.name).filter(Boolean).join(', ')
)
const remindersMoved = computed(() =>
  (detail.value?.summary?.reminders_rescheduled ?? []).map((r) =>
    t('activities.changeBanner.remindersMoved', {
      step: formatOffset(r.step_minutes, t),
      old: zonedClock(r.old_at, zone.value),
      new: zonedClock(r.new_at, zone.value),
    })
  )
)

// ─── Acciones ─────────────────────────────────────────────────────────────────

function afterAction(d: ChangeNoticeDetail) {
  store.setDetail(d)
  store.refreshAfterChange(props.tourUuid, null)
}

async function sendHeld() {
  const n = notice.value
  if (!n || busy.value) return
  busy.value = true
  errorMessage.value = ''
  try {
    afterAction(await api.send(n.uuid))
  } catch (e) {
    errorMessage.value = changeNoticeErrorMessage(e, t, 'notices.changes.errors.action')
    if (isStaleChangeNotice(e)) load()
  } finally {
    busy.value = false
  }
}

async function cancelNotice() {
  const n = notice.value
  if (!n || busy.value) return
  busy.value = true
  errorMessage.value = ''
  try {
    afterAction(await api.cancel(n.uuid))
    confirmOpen.value = false
  } catch (e) {
    confirmOpen.value = false
    errorMessage.value = changeNoticeErrorMessage(e, t, 'notices.changes.errors.action')
    if (isStaleChangeNotice(e)) load()
  } finally {
    busy.value = false
  }
}

function onSheetChanged() {
  store.refreshAfterChange(props.tourUuid, null)
}

function onNotified(res: NotifyExtraResponse) {
  notifyOpen.value = false
  store.setDetail(res.change)
  store.refreshAfterChange(props.tourUuid, props.activityUuid)
  const parts = [t('activities.notifyExtra.sent', { n: res.sent.length })]
  if (res.skipped.length) parts.push(t('activities.notifyExtra.skipped', { n: res.skipped.length }))
  okMessage.value = parts.join(' · ')
  if (okTimer) clearTimeout(okTimer)
  okTimer = setTimeout(() => {
    okMessage.value = ''
  }, 6000)
}

// Sondeo de 60 s mientras haya algo en espera (lo gestiona el store).
let releasePolling: (() => void) | null = null
onMounted(() => {
  releasePolling = store.subscribePolling()
})
onBeforeUnmount(() => {
  releasePolling?.()
  if (okTimer) clearTimeout(okTimer)
})
</script>

<template>
  <div>
    <div
      v-if="notice || errorMessage || canNotifyExtra || okMessage"
      class="space-y-2 mb-4"
      data-test="activity-change-notices"
    >
      <div
        v-if="notice"
        class="bg-bg-3 border border-line rounded-lg p-3"
        role="status"
        data-test="activity-change-banner"
        :data-notice-status="notice.status"
      >
        <div class="flex flex-wrap items-center gap-2">
          <p class="text-[11px] font-bold text-ink-2 tracking-[0.8px] uppercase">
            {{ t('notices.changes.title') }}
          </p>
          <StatusBadge
            :status="changeNoticeBadge(notice.status)"
            :label="changeStatusLabel(notice.status, t)"
            size="sm"
          />
        </div>
        <p
          class="text-[15px] font-semibold text-ink mt-1.5"
          data-test="activity-change-headline"
        >
          <I18nT
            v-if="notice.status === 'pending'"
            keypath="activities.changeBanner.autoPending"
            :plural="notice.counts.pending"
            tag="span"
          >
            <template #n>
              {{ notice.counts.pending }}
            </template>
            <template #time>
              <span
                class="font-time tnum"
                data-test="activity-change-time"
              >{{ zonedClock(notice.due_at, zone) }}</span>
            </template>
          </I18nT>
          <template v-else>
            {{ headline }}
          </template>
          <span
            v-if="(notice.status === 'sent' || notice.status === 'partial') && notice.counts.failed > 0"
            class="text-failed-fg"
            data-test="activity-change-failed"
          > · {{ t('activities.changeBanner.autoFailed', { n: notice.counts.failed }) }}</span>
        </p>
        <ChangeNoticeLine
          :notice="notice"
          class="text-[14px] text-ink-2 mt-0.5"
        />
        <p
          v-if="detail?.channel_note === 'email_fallback' && (notice.status === 'held' || notice.status === 'pending')"
          class="text-[13px] text-pending-fg bg-pending-bg rounded-sm px-2.5 py-1.5 mt-2"
          data-test="activity-change-email-fallback"
        >
          {{ t('activities.changeBanner.emailFallback') }}
        </p>

        <!-- Resumen del lote preparado (manual) -->
        <div
          v-if="notice.status === 'held' && detail?.summary"
          class="mt-2 space-y-0.5"
          data-test="activity-change-summary"
        >
          <p
            v-if="summaryPeople"
            class="text-[13px] text-ink-2 break-words"
          >
            {{ summaryPeople }}
          </p>
          <p
            v-for="line in remindersMoved"
            :key="line"
            class="text-[13px] text-ink-2 font-time tnum"
            data-test="activity-change-reminder"
          >
            {{ line }}
          </p>
          <p class="text-[13px] text-ink-2">
            {{ t('activities.changeBanner.heldDue') }}
          </p>
        </div>

        <div class="flex flex-wrap gap-2 mt-2.5">
          <template v-if="notice.status === 'held'">
            <BtnPrimary
              type="button"
              small
              class="min-h-[44px] lg:min-h-0 disabled:opacity-50 disabled:cursor-not-allowed"
              :disabled="busy || !online"
              :title="online ? undefined : t('pwa.offline.sendDisabled')"
              data-test="activity-change-send"
              @click="sendHeld"
            >
              {{ busy ? t('activities.changeBanner.sending') : t('activities.changeBanner.send') }}
            </BtnPrimary>
            <BtnSecondary
              type="button"
              small
              class="min-h-[44px] lg:min-h-0 disabled:opacity-50 disabled:cursor-not-allowed"
              :disabled="busy"
              data-test="activity-change-discard"
              @click="confirmOpen = true"
            >
              {{ t('activities.changeBanner.discard') }}
            </BtnSecondary>
          </template>
          <BtnSecondary
            v-else-if="notice.status === 'pending'"
            type="button"
            small
            class="min-h-[44px] lg:min-h-0 disabled:opacity-50 disabled:cursor-not-allowed"
            :disabled="busy"
            data-test="activity-change-cancel"
            @click="confirmOpen = true"
          >
            {{ t('activities.changeBanner.cancelSend') }}
          </BtnSecondary>
          <button
            type="button"
            class="min-h-[44px] lg:min-h-0 px-1 text-[14px] font-semibold text-olive hover:text-olive-strong bg-transparent border-none cursor-pointer"
            data-test="activity-change-detail"
            @click="sheetUuid = notice.uuid"
          >
            {{
              notice.status === 'held' || notice.status === 'pending'
                ? t('notices.changes.recipients.edit')
                : t('activities.changeBanner.viewDetail')
            }}
          </button>
        </div>
      </div>

      <BtnSecondary
        v-if="canNotifyExtra"
        type="button"
        small
        class="min-h-[44px] lg:min-h-0"
        data-test="activity-notify-extra"
        @click="notifyOpen = true"
      >
        {{ t('activities.notifyExtra.button') }}
      </BtnSecondary>

      <p
        v-if="okMessage"
        class="text-[13px] text-sent-fg bg-sent-bg rounded-sm px-2.5 py-1.5"
        role="status"
        data-test="activity-notify-extra-ok"
      >
        {{ okMessage }}
      </p>
      <p
        v-if="errorMessage"
        class="text-[13px] text-failed-fg"
        role="alert"
        data-test="activity-change-error"
      >
        {{ errorMessage }}
      </p>
    </div>

    <ChangeNoticeConfirm
      :show="confirmOpen"
      :busy="busy"
      :message="
        notice?.status === 'held'
          ? t('activities.changeBanner.discardConfirm')
          : t('activities.changeBanner.cancelConfirm')
      "
      :confirm-label="
        notice?.status === 'held'
          ? t('activities.changeBanner.discard')
          : t('activities.changeBanner.cancelSend')
      "
      @confirm="cancelNotice"
      @close="confirmOpen = false"
    />

    <ChangeNoticeSheet
      :show="!!sheetUuid"
      :change-uuid="sheetUuid"
      :tour-uuid="tourUuid"
      @close="sheetUuid = null"
      @changed="onSheetChanged"
    />

    <NotifyExtraModal
      :show="notifyOpen"
      :tour-uuid="tourUuid"
      :activity-uuid="activityUuid"
      :change="notifiable"
      @close="notifyOpen = false"
      @sent="onNotified"
    />
  </div>
</template>
