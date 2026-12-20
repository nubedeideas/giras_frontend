<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppModal from '@/components/ui/AppModal.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import TourContactPicker from '@/components/tour/notices/TourContactPicker.vue'
import {
  NOTIFY_EXTRA_MAX,
  useChangeNotices,
  type ChangeNotice,
  type NotifyExtraResponse,
} from '@/composables/useChangeNotices'
import type { ContactListItem } from '@/composables/useNotifications'
import { useModalA11y } from '@/composables/useModalA11y'
import { changeNoticeErrorMessage, changeNoticeLine } from '@/utils/changeNotices'

/**
 * «Avisar a alguien más» (spec 2026-12-19, §5.16): manda **ahora** el último cambio de la
 * actividad a contactos de la gira elegidos (1-20), sin espera ni reglas del motor y sin
 * añadirlos a los recordatorios. Foco en el título al abrir, Escape cierra.
 */
const props = defineProps<{
  show: boolean
  tourUuid: string
  activityUuid: string
  change: Pick<ChangeNotice, 'kind' | 'before_line' | 'after_line'> | null
}>()
const emit = defineEmits<{ close: []; sent: [result: NotifyExtraResponse] }>()

const { t } = useI18n()
const api = useChangeNotices()

const selected = ref<ContactListItem[]>([])
const busy = ref(false)
const error = ref('')
const heading = ref<HTMLElement | null>(null)

function close() {
  if (!busy.value) emit('close')
}

useModalA11y(() => props.show, heading, close)

watch(
  () => [props.show, props.activityUuid] as const,
  ([show]) => {
    if (!show) return
    selected.value = []
    error.value = ''
  }
)

const summary = computed(() => {
  const c = props.change
  if (!c) return ''
  if (c.kind === 'cancelled' && c.before_line?.trim()) {
    return t('activities.notifyExtra.cancelledLine', { when: c.before_line.trim() })
  }
  return changeNoticeLine(c, t)
})

const selectedUuids = computed(() => selected.value.map((c) => c.uuid))
const full = computed(() => selected.value.length >= NOTIFY_EXTRA_MAX)

function pick(c: ContactListItem) {
  if (full.value || selectedUuids.value.includes(c.uuid)) return
  selected.value = [...selected.value, c]
}

function unpick(uuid: string) {
  selected.value = selected.value.filter((c) => c.uuid !== uuid)
}

function contactName(c: ContactListItem): string {
  return c.full_name || `${c.first_name} ${c.last_name}`.trim()
}

async function send() {
  if (busy.value || selected.value.length === 0) return
  busy.value = true
  error.value = ''
  try {
    const res = await api.notifyExtra(props.activityUuid, selectedUuids.value)
    emit('sent', res)
  } catch (e) {
    error.value = changeNoticeErrorMessage(e, t, 'activities.notifyExtra.errors.send')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <AppModal
    :show="show"
    @close="close"
  >
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="notify-extra-title"
      data-test="notify-extra-modal"
    >
      <h2
        id="notify-extra-title"
        ref="heading"
        tabindex="-1"
        class="text-[16px] font-bold text-ink outline-none"
      >
        {{ t('activities.notifyExtra.title') }}
      </h2>
      <p
        v-if="summary"
        class="text-[14px] text-ink-2 mt-1.5 break-words"
        data-test="notify-extra-summary"
      >
        {{ summary }}
      </p>

      <div class="mt-3">
        <TourContactPicker
          :tour-uuid="tourUuid"
          :exclude-uuids="selectedUuids"
          :disabled="busy || full"
          @pick="pick"
        />
      </div>

      <ul
        v-if="selected.length"
        class="flex flex-wrap gap-1.5 mt-2.5"
        :aria-label="t('activities.notifyExtra.selected', { n: selected.length }, selected.length)"
        data-test="notify-extra-selected"
      >
        <li
          v-for="c in selected"
          :key="c.uuid"
          class="inline-flex items-center gap-1 bg-lime-soft text-ink rounded-full pl-2.5 pr-1 text-[13px]"
        >
          <span class="truncate max-w-[180px]">{{ contactName(c) }}</span>
          <button
            type="button"
            class="w-11 h-11 lg:w-6 lg:h-6 flex items-center justify-center bg-transparent border-none cursor-pointer text-ink-2 hover:text-ink rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
            :aria-label="t('notices.changes.recipients.remove')"
            data-test="notify-extra-unpick"
            @click="unpick(c.uuid)"
          >
            ×
          </button>
        </li>
      </ul>
      <p
        v-if="full"
        class="text-[13px] text-ink-2 mt-1.5"
      >
        {{ t('activities.notifyExtra.errors.tooMany') }}
      </p>

      <p class="text-[13px] text-ink-2 mt-3 leading-relaxed">
        {{ t('activities.notifyExtra.help') }}
      </p>

      <p
        v-if="error"
        class="text-[13px] text-failed-fg mt-2"
        role="alert"
        data-test="notify-extra-error"
      >
        {{ error }}
      </p>

      <div class="flex flex-wrap justify-end gap-2 mt-4">
        <BtnSecondary
          type="button"
          class="min-h-[44px] lg:min-h-0"
          :disabled="busy"
          data-test="notify-extra-cancel"
          @click="close"
        >
          {{ t('common.cancel') }}
        </BtnSecondary>
        <BtnPrimary
          type="button"
          class="min-h-[44px] lg:min-h-0 disabled:opacity-50 disabled:cursor-not-allowed"
          :disabled="busy || selected.length === 0"
          data-test="notify-extra-send"
          @click="send"
        >
          {{ busy ? t('activities.notifyExtra.sending') : t('activities.notifyExtra.send') }}
        </BtnPrimary>
      </div>
    </div>
  </AppModal>
</template>
