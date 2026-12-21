<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useOnlineStatus } from '@/composables/useOnlineStatus'
import {
  NoticeApiError,
  useNotices,
  type NoticeDetail,
  type NoticeEdit,
  type NoticeSelection,
} from '@/composables/useNotices'
import { useToursStore } from '@/stores/tours'
import { useNoticesStore } from '@/stores/notices'
import { useTmActionsStore } from '@/stores/tmActions'
import { useTmActionPresence } from '@/composables/useTmActionPresence'
import { actionClock, actionZone } from '@/utils/tmActionLink'
import { ApiError } from '@/utils/apiClient'
import type { ReminderChannel } from '@/utils/reminders'
import {
  blankRequiredTexts,
  expiresInLabel,
  isChangeOrigin,
  isExpiredByClock,
  isGroupedNotice,
  isStaleNotice,
  keepDirtyDrafts,
  noticeErrorMessage,
  noticeHeadline,
  noticeStatusLine,
  noticeSummary,
  normalizeSelection,
  originLabel,
  originTone,
  selectionEdit,
  textEdit,
  whatsappQuotaBlocked,
} from '@/utils/notices'
import NoticeSheetShell from './NoticeSheetShell.vue'
import NoticeComposer from './NoticeComposer.vue'
import NoticeChangeDetails from './NoticeChangeDetails.vue'
import { hasApiErrorCode } from '@/utils/notificationErrors'

/**
 * Hoja de un aviso (C2.2). Pendiente: canal, plantilla y destinatarios se guardan al momento
 * (PATCH solo del campo cambiado, para que la vista previa y el cupo se recalculen); los textos
 * son borradores locales que guarda el padre por uuid (sobreviven a cerrar y reabrir) y viajan
 * con "Enviar ahora" o con "Guardar textos". Cerrar con textos sin guardar pide confirmación.
 * Antes de enviar se confirma con el recuento y el canal. Enviado, descartado o caducado: solo
 * lectura con el motivo. Un 409 recarga el aviso y conserva los borradores aplicables.
 *
 * C4: si el aviso (de Cirium) espera el OK del TM por WhatsApp (`tm_action` pendiente), un banner
 * dice a qué hora saldrá solo y, mientras la hoja está abierta, la presencia pausa la cuenta atrás
 * (la misma regla que `TmActionSheet`). Con `externalPresence` la presencia la lleva quien abre la
 * hoja (la hoja de la acción, que sigue montada debajo). Un fallo de presencia no se enseña.
 */
const props = defineProps<{
  show: boolean
  noticeUuid: string | null
  tourUuid: string
  /** Borradores de texto de este aviso (por clave). */
  drafts?: Record<string, string>
  /** La presencia de la acción del TM ya la mantiene el padre (no se arranca otra). */
  externalPresence?: boolean
}>()
const emit = defineEmits<{
  close: []
  changed: [NoticeDetail]
  'update:drafts': [uuid: string, drafts: Record<string, string>]
}>()

const { t, locale } = useI18n()
// Sin red no se envía (spec PWA §4.3): el botón se desactiva y dice por qué.
const { online } = useOnlineStatus()
const api = useNotices()
const toursStore = useToursStore()
const noticesStore = useNoticesStore()
const tmActionsStore = useTmActionsStore()
const presence = useTmActionPresence()

const detail = ref<NoticeDetail | null>(null)
const loading = ref(false)
const loadError = ref('')
const busy = ref(false)
const actionError = ref('')
const confirm = ref<'send' | 'discard' | 'close' | null>(null)
const justSent = ref(false)

const drafts = computed(() => props.drafts ?? {})

function setDrafts(next: Record<string, string>) {
  const uuid = props.noticeUuid
  if (uuid) emit('update:drafts', uuid, next)
}

let request = 0

/**
 * Detalle desde `useNoticesStore`: el de la caché si lo hay (sin petición) o una petición
 * compartida con las tarjetas del panel. `force` (tras un 409/404) siempre lo pide de nuevo.
 */
async function load({
  keepError = false,
  force = false,
}: { keepError?: boolean; force?: boolean } = {}) {
  const uuid = props.noticeUuid
  if (!uuid) return
  const req = ++request
  loading.value = true
  loadError.value = ''
  if (!keepError) actionError.value = ''
  try {
    const data = await noticesStore.fetchDetail(uuid, { force })
    if (req !== request) return
    setDetail(data)
    if (force) emit('changed', data)
  } catch (e) {
    if (req !== request) return
    detail.value = null
    loadError.value = noticeErrorMessage(e, t, 'notices.errors.load')
    if (e instanceof ApiError && e.status === 403) void toursStore.loadTours()
  } finally {
    if (req === request) loading.value = false
  }
}

/** Nuevo estado del servidor sin perder los textos que el usuario aún no ha guardado. */
function setDetail(data: NoticeDetail) {
  detail.value = data
  const kept = data.preview ? keepDirtyDrafts(data.preview.editable_keys, drafts.value) : {}
  if (!sameDrafts(kept, drafts.value)) setDrafts(kept)
  if (data.status !== 'pending') confirm.value = null
}

function sameDrafts(a: Record<string, string>, b: Record<string, string>): boolean {
  const ka = Object.keys(a)
  return ka.length === Object.keys(b).length && ka.every((k) => a[k] === b[k])
}

watch(
  () => [props.show, props.noticeUuid] as const,
  ([show, uuid]) => {
    if (!show || !uuid) return
    confirm.value = null
    justSent.value = false
    actionError.value = ''
    if (detail.value?.uuid !== uuid) detail.value = null
    void load()
  },
  { immediate: true }
)

// ─── Derivados ────────────────────────────────────────────────────────────────

const preview = computed(() => detail.value?.preview ?? null)
const isPending = computed(() => detail.value?.status === 'pending' && !!preview.value)
const expiredByClock = computed(() => isExpiredByClock(detail.value?.expires_at ?? null))
const editable = computed(() => isPending.value && !expiredByClock.value)
const selection = computed(() => normalizeSelection(detail.value?.selection))
const channel = computed<ReminderChannel>(
  () => preview.value?.channel ?? detail.value?.channel ?? 'whatsapp'
)
const pendingTextEdit = computed(() =>
  preview.value ? textEdit(preview.value.editable_keys, drafts.value) : {}
)
const hasTextDrafts = computed(
  () => editable.value && Object.keys(pendingTextEdit.value).length > 0
)
const hasBlankTexts = computed(() => blankRequiredTexts(drafts.value).length > 0)
const reachable = computed(() => preview.value?.counts.reachable ?? 0)
const quotaBlocked = computed(() => whatsappQuotaBlocked(preview.value, channel.value))
const canSend = computed(
  () =>
    editable.value &&
    reachable.value > 0 &&
    !busy.value &&
    !hasBlankTexts.value &&
    !quotaBlocked.value &&
    online.value
)

const tone = computed(() =>
  originTone(detail.value?.origin ?? '') === 'orange'
    ? 'bg-brand-orange-dim text-brand-orange'
    : 'bg-acid-dim text-olive'
)
const expiresIn = computed(() =>
  detail.value && isPending.value ? expiresInLabel(detail.value.expires_at, t, locale.value) : null
)
const statusLine = computed(() =>
  detail.value ? noticeStatusLine(detail.value, t, locale.value) : ''
)
const channelName = computed(() => t(`reminders.channels.${channel.value}`))

/**
 * Aviso suelto de cambio o cancelación sin WhatsApp entre los canales: su plantilla aún no tiene
 * SID aprobado por Meta. El agrupado nunca va por WhatsApp (no lleva nota).
 */
const channelNote = computed(() => {
  const d = detail.value
  if (!d || !preview.value || !isChangeOrigin(d.origin) || isGroupedNotice(d)) return ''
  return preview.value.allowed_channels.includes('whatsapp') ? '' : t('notices.whatsappPending')
})

// ─── OK del TM por WhatsApp (C4) ─────────────────────────────────────────────

/** Acción del TM pendiente sobre este aviso (solo si el aviso sigue pendiente). */
const tmAction = computed(() => {
  const d = detail.value
  if (!d || d.status !== 'pending') return null
  return d.tm_action?.status === 'pending' ? d.tm_action : null
})

/** uuid con la presencia en marcha (no se reinicia si solo cambia la hora límite). */
let presenceUuid: string | null = null

watch(
  [() => props.show, () => tmAction.value?.uuid, () => props.externalPresence],
  ([show, uuid, external]) => {
    if (show && uuid && !external) {
      if (presenceUuid === uuid) return
      presenceUuid = uuid
      presence.start(uuid)
    } else if (presenceUuid !== null) {
      presenceUuid = null
      presence.stop()
    }
  },
  { immediate: true }
)

/** Último latido de esta acción (si la presencia es de esta hoja). */
const live = computed(() => {
  const p = presence.state.value
  return p && presence.active.value && presenceUuid === tmAction.value?.uuid ? p : null
})

watch(
  () => presence.state.value?.status,
  (status) => {
    if (!status || status === 'pending' || !tmAction.value || !presenceUuid) return
    // Resuelta mientras la mirabas (OK por WhatsApp, hora límite…): estado real del aviso.
    void load({ keepError: true, force: true })
    tmActionsStore.invalidate(props.tourUuid)
  }
)

// La hora se pinta en la zona de la acción (la de salida del vuelo): la trae `tm_action.timezone`.
// Si falta (backend anterior), la del detalle de la acción, y si tampoco (un admin que no es TM no
// puede pedirlo), la de la gira.
const tmActionDetailZone = ref<string | null>(null)
let zoneRequest = 0

watch(
  () => (tmAction.value && !tmAction.value.timezone ? tmAction.value.uuid : null),
  (uuid) => {
    const req = ++zoneRequest
    tmActionDetailZone.value = null
    if (!uuid) return
    const cached = tmActionsStore.details.get(uuid)
    if (cached) {
      tmActionDetailZone.value = actionZone(cached)
      return
    }
    tmActionsStore
      .fetchDetail(uuid)
      .then((d) => {
        if (req === zoneRequest) tmActionDetailZone.value = actionZone(d)
      })
      .catch(() => undefined)
  },
  { immediate: true }
)

const tmActionZone = computed(() => tmAction.value?.timezone || tmActionDetailZone.value)

const tourZone = computed(
  () =>
    toursStore.tours.find((tour) => tour.uuid === props.tourUuid)?.timezone ??
    toursStore.activeTour?.timezone ??
    null
)

/** Banner: «saldrá sola a las 10:55H» o «en pausa · como tarde a las 11:00H». */
const tmActionBanner = computed(() => {
  const a = tmAction.value
  if (!a) return null
  const p = live.value
  const paused = !!props.externalPresence || (p ? p.paused : a.paused)
  const deadline = p ? p.deadline_at : a.deadline_at
  const hard = p ? p.hard_deadline_at : a.hard_deadline_at
  const zone = tmActionZone.value || tourZone.value
  if (paused) {
    const time = actionClock(hard || deadline, zone)
    return { paused: true, key: time ? 'notices.tmAction.pausedUntil' : 'notices.tmAction.paused', time }
  }
  const time = actionClock(deadline || hard, zone)
  return time ? { paused: false, key: 'notices.tmAction.pending', time } : null
})

// ─── Acciones ─────────────────────────────────────────────────────────────────

async function run(fn: () => Promise<NoticeDetail>): Promise<boolean> {
  if (!detail.value || busy.value) return false
  busy.value = true
  actionError.value = ''
  try {
    const data = await fn()
    setDetail(data)
    emit('changed', data)
    return true
  } catch (e) {
    actionError.value = noticeErrorMessage(e, t, 'notices.errors.action')
    const status = e instanceof ApiError ? e.status : 0
    // 403: ya no administra la gira; se recargan las giras (el panel dejará de verse).
    if (status === 403) void toursStore.loadTours()
    // 409: el aviso ya no está como creíamos (enviado por otro admin, caducado...). 404: ya no
    // existe. En ambos casos se recarga para enseñar su estado real.
    if (isStaleNotice(e) || status === 404) await load({ keepError: true, force: true })
    // 409 `activity_unavailable` (la actividad se borró o ya no es elegible): el aviso sigue
    // pendiente en el servidor, así que el listado se refresca aparte.
    const unavailable =
      (e instanceof NoticeApiError && e.code === 'activity_unavailable') ||
      hasApiErrorCode(e, 'activity_unavailable')
    if (status === 409 && unavailable) {
      void noticesStore.load(props.tourUuid, { quiet: true }).catch(() => undefined)
    }
    return false
  } finally {
    busy.value = false
  }
}

function patch(edit: NoticeEdit) {
  const uuid = detail.value?.uuid
  if (!uuid) return
  return run(() => api.update(uuid, edit))
}

function onChannel(ch: ReminderChannel) {
  void patch({ channel: ch })
}

function onTemplate(slug: string) {
  void patch({ template_slug: slug })
}

function onSelection(next: NoticeSelection) {
  const diff = selectionEdit(selection.value, next)
  if (diff) void patch({ selection: diff })
}

function onDraft(key: string, value: string) {
  setDrafts({ ...drafts.value, [key]: value })
}

async function saveTexts(): Promise<boolean> {
  if (!hasTextDrafts.value || hasBlankTexts.value) return false
  return (await patch({ ...pendingTextEdit.value })) ?? false
}

async function send() {
  const uuid = detail.value?.uuid
  if (!uuid || hasBlankTexts.value) return
  const edit = pendingTextEdit.value
  const held = !!tmAction.value
  const ok = await run(() => api.send(uuid, Object.keys(edit).length ? { ...edit } : undefined))
  confirm.value = null
  if (ok) justSent.value = true
  // El backend cierra la acción del TM al enviar desde la app: el historial se refresca.
  if (ok && held) tmActionsStore.invalidate(props.tourUuid)
}

async function discard() {
  const uuid = detail.value?.uuid
  if (!uuid) return
  const held = !!tmAction.value
  const ok = await run(() => api.discard(uuid))
  confirm.value = null
  if (ok && held) tmActionsStore.invalidate(props.tourUuid)
}

/** Cualquier vía de cierre (×, overlay móvil, Esc...). Con textos sin guardar, se confirma. */
function requestClose() {
  if (hasTextDrafts.value && confirm.value !== 'close') {
    confirm.value = 'close'
    return
  }
  forceClose()
}

function forceClose() {
  confirm.value = null
  emit('close')
}

async function saveAndClose() {
  if (await saveTexts()) forceClose()
}
</script>

<template>
  <NoticeSheetShell
    :show="show"
    @close="requestClose"
  >
    <div data-test="notice-sheet">
      <!-- Cabecera (en móvil el cierre lo pone el overlay) -->
      <div class="flex items-start gap-3 mb-4">
        <div class="flex-1 min-w-0">
          <template v-if="detail">
            <span
              class="inline-block text-[12px] font-bold px-2 py-0.5 rounded-full mb-1.5"
              :class="tone"
              data-test="notice-origin"
            >{{ originLabel(detail.origin, t) }}</span>
            <p class="text-[16px] font-bold text-ink leading-snug break-words">
              {{ noticeHeadline(detail) }}
            </p>
            <p
              class="text-[15px] text-ink-2 mt-0.5 break-words"
              data-test="notice-summary"
            >
              {{ noticeSummary(detail, t) }}
            </p>
            <NoticeChangeDetails :notice="detail" />
            <p
              v-if="expiresIn"
              class="text-[13px] text-ink-3 mt-1"
              data-test="notice-expires"
            >
              {{ expiresIn }}
            </p>
          </template>
          <p
            v-else
            class="text-[16px] font-bold text-ink"
          >
            {{ t('notices.sheetTitle') }}
          </p>
        </div>
        <button
          type="button"
          class="hidden lg:flex items-center justify-center w-7 h-7 rounded-lg border border-line bg-glass text-ink-2 cursor-pointer hover:bg-glass-hover hover:text-ink flex-shrink-0"
          :aria-label="t('notices.close')"
          @click="requestClose"
        >
          ×
        </button>
      </div>

      <!-- Cargando -->
      <div
        v-if="loading && !detail"
        class="space-y-2"
        data-test="notice-sheet-loading"
      >
        <div class="h-10 bg-glass-2 rounded animate-pulse" />
        <div class="h-24 bg-glass-2 rounded animate-pulse" />
        <div class="h-16 bg-glass-2 rounded animate-pulse" />
      </div>

      <!-- Error de carga -->
      <div
        v-else-if="loadError && !detail"
        class="text-center py-4"
        data-test="notice-sheet-error"
      >
        <p class="text-[14px] text-failed-fg">
          {{ loadError }}
        </p>
        <button
          type="button"
          class="min-h-[44px] mt-1 text-[14px] font-semibold text-olive bg-transparent border-none cursor-pointer"
          data-test="notice-sheet-retry"
          @click="load({ force: true })"
        >
          {{ t('notices.retry') }}
        </button>
      </div>

      <template v-else-if="detail">
        <p
          v-if="actionError"
          class="text-[14px] text-failed-fg mb-3"
          role="alert"
          data-test="notice-action-error"
        >
          {{ actionError }}
        </p>

        <!-- Pendiente: editable -->
        <template v-if="isPending && preview">
          <div
            v-if="tmAction"
            class="mb-3"
            data-test="notice-tm-action"
          >
            <p
              v-if="tmActionBanner"
              class="text-[14px] rounded-sm px-2.5 py-1.5"
              :class="tmActionBanner.paused ? 'bg-scheduled-bg text-scheduled-fg' : 'bg-pending-bg text-pending-fg'"
              :data-paused="tmActionBanner.paused"
              data-test="notice-tm-action-banner"
            >
              <i18n-t
                :keypath="tmActionBanner.key"
                tag="span"
              >
                <template #time>
                  <span class="font-time tnum font-semibold">{{ tmActionBanner.time }}</span>
                </template>
              </i18n-t>
            </p>
            <p
              class="text-[13px] text-ink-2 mt-1"
              data-test="notice-tm-action-edit-note"
            >
              {{ t('notices.tmAction.editNote') }}
            </p>
          </div>
          <p
            v-if="expiredByClock"
            class="text-[14px] text-brand-orange mb-3"
            data-test="notice-expired-clock"
          >
            {{ t('notices.errors.notice_expired') }}
          </p>
          <NoticeComposer
            :preview="preview"
            :channel="channel"
            :template-slug="preview.template_slug"
            :drafts="drafts"
            :selection="selection"
            :tour-uuid="tourUuid"
            :disabled="!editable || busy"
            :refreshing="busy"
            :channel-note="channelNote"
            @update:channel="onChannel"
            @update:template-slug="onTemplate"
            @update:draft="onDraft"
            @update:selection="onSelection"
          />
          <button
            v-if="hasTextDrafts && editable"
            type="button"
            class="mt-3 min-h-[44px] lg:min-h-0 text-[14px] font-semibold text-olive bg-transparent border-none cursor-pointer p-0"
            :disabled="busy || hasBlankTexts"
            data-test="notice-save-texts"
            @click="saveTexts"
          >
            {{ t('notices.saveTexts') }}
          </button>
        </template>

        <!-- Solo lectura -->
        <div
          v-else
          class="space-y-3"
          data-test="notice-readonly"
        >
          <p
            v-if="justSent && detail.status === 'sent'"
            class="text-[15px] font-semibold text-olive"
            data-test="notice-sent-ok"
          >
            {{ t('notices.sentOk', { n: detail.recipients_count }, detail.recipients_count) }}
          </p>
          <p
            class="text-[14px] text-ink-2"
            data-test="notice-status-line"
          >
            {{ statusLine }}
          </p>
          <p
            v-if="detail.status === 'sent'"
            class="text-[14px] text-ink-3"
          >
            {{ t('notices.sentTo', { n: detail.recipients_count, channel: channelName }, detail.recipients_count) }}
          </p>
          <div
            v-if="detail.title || detail.message"
            class="bg-glass border border-line rounded-sm p-3"
          >
            <p
              v-if="detail.title"
              class="text-[15px] font-semibold text-ink mb-1 break-words"
            >
              {{ detail.title }}
            </p>
            <p class="text-[14px] text-ink-2 whitespace-pre-line break-words">
              {{ detail.message }}
            </p>
          </div>
        </div>
      </template>
    </div>

    <template
      v-if="detail && isPending"
      #footer
    >
      <!-- Cerrar con textos sin guardar -->
      <div
        v-if="confirm === 'close'"
        data-test="notice-confirm-close"
      >
        <p class="text-[15px] text-ink mb-2.5">
          {{ t('notices.closeConfirm') }}
        </p>
        <div class="flex flex-col lg:flex-row-reverse gap-2">
          <button
            type="button"
            class="w-full lg:flex-1 min-h-[48px] lg:min-h-[38px] rounded-sm bg-acid text-ink text-[15px] font-bold border-none cursor-pointer hover:bg-acid-light disabled:opacity-50"
            :disabled="busy || hasBlankTexts"
            data-test="notice-close-save"
            @click="saveAndClose"
          >
            {{ t('notices.saveAndClose') }}
          </button>
          <button
            type="button"
            class="w-full lg:flex-1 min-h-[44px] lg:min-h-[38px] rounded-sm bg-glass border border-line text-ink-2 text-[15px] font-medium cursor-pointer hover:text-ink"
            :disabled="busy"
            data-test="notice-close-anyway"
            @click="forceClose"
          >
            {{ t('notices.closeWithoutSaving') }}
          </button>
          <button
            type="button"
            class="w-full lg:flex-1 min-h-[44px] lg:min-h-[38px] rounded-sm bg-transparent border-none text-ink-3 text-[15px] cursor-pointer hover:text-ink"
            data-test="notice-close-cancel"
            @click="confirm = null"
          >
            {{ t('notices.keepEditing') }}
          </button>
        </div>
      </div>

      <!-- Confirmación de envío: recuento y canal -->
      <div
        v-else-if="confirm === 'send'"
        data-test="notice-confirm-send"
      >
        <p class="text-[15px] text-ink mb-2.5">
          {{ t('notices.confirmSend', { n: reachable, channel: channelName }, reachable) }}
        </p>
        <div class="flex gap-2">
          <button
            type="button"
            class="flex-1 min-h-[48px] lg:min-h-[38px] rounded-sm bg-glass border border-line text-ink-2 text-[15px] font-medium cursor-pointer hover:text-ink"
            :disabled="busy"
            @click="confirm = null"
          >
            {{ t('common.cancel') }}
          </button>
          <button
            type="button"
            class="flex-[2] min-h-[48px] lg:min-h-[38px] rounded-sm bg-acid text-ink text-[15px] font-bold border-none cursor-pointer hover:bg-acid-light disabled:opacity-50"
            :disabled="!canSend"
            :title="online ? undefined : t('pwa.offline.sendDisabled')"
            data-test="notice-confirm-send-yes"
            @click="send"
          >
            {{ busy ? t('notices.sending') : t('notices.send') }}
          </button>
        </div>
      </div>

      <!-- Confirmación de descarte -->
      <div
        v-else-if="confirm === 'discard'"
        data-test="notice-confirm-discard"
      >
        <p class="text-[15px] text-ink mb-2.5">
          {{ t('notices.discardConfirm') }}
        </p>
        <div class="flex gap-2">
          <button
            type="button"
            class="flex-1 min-h-[48px] lg:min-h-[38px] rounded-sm bg-glass border border-line text-ink-2 text-[15px] font-medium cursor-pointer hover:text-ink"
            :disabled="busy"
            @click="confirm = null"
          >
            {{ t('common.cancel') }}
          </button>
          <button
            type="button"
            class="flex-1 min-h-[48px] lg:min-h-[38px] rounded-sm bg-failed-bg text-failed-fg border border-[#FCA5A5] text-[15px] font-bold cursor-pointer disabled:opacity-50"
            :disabled="busy"
            data-test="notice-confirm-discard-yes"
            @click="discard"
          >
            {{ t('notices.discard') }}
          </button>
        </div>
      </div>

      <div
        v-else
        class="flex flex-col lg:flex-row-reverse gap-2"
      >
        <button
          type="button"
          class="w-full lg:flex-[2] min-h-[52px] lg:min-h-[38px] rounded-sm bg-acid text-ink text-[15px] lg:text-[14px] font-bold border-none cursor-pointer hover:bg-acid-light disabled:opacity-50 disabled:cursor-not-allowed"
          :disabled="!canSend"
          :title="online ? undefined : t('pwa.offline.sendDisabled')"
          data-test="notice-send"
          @click="confirm = 'send'"
        >
          {{ t('notices.send') }}
        </button>
        <button
          type="button"
          class="w-full lg:flex-1 min-h-[44px] lg:min-h-[38px] rounded-sm bg-glass border border-line text-ink-2 text-[15px] font-medium cursor-pointer hover:text-ink disabled:opacity-50"
          :disabled="busy"
          data-test="notice-discard"
          @click="confirm = 'discard'"
        >
          {{ t('notices.discard') }}
        </button>
      </div>
    </template>
  </NoticeSheetShell>
</template>
