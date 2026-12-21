<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { ciriumSummary, useTmActions, type TmActionDetail } from '@/composables/useTmActions'
import type { NoticeDetail } from '@/composables/useNotices'
import { useTmActionPresence } from '@/composables/useTmActionPresence'
import { useModalA11y } from '@/composables/useModalA11y'
import { useTmActionsStore } from '@/stores/tmActions'
import { useChangeNoticesStore } from '@/stores/changeNotices'
import { useNoticesStore } from '@/stores/notices'
import { channelLabel, zonedDateClock } from '@/utils/changeNotices'
import { formatOffset } from '@/utils/reminders'
import { ciriumKindBadge, tmActionBadge } from '@/utils/statusBadge'
import { RESEND_UNCONFIRMED } from '@/utils/tmActionLink'
import {
  ciriumChannel,
  ciriumHeadline,
  isTmActionConflict,
  tmActionBadgeLabel,
  tmActionClock,
  tmActionCountdown,
  tmActionErrorMessage,
  tmActionNoticesLine,
  tmActionResultLine,
  tmActionStatusLine,
} from '@/utils/tmActions'
import { actionZone } from '@/utils/tmActionLink'
import NoticeSheetShell from './NoticeSheetShell.vue'
import ChangeNoticeLine from './ChangeNoticeLine.vue'
import ChangeNoticeSheet from './ChangeNoticeSheet.vue'
import NoticeSheet from './NoticeSheet.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'

/**
 * Hoja del lote de una acción del TM (spec 2026-12-19-conector-acciones-tm-whatsapp §7.3, fase C3):
 * titular y estado, cuenta atrás (o pausa mientras la revisas), resumen de cambios, avisos por
 * canal, personas y recordatorios, «Ver y editar destinatarios» de cada cambio (reutiliza
 * `ChangeNoticeSheet`) y «Enviar ahora». No hay botón de rechazar: para no enviar algo, se descarta
 * o se deshace el cambio en la actividad. Mientras está abierta con la acción pendiente, la
 * presencia (`useTmActionPresence`) pausa la ejecución automática. Horas en la zona de la acción.
 *
 * C4 (`cirium_flight_notice`): vuelo y tipo de cambio, nueva salida, a cuántas personas se avisará
 * por canal y «Editar el aviso», que apila `NoticeSheet` encima sin desmontar esta hoja: la
 * presencia sigue en marcha aquí mientras editas (la del aviso no arranca otra).
 */
const props = defineProps<{ show: boolean; actionUuid: string | null; tourUuid: string }>()
const emit = defineEmits<{ close: [] }>()

const { t, locale } = useI18n()
const api = useTmActions()
const store = useTmActionsStore()
const changeNotices = useChangeNoticesStore()
const notices = useNoticesStore()
const presence = useTmActionPresence()

/** Acción que se ve: la pedida o, tras «Ver la más reciente», la que la sustituyó. */
const currentUuid = ref<string | null>(null)
const detail = ref<TmActionDetail | null>(null)
const loading = ref(false)
const loadError = ref('')
const actionError = ref('')
const busy = ref(false)
const noticeSheetUuid = ref<string | null>(null)
/** Borrador de Cirium abierto encima («Editar el aviso») y sus textos sin guardar. */
const ciriumNoticeUuid = ref<string | null>(null)
const ciriumDrafts = ref(new Map<string, Record<string, string>>())
const heading = ref<HTMLElement | null>(null)
let request = 0

function close() {
  emit('close')
}

// Con la hoja del cambio abierta encima, Escape solo cierra esa.
useModalA11y(
  () => props.show,
  heading,
  () => {
    if (!noticeSheetUuid.value && !ciriumNoticeUuid.value) close()
  }
)

async function load({ keepError = false }: { keepError?: boolean } = {}) {
  const uuid = currentUuid.value
  const req = ++request
  loadError.value = ''
  if (!keepError) actionError.value = ''
  if (!uuid) {
    detail.value = null
    return
  }
  if (detail.value?.uuid !== uuid) detail.value = store.details.get(uuid) ?? null
  loading.value = true
  try {
    const d = await store.fetchDetail(uuid)
    if (req !== request) return
    detail.value = d
  } catch (e) {
    if (req !== request) return
    loadError.value = tmActionErrorMessage(e, t, 'tmActions.errors.load')
  } finally {
    if (req === request) loading.value = false
  }
}

watch(
  [() => props.show, () => props.actionUuid],
  ([show, uuid]) => {
    if (!show) {
      request++
      noticeSheetUuid.value = null
      ciriumNoticeUuid.value = null
      ciriumDrafts.value = new Map()
      return
    }
    currentUuid.value = uuid
    detail.value = null
    void load()
  },
  { immediate: true }
)

// ─── Presencia (pausa de la cuenta atrás) ─────────────────────────────────────

/** uuid con la presencia en marcha (para no reiniciarla cuando solo cambia la hora límite). */
let presenceUuid: string | null = null

watch(
  [
    () => props.show,
    () => detail.value?.uuid,
    () => detail.value?.status,
    () => detail.value?.auto_execute,
  ],
  ([show, uuid, status, auto]) => {
    if (show && uuid && status === 'pending' && auto) {
      if (presenceUuid === uuid) return
      presenceUuid = uuid
      presence.start(uuid, detail.value?.heartbeat_seconds)
    } else if (presenceUuid !== null) {
      presenceUuid = null
      presence.stop()
    }
  },
  { immediate: true }
)

watch(
  () => presence.state.value,
  (p) => {
    const d = detail.value
    if (!p || !d || d.status !== 'pending') return
    if (p.status !== 'pending') {
      // Se ha resuelto mientras la mirabas (OK por WhatsApp, hora límite…): se recarga.
      void load({ keepError: true })
      store.invalidate(props.tourUuid)
      return
    }
    detail.value = {
      ...d,
      deadline_at: p.deadline_at,
      hard_deadline_at: p.hard_deadline_at,
      paused: p.paused,
    }
  }
)

// ─── Textos ───────────────────────────────────────────────────────────────────

const isResend = computed(() => detail.value?.type === RESEND_UNCONFIRMED)
const countdown = computed(() => (detail.value ? tmActionCountdown(detail.value) : null))
const statusLine = computed(() => (detail.value ? tmActionStatusLine(detail.value, t) : ''))
const resultLine = computed(() => (detail.value ? tmActionResultLine(detail.value, t) : ''))
const summary = computed(() => detail.value?.summary ?? {})
const changes = computed(() => summary.value.changes ?? [])
const remindersNow = computed(() => summary.value.reminders_now ?? [])
const remindersMoved = computed(() => summary.value.reminders_rescheduled ?? [])
const excluded = computed(() => summary.value.excluded ?? [])
/** «7 avisos de cambio · se enviarán en 4 WhatsApp y 1 email» (avisos y mensajes, sin mezclar). */
const noticesLine = computed(() => (detail.value ? tmActionNoticesLine(detail.value, t) : ''))

/** Personas por canal; los añadidos a mano llevan «Añadido». */
const peopleByChannel = computed(() => {
  const groups = new Map<string, { name: string; added: boolean }[]>()
  const people = Array.isArray(summary.value.people) ? summary.value.people : []
  for (const p of people) {
    const key = p.channel ?? 'none'
    const list = groups.get(key) ?? []
    list.push({ name: p.name, added: !!p.manual_added })
    groups.set(key, list)
  }
  return [...groups.entries()].map(([channel, people]) => ({
    channel,
    label: channelLabel(channel, t),
    people,
  }))
})

// ─── Cirium (C4) ──────────────────────────────────────────────────────────────

const cirium = computed(() => ciriumSummary(detail.value))
const CIRIUM_KINDS = ['delay', 'early', 'cancelled', 'diverted']
const ciriumKind = computed(() => {
  const kind = cirium.value?.kind
  return typeof kind === 'string' && CIRIUM_KINDS.includes(kind) ? kind : 'other'
})
const ciriumTitle = computed(() =>
  t('tmActions.cirium.title', {
    flight: cirium.value?.flight_number || t('tmActions.cirium.noFlightNumber'),
  })
)
/** Nueva salida (retraso o adelanto) en la zona de salida del vuelo, como el aviso al equipo. */
const ciriumNewDeparture = computed(() => {
  const c = cirium.value
  const d = detail.value
  if (!c || !d || (ciriumKind.value !== 'delay' && ciriumKind.value !== 'early')) return ''
  return zonedDateClock(c.expected_departure, c.timezone || actionZone(d), locale.value)
})
/** «Avisará a 6 personas por WhatsApp» (pendiente) o «6 personas del vuelo por email». */
const ciriumPeopleLine = computed(() => {
  const c = cirium.value
  if (!c || typeof c.people !== 'number') return ''
  const n = c.people
  const people =
    detail.value?.status === 'pending'
      ? t('tmActions.cirium.people', { n }, n)
      : t('tmActions.cirium.peopleDone', { n }, n)
  // Ya ejecutada con caída a email (sin cupo al dar el OK): el summary es la foto de la
  // propuesta y diría WhatsApp; manda lo que pasó de verdad.
  const fellBackToEmail =
    detail.value?.status !== 'pending' && (detail.value?.result?.email_fallback ?? 0) > 0
  const channel = fellBackToEmail ? 'email' : ciriumChannel(c.by_channel)
  return channel
    ? t('tmActions.cirium.peopleChannel', { people, via: t(`tmActions.cirium.via.${channel}`) })
    : people
})
/** Titular en el idioma de la app (Cirium); el del backend solo está en español. */
const headline = computed(() => {
  const d = detail.value
  if (!d) return ''
  return ciriumHeadline(cirium.value, d.headline, t) || t('tmActions.untitled')
})
const ciriumCanEdit = computed(
  () => detail.value?.status === 'pending' && !!cirium.value?.notice_uuid
)
const ciriumOpenDrafts = computed(() =>
  ciriumNoticeUuid.value ? ciriumDrafts.value.get(ciriumNoticeUuid.value) ?? {} : {}
)

function openCiriumNotice() {
  const uuid = cirium.value?.notice_uuid
  if (uuid) ciriumNoticeUuid.value = uuid
}

function onCiriumDrafts(uuid: string, next: Record<string, string>) {
  const map = new Map(ciriumDrafts.value)
  if (Object.keys(next).length) map.set(uuid, next)
  else map.delete(uuid)
  ciriumDrafts.value = map
}

/** Enviado o descartado desde el aviso: el backend cierra la acción; se recarga todo. */
function onCiriumNoticeChanged(d: NoticeDetail) {
  const before = notices.items.find((n) => n.uuid === d.uuid)?.status
  notices.setDetail(d)
  if (d.status === 'pending') return
  onCiriumDrafts(d.uuid, {})
  void load({ keepError: true })
  store.invalidate(props.tourUuid)
  if (before !== undefined && before !== d.status && notices.tourUuid === props.tourUuid) {
    void notices.load(props.tourUuid, { quiet: true }).catch(() => undefined)
  }
}

function onCiriumNoticeClose() {
  ciriumNoticeUuid.value = null
  void load()
  store.invalidate(props.tourUuid)
}

/** Título de una actividad del lote (para los recordatorios reprogramados). */
function activityTitle(activityUuid: string): string {
  return (
    changes.value.find((c) => c.activity_uuid === activityUuid)?.title ??
    remindersNow.value.find((r) => r.activity_uuid === activityUuid)?.title ??
    ''
  )
}

function zonedWhen(iso: string): string {
  return detail.value ? zonedDateClock(iso, actionZone(detail.value), locale.value) : ''
}

/** Actividades del lote, sin repetir, para «descártalo o deshaz el cambio». */
const activities = computed(() => {
  const seen = new Set<string>()
  const list: { uuid: string; title: string }[] = []
  for (const c of [...changes.value, ...remindersNow.value]) {
    if (seen.has(c.activity_uuid)) continue
    seen.add(c.activity_uuid)
    list.push({ uuid: c.activity_uuid, title: c.title })
  }
  return list
})

/** Hora hasta la que se puede descartar algo: la límite (o la segura si está en pausa). */
const skipTime = computed(() => {
  const d = detail.value
  if (!d) return ''
  return tmActionClock(d, d.paused ? d.hard_deadline_at : d.deadline_at || d.hard_deadline_at)
})

/** Cambios del lote con el nombre de su actividad, si el listado de avisos lo conoce. */
const changeNoticeRows = computed(() =>
  (detail.value?.change_notice_uuids ?? []).map((uuid, i) => {
    const known =
      changeNotices.details.get(uuid) ??
      changeNotices.heldItems.find((n) => n.uuid === uuid) ??
      changeNotices.items.find((n) => n.uuid === uuid)
    return { uuid, title: known?.activity.title ?? t('tmActions.changeN', { n: i + 1 }) }
  })
)

/** La acción que sustituyó a esta (`superseded_by`), si la hay. */
const newer = computed(() => {
  const d = detail.value
  if (!d || d.status !== 'superseded' || !d.superseded_by) return null
  return d.superseded_by
})

function openNewer() {
  if (!newer.value) return
  currentUuid.value = newer.value
  detail.value = null
  void load()
}

// ─── Acciones ─────────────────────────────────────────────────────────────────

async function approve() {
  const d = detail.value
  if (!d || busy.value || d.status !== 'pending') return
  busy.value = true
  actionError.value = ''
  // Gira en la que se pulsó: si cambias de gira con el envío en curso, la respuesta no se mete en
  // el historial (ni en la hoja) de la nueva.
  const tour = props.tourUuid
  try {
    const updated = await api.approveAction(d.uuid, d.version)
    if (props.tourUuid !== tour) return
    store.setDetail(updated, tour)
    if (currentUuid.value === updated.uuid) detail.value = updated
    store.invalidate(tour)
    changeNotices.refreshAfterChange(tour, null)
  } catch (e) {
    if (props.tourUuid !== tour) return
    actionError.value = tmActionErrorMessage(e, t, 'tmActions.errors.approve', d.type)
    // `action_stale` (el lote ha cambiado) o `action_not_pending`: se enseña el estado real.
    if (isTmActionConflict(e)) {
      await load({ keepError: true })
      store.invalidate(props.tourUuid)
    }
  } finally {
    busy.value = false
  }
}

/** Al volver de editar destinatarios, la versión ha cambiado (rebase): se recarga el detalle. */
function onNoticeSheetClose() {
  noticeSheetUuid.value = null
  void load()
  store.invalidate(props.tourUuid)
}

function onNoticeChanged() {
  changeNotices.refreshAfterChange(props.tourUuid, null)
}
</script>

<template>
  <NoticeSheetShell
    :show="show"
    @close="close"
  >
    <div data-test="tm-action-sheet">
      <h2
        ref="heading"
        tabindex="-1"
        class="text-[16px] font-bold text-ink outline-none pr-8"
      >
        {{ t('tmActions.sheetTitle') }}
      </h2>

      <div
        v-if="loading && !detail"
        class="space-y-2 mt-3"
        data-test="tm-sheet-loading"
      >
        <div class="h-12 bg-bg-4 rounded-sm animate-pulse" />
        <div class="h-24 bg-bg-4 rounded-sm animate-pulse" />
      </div>

      <div
        v-else-if="loadError && !detail"
        class="mt-3"
      >
        <p
          class="text-[14px] text-failed-fg"
          role="alert"
          data-test="tm-sheet-error"
        >
          {{ loadError }}
        </p>
        <button
          type="button"
          class="min-h-[44px] mt-1 text-[14px] font-semibold text-olive hover:text-olive-strong bg-transparent border-none cursor-pointer"
          data-test="tm-sheet-retry"
          @click="load()"
        >
          {{ t('notices.retry') }}
        </button>
      </div>

      <template v-else-if="detail">
        <div class="mt-2 flex flex-wrap items-center gap-2">
          <StatusBadge
            :status="tmActionBadge(detail.status)"
            :label="tmActionBadgeLabel(detail.status, t)"
            size="sm"
          />
          <p
            class="text-[15px] font-semibold text-ink min-w-0 break-words"
            data-test="tm-sheet-headline"
          >
            {{ headline }}
          </p>
        </div>

        <!-- Cuenta atrás (pendiente) -->
        <p
          v-if="countdown"
          class="text-[14px] mt-2 rounded-sm px-2.5 py-1.5"
          :class="detail.paused ? 'bg-scheduled-bg text-scheduled-fg' : 'bg-pending-bg text-pending-fg'"
          data-test="tm-sheet-countdown"
        >
          <i18n-t
            :keypath="countdown.key"
            tag="span"
          >
            <template #time>
              <span class="font-time tnum font-semibold">{{ countdown.time }}</span>
            </template>
          </i18n-t>
        </p>

        <!-- Resuelta -->
        <template v-if="statusLine">
          <p
            class="text-[14px] text-ink mt-2"
            data-test="tm-sheet-status"
          >
            {{ statusLine }}
          </p>
          <button
            v-if="newer"
            type="button"
            class="min-h-[44px] lg:min-h-0 text-[14px] font-semibold text-olive hover:text-olive-strong bg-transparent border-none cursor-pointer p-0"
            data-test="tm-sheet-newer"
            @click="openNewer"
          >
            {{ t('tmActions.seeNewer') }}
          </button>
          <p
            v-if="resultLine"
            class="text-[13px] text-ink-2 mt-1"
            data-test="tm-sheet-result"
          >
            {{ resultLine }}
          </p>
        </template>

        <!-- Cambio de vuelo (C4) -->
        <section
          v-if="cirium"
          class="mt-4 bg-bg-2 border border-line rounded-sm px-3 py-2.5"
          data-test="tm-sheet-cirium"
        >
          <div class="flex flex-wrap items-center gap-2">
            <p
              class="text-[15px] font-semibold text-ink break-words min-w-0"
              data-test="tm-sheet-cirium-flight"
            >
              {{ ciriumTitle }}
              <span
                v-if="cirium.route"
                class="font-normal text-ink-2"
              >· {{ cirium.route }}</span>
            </p>
            <StatusBadge
              :status="ciriumKindBadge(ciriumKind)"
              :label="t(`tmActions.cirium.kind.${ciriumKind}`)"
              size="sm"
              data-test="tm-sheet-cirium-kind"
            />
          </div>
          <p
            v-if="ciriumNewDeparture"
            class="text-[14px] text-ink mt-1"
            data-test="tm-sheet-cirium-departure"
          >
            <i18n-t
              keypath="tmActions.cirium.newDeparture"
              tag="span"
            >
              <template #time>
                <span class="font-time tnum font-semibold">{{ ciriumNewDeparture }}</span>
              </template>
            </i18n-t>
          </p>
          <p
            v-if="ciriumPeopleLine"
            class="text-[14px] text-ink mt-1"
            data-test="tm-sheet-cirium-people"
          >
            {{ ciriumPeopleLine }}
          </p>
          <p
            v-if="detail.status === 'pending' && cirium.email_fallback_expected"
            class="text-[13px] mt-1.5 rounded-sm px-2 py-1 bg-pending-bg text-pending-fg"
            data-test="tm-sheet-cirium-no-quota"
          >
            {{ t('tmActions.cirium.noQuota') }}
          </p>
          <p
            v-if="ciriumCanEdit && skipTime"
            class="text-[13px] text-ink-2 mt-2"
            data-test="tm-sheet-cirium-skip"
          >
            <i18n-t
              keypath="tmActions.cirium.howToSkip"
              tag="span"
            >
              <template #time>
                <span class="font-time tnum">{{ skipTime }}</span>
              </template>
            </i18n-t>
          </p>
          <button
            v-if="ciriumCanEdit"
            type="button"
            class="mt-1 min-h-[44px] lg:min-h-0 text-[14px] font-semibold text-olive hover:text-olive-strong bg-transparent border-none cursor-pointer p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive rounded-sm"
            data-test="tm-sheet-cirium-edit"
            @click="openCiriumNotice"
          >
            {{ t('tmActions.cirium.edit') }}
          </button>
        </section>

        <!-- Cambios -->
        <section
          v-if="changes.length"
          class="mt-4"
          data-test="tm-sheet-changes"
        >
          <p class="text-[12px] font-bold text-ink-2 tracking-[1px] uppercase mb-1.5">
            {{ t('tmActions.changes') }}
          </p>
          <ul class="space-y-1.5">
            <li
              v-for="(c, i) in changes"
              :key="`${c.activity_uuid}-${i}`"
              class="bg-bg-2 border border-line rounded-sm px-3 py-2"
            >
              <p class="text-[14px] font-semibold text-ink break-words">
                {{ c.title }}
              </p>
              <ChangeNoticeLine
                :notice="c"
                class="text-[13px] text-ink-2"
              />
            </li>
          </ul>
        </section>

        <!-- Avisos y personas por canal -->
        <section
          v-if="noticesLine || peopleByChannel.length"
          class="mt-4"
          data-test="tm-sheet-notices"
        >
          <p class="text-[12px] font-bold text-ink-2 tracking-[1px] uppercase mb-1.5">
            {{ t('tmActions.notices') }}
          </p>
          <p
            v-if="noticesLine"
            class="text-[14px] text-ink"
          >
            {{ noticesLine }}
          </p>
          <ul class="mt-1 space-y-1">
            <li
              v-for="g in peopleByChannel"
              :key="g.channel"
              class="text-[13px] text-ink-2 break-words"
              data-test="tm-sheet-people"
            >
              <span class="font-semibold text-ink">{{ g.label }}:</span>
              <template
                v-for="(p, j) in g.people"
                :key="`${g.channel}-${j}`"
              >
                {{ j ? ', ' : ' ' }}{{ p.name
                }}<span
                  v-if="p.added"
                  class="ml-1 text-olive font-semibold"
                >({{ t('tmActions.added') }})</span>
              </template>
            </li>
            <li
              v-if="excluded.length"
              class="text-[13px] text-ink-2 break-words"
              data-test="tm-sheet-excluded"
            >
              <span class="font-semibold text-ink">{{ t('tmActions.removed') }}:</span>
              {{ excluded.map((p) => p.name).join(', ') }}
            </li>
          </ul>
        </section>

        <!-- Recordatorios que tocaba enviar ya -->
        <section
          v-if="remindersNow.length"
          class="mt-4"
          data-test="tm-sheet-reminders-now"
        >
          <p class="text-[12px] font-bold text-ink-2 tracking-[1px] uppercase mb-1.5">
            {{ t('tmActions.remindersNow') }}
          </p>
          <ul class="space-y-1">
            <li
              v-for="(r, i) in remindersNow"
              :key="`${r.activity_uuid}-${i}`"
              class="text-[14px] text-ink break-words"
            >
              {{ r.title }}
              <span class="text-ink-2">· {{ t('tmActions.stepBefore', { offset: formatOffset(r.step_minutes, t) }) }}</span>
            </li>
          </ul>
        </section>

        <!-- Recordatorios reprogramados -->
        <section
          v-if="remindersMoved.length"
          class="mt-4"
          data-test="tm-sheet-reminders-moved"
        >
          <p class="text-[12px] font-bold text-ink-2 tracking-[1px] uppercase mb-1.5">
            {{ t('tmActions.remindersMoved') }}
          </p>
          <ul class="space-y-1">
            <li
              v-for="(r, i) in remindersMoved"
              :key="`${r.activity_uuid}-${i}`"
              class="text-[14px] text-ink break-words"
            >
              <span v-if="activityTitle(r.activity_uuid)">{{ activityTitle(r.activity_uuid) }} · </span>
              <span class="text-ink-2">{{ t('tmActions.stepBefore', { offset: formatOffset(r.step_minutes, t) }) }}</span>
              <span class="block text-[13px] text-ink-2">
                <span class="font-time tnum">{{ zonedWhen(r.old_at) }}</span>
                →
                <span class="font-time tnum text-ink">{{ zonedWhen(r.new_at) }}</span>
              </span>
            </li>
          </ul>
        </section>

        <!-- Destinatarios de cada cambio -->
        <section
          v-if="changeNoticeRows.length && detail.status === 'pending'"
          class="mt-4"
          data-test="tm-sheet-change-notices"
        >
          <ul class="space-y-1">
            <li
              v-for="row in changeNoticeRows"
              :key="row.uuid"
            >
              <button
                type="button"
                class="w-full text-left min-h-[44px] flex items-center justify-between gap-2 bg-bg-2 hover:bg-bg-4 border border-line rounded-sm px-3 py-2 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
                data-test="tm-sheet-edit-recipients"
                @click="noticeSheetUuid = row.uuid"
              >
                <span class="text-[14px] text-ink truncate min-w-0">{{ row.title }}</span>
                <span class="flex-shrink-0 text-[14px] font-semibold text-olive">
                  {{ t('notices.changes.recipients.edit') }}
                </span>
              </button>
            </li>
          </ul>
        </section>

        <!-- Cómo no enviar algo (no hay «Rechazar») -->
        <div
          v-if="detail.status === 'pending' && !isResend && !cirium && skipTime"
          class="mt-4"
          data-test="tm-sheet-how-to-skip"
        >
          <p class="text-[13px] text-ink-2">
            <i18n-t
              keypath="tmActions.howToSkip"
              tag="span"
            >
              <template #time>
                <span class="font-time tnum">{{ skipTime }}</span>
              </template>
            </i18n-t>
          </p>
          <ul
            v-if="activities.length"
            class="mt-1 flex flex-wrap gap-x-3"
          >
            <li
              v-for="a in activities"
              :key="a.uuid"
            >
              <RouterLink
                :to="{ path: '/events', query: { activity: a.uuid } }"
                class="inline-flex items-center min-h-[44px] lg:min-h-0 text-[14px] font-semibold text-olive hover:text-olive-strong"
                data-test="tm-sheet-activity-link"
              >
                {{ a.title }} →
              </RouterLink>
            </li>
          </ul>
        </div>

        <p
          v-if="actionError"
          class="text-[13px] text-failed-fg mt-3"
          role="alert"
          data-test="tm-sheet-action-error"
        >
          {{ actionError }}
        </p>
      </template>
    </div>

    <template #footer>
      <div class="flex flex-wrap gap-2 justify-end">
        <BtnSecondary
          type="button"
          class="min-h-[44px] lg:min-h-0"
          data-test="tm-sheet-close"
          @click="close"
        >
          {{ t('notices.changes.recipients.close') }}
        </BtnSecondary>
        <BtnPrimary
          v-if="detail?.status === 'pending'"
          type="button"
          class="min-h-[44px] lg:min-h-0 disabled:opacity-50 disabled:cursor-not-allowed"
          :disabled="busy || loading"
          data-test="tm-sheet-approve"
          @click="approve"
        >
          {{
            busy
              ? t('tmActions.sending')
              : isResend
                ? t('tmActions.resendNow')
                : cirium
                  ? t('tmActions.cirium.approve')
                  : t('tmActions.sendNow')
          }}
        </BtnPrimary>
      </div>
    </template>
  </NoticeSheetShell>

  <!-- Fuera de la hoja: el modal del cambio se apila encima, no dentro de su scroll. -->
  <ChangeNoticeSheet
    :show="!!noticeSheetUuid"
    :change-uuid="noticeSheetUuid"
    :tour-uuid="tourUuid"
    @close="onNoticeSheetClose"
    @changed="onNoticeChanged"
  />
  <!-- «Editar el aviso» (C4): la presencia la mantiene esta hoja, que sigue montada debajo. -->
  <NoticeSheet
    :show="!!ciriumNoticeUuid"
    :notice-uuid="ciriumNoticeUuid"
    :tour-uuid="tourUuid"
    :drafts="ciriumOpenDrafts"
    external-presence
    @close="onCiriumNoticeClose"
    @changed="onCiriumNoticeChanged"
    @update:drafts="onCiriumDrafts"
  />
</template>
