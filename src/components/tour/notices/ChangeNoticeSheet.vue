<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  useChangeNotices,
  type ChangeNoticeDetail,
  type ChangeNoticePerson,
  type ChangeNoticeRecipientsEdit,
} from '@/composables/useChangeNotices'
import type { ContactListItem } from '@/composables/useNotifications'
import { useChangeNoticesStore } from '@/stores/changeNotices'
import { useModalA11y } from '@/composables/useModalA11y'
import {
  changeNoticeErrorMessage,
  changeStatusLabel,
  channelLabel,
  isStaleChangeNotice,
  personStatusLabel,
  zonedClock,
} from '@/utils/changeNotices'
import { changeNoticeBadge, changePersonBadge } from '@/utils/statusBadge'
import NoticeSheetShell from './NoticeSheetShell.vue'
import TourContactPicker from './TourContactPicker.vue'
import ChangeNoticeLine from './ChangeNoticeLine.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'

/**
 * Hoja de detalle de un aviso de cambio (spec 2026-12-19, §5.14 y §5.15): personas con canal,
 * estado y confirmación (sin teléfonos ni importes) y, mientras el aviso no ha salido, «Quitar»,
 * «Volver a añadir» y «Añadir persona» (contactos de la gira; solo reciben este aviso). Se abre
 * desde el banner de la ficha y desde la pestaña Avisos.
 */
const props = defineProps<{ show: boolean; changeUuid: string | null; tourUuid: string }>()
const emit = defineEmits<{ close: []; changed: [detail: ChangeNoticeDetail] }>()

const { t } = useI18n()
const api = useChangeNotices()
const store = useChangeNoticesStore()

const detail = ref<ChangeNoticeDetail | null>(null)
const loading = ref(false)
const loadError = ref('')
const actionError = ref('')
const busy = ref(false)
const adding = ref(false)
/** Contactos añadidos desde esta hoja (el detalle no trae el uuid del contacto). */
const addedContacts = ref<string[]>([])
const heading = ref<HTMLElement | null>(null)
let request = 0

function close() {
  emit('close')
}

useModalA11y(() => props.show, heading, close)

async function load() {
  const uuid = props.changeUuid
  const req = ++request
  loadError.value = ''
  if (!uuid) {
    detail.value = null
    return
  }
  const cached = store.details.get(uuid)
  detail.value = cached ?? null
  loading.value = true
  try {
    const d = await store.fetchDetail(uuid, { force: true })
    if (req !== request) return
    detail.value = d
  } catch (e) {
    if (req !== request) return
    loadError.value = changeNoticeErrorMessage(e, t, 'notices.changes.errors.load')
  } finally {
    if (req === request) loading.value = false
  }
}

watch(
  () => [props.show, props.changeUuid] as const,
  ([show]) => {
    actionError.value = ''
    adding.value = false
    addedContacts.value = []
    if (show) void load()
    else request++
  },
  { immediate: true }
)

const zone = computed(() => detail.value?.activity?.timezone ?? null)
const active = computed(() => (detail.value?.people ?? []).filter((p) => p.status !== 'excluded'))
const excluded = computed(() => (detail.value?.people ?? []).filter((p) => p.status === 'excluded'))
/** Ningún botón de edición si el aviso ya salió (solo con algo en espera o preparado). */
const canEdit = computed(
  () => detail.value?.status === 'held' || detail.value?.status === 'pending'
)
/** A un aviso de cambio de personas («ya no vas») no se le añade nadie (409 `notice_not_addable`). */
const canAdd = computed(() => canEdit.value && detail.value?.kind !== 'audience')
const excludeUuids = computed(() => {
  const own = (detail.value?.people ?? [])
    .map((p) => (p as ChangeNoticePerson & { contact_uuid?: string | null }).contact_uuid)
    .filter((u): u is string => !!u)
  return [...own, ...addedContacts.value]
})
const presentNames = computed(
  () => new Set((detail.value?.people ?? []).map((p) => p.name.trim().toLowerCase()))
)

function personMeta(p: ChangeNoticePerson): string[] {
  const lines: string[] = []
  if (p.added_by_name && p.added_at) {
    lines.push(
      t('notices.changes.recipients.addedBy', {
        name: p.added_by_name,
        time: zonedClock(p.added_at, zone.value),
      })
    )
  }
  if (p.excluded_by_name && p.excluded_at && p.status === 'excluded') {
    lines.push(
      t('notices.changes.recipients.removedBy', {
        name: p.excluded_by_name,
        time: zonedClock(p.excluded_at, zone.value),
      })
    )
  }
  if (p.status === 'sent' && p.released_by_name && p.sent_at) {
    lines.push(
      t('notices.changes.recipients.sentBy', {
        name: p.released_by_name,
        time: zonedClock(p.sent_at, zone.value),
      })
    )
  }
  return lines
}

async function edit(body: ChangeNoticeRecipientsEdit, contactUuid?: string) {
  const uuid = props.changeUuid
  if (!uuid || busy.value) return
  busy.value = true
  actionError.value = ''
  try {
    const d = await api.editRecipients(uuid, body)
    if (uuid !== props.changeUuid) return
    store.setDetail(d)
    detail.value = d
    if (contactUuid) addedContacts.value = [...addedContacts.value, contactUuid]
    emit('changed', d)
  } catch (e) {
    actionError.value = changeNoticeErrorMessage(e, t, 'notices.changes.errors.action')
    if (isStaleChangeNotice(e)) void load()
  } finally {
    busy.value = false
  }
}

function remove(p: ChangeNoticePerson) {
  void edit({ remove: [p.item_uuid] })
}

function addBack(p: ChangeNoticePerson) {
  void edit({ add_back: [p.item_uuid] })
}

function add(c: ContactListItem) {
  void edit({ add: [c.uuid] }, c.uuid)
}

/** El detalle no trae el uuid del contacto: quien ya está se descarta también por nombre. */
function pickable(c: ContactListItem): boolean {
  return !presentNames.value.has((c.full_name || '').trim().toLowerCase())
}
</script>

<template>
  <NoticeSheetShell
    :show="show"
    @close="close"
  >
    <div data-test="change-notice-sheet">
      <h2
        ref="heading"
        tabindex="-1"
        class="text-[16px] font-bold text-ink outline-none pr-8"
      >
        {{ t('notices.changes.recipients.title') }}
      </h2>

      <div
        v-if="loading && !detail"
        class="space-y-2 mt-3"
        data-test="change-sheet-loading"
      >
        <div class="h-12 bg-bg-4 rounded-sm animate-pulse" />
        <div class="h-12 bg-bg-4 rounded-sm animate-pulse" />
      </div>

      <p
        v-else-if="loadError && !detail"
        class="text-[14px] text-failed-fg mt-3"
        role="alert"
        data-test="change-sheet-error"
      >
        {{ loadError }}
      </p>

      <template v-else-if="detail">
        <div class="mt-2 flex flex-wrap items-center gap-2">
          <p class="text-[15px] font-semibold text-ink min-w-0 break-words">
            {{ detail.activity.title }}
          </p>
          <StatusBadge
            :status="changeNoticeBadge(detail.status)"
            :label="changeStatusLabel(detail.status, t)"
            size="sm"
          />
        </div>
        <ChangeNoticeLine
          :notice="detail"
          class="text-[14px] text-ink-2 mt-1"
        />
        <p
          v-if="detail.channel_note === 'email_fallback'"
          class="text-[13px] text-pending-fg bg-pending-bg rounded-sm px-2.5 py-1.5 mt-2"
          data-test="change-sheet-email-fallback"
        >
          {{ t('activities.changeBanner.emailFallback') }}
        </p>
        <p
          v-if="canEdit"
          class="text-[13px] text-ink-2 mt-2"
          data-test="change-sheet-no-wait"
        >
          {{ t('notices.changes.recipients.noWait') }}
        </p>

        <p
          v-if="actionError"
          class="text-[13px] text-failed-fg mt-2"
          role="alert"
          data-test="change-sheet-action-error"
        >
          {{ actionError }}
        </p>

        <p
          v-if="active.length === 0 && excluded.length === 0"
          class="text-[14px] text-ink-2 mt-3"
          data-test="change-sheet-empty"
        >
          {{ t('notices.changes.recipients.empty') }}
        </p>

        <ul
          v-if="active.length"
          class="mt-3 space-y-1.5"
        >
          <li
            v-for="p in active"
            :key="p.item_uuid"
            class="flex items-start gap-2 bg-bg-2 border border-line rounded-sm px-2.5 py-2"
            data-test="change-person"
          >
            <div class="flex-1 min-w-0">
              <p class="text-[14px] text-ink truncate">
                {{ p.name }}
              </p>
              <div class="flex flex-wrap items-center gap-1.5 mt-1">
                <span
                  class="text-[12px] text-ink-2"
                  data-test="change-person-channel"
                >{{ channelLabel(p.channel, t) }}</span>
                <StatusBadge
                  :status="changePersonBadge(p.status)"
                  :label="personStatusLabel(p.status, t)"
                  size="sm"
                />
                <StatusBadge
                  v-if="p.confirmation"
                  :status="p.confirmation === 'confirmed' ? 'sent' : 'pending'"
                  :label="t(`notices.changes.confirmation.${p.confirmation}`)"
                  size="sm"
                  data-test="change-person-confirmation"
                />
              </div>
              <p
                v-for="line in personMeta(p)"
                :key="line"
                class="text-[12px] text-ink-2 mt-0.5 font-time tnum"
                data-test="change-person-meta"
              >
                {{ line }}
              </p>
            </div>
            <button
              v-if="p.editable && canEdit"
              type="button"
              class="flex-shrink-0 min-h-[44px] lg:min-h-0 px-2 text-[13px] font-semibold text-olive hover:text-olive-strong bg-transparent border-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              :disabled="busy"
              data-test="change-person-remove"
              @click="remove(p)"
            >
              {{ t('notices.changes.recipients.remove') }}
            </button>
          </li>
        </ul>

        <ul
          v-if="excluded.length"
          class="mt-3 space-y-1.5"
        >
          <li
            v-for="p in excluded"
            :key="p.item_uuid"
            class="flex items-start gap-2 bg-bg-2 border border-line rounded-sm px-2.5 py-2"
            data-test="change-person-excluded"
          >
            <div class="flex-1 min-w-0">
              <p class="text-[14px] text-ink-2 truncate">
                {{ p.name }}
              </p>
              <div class="mt-1">
                <StatusBadge
                  status="off"
                  :label="t('notices.changes.recipients.removed')"
                  size="sm"
                />
              </div>
              <p
                v-for="line in personMeta(p)"
                :key="line"
                class="text-[12px] text-ink-2 mt-0.5 font-time tnum"
              >
                {{ line }}
              </p>
            </div>
            <button
              v-if="p.editable && canEdit"
              type="button"
              class="flex-shrink-0 min-h-[44px] lg:min-h-0 px-2 text-[13px] font-semibold text-olive hover:text-olive-strong bg-transparent border-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              :disabled="busy"
              data-test="change-person-add-back"
              @click="addBack(p)"
            >
              {{ t('notices.changes.recipients.addBack') }}
            </button>
          </li>
        </ul>

        <div
          v-if="canAdd"
          class="mt-4"
        >
          <BtnSecondary
            v-if="!adding"
            type="button"
            small
            class="min-h-[44px] lg:min-h-0"
            data-test="change-sheet-add"
            @click="adding = true"
          >
            {{ t('notices.changes.recipients.add') }}
          </BtnSecondary>
          <div
            v-else
            data-test="change-sheet-add-panel"
          >
            <TourContactPicker
              :tour-uuid="tourUuid"
              :exclude-uuids="excludeUuids"
              :disabled="busy"
              :filter="pickable"
              @pick="add"
            />
            <p
              class="text-[13px] text-ink-2 mt-2 leading-relaxed"
              data-test="change-sheet-only-this"
            >
              {{ t('notices.changes.recipients.onlyThisNotice') }}
            </p>
          </div>
        </div>
      </template>
    </div>

    <template #footer>
      <div class="flex justify-end">
        <BtnSecondary
          type="button"
          class="min-h-[44px] lg:min-h-0"
          data-test="change-sheet-close"
          @click="close"
        >
          {{ t('notices.changes.recipients.close') }}
        </BtnSecondary>
      </div>
    </template>
  </NoticeSheetShell>
</template>
