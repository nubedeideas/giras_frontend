<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppModal from '@/components/ui/AppModal.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import { notificationBadge } from '@/utils/statusBadge'
import { isQuotaRetryPending, notificationManageErrorKey } from '@/utils/notificationErrors'
import RecipientStatusChip from '@/components/activities/RecipientStatusChip.vue'
import { sortRecipientsForConfirmation } from '@/utils/confirmations'
import {
  useNotifications,
  CHANNEL_LABELS,
  notifStatusLabel,
  AUTO_CANCEL_REASON_LABELS,
  type Notification,
  type NotificationRecipient,
  type NotificationPriority,
  type NotificationChannel,
} from '@/composables/useNotifications'
import {
  useNotificationTemplates,
  type NotificationTemplateListItem,
} from '@/composables/useNotificationTemplates'
import {
  browserZone,
  isoToInputValue,
  inputValueToIso,
  formatInZone,
  COMMON_TIMEZONES,
} from '@/utils/datetime'

const props = defineProps<{ show: boolean; notificationUuid: string | null }>()
const emit = defineEmits<{ close: []; saved: [] }>()

const { t } = useI18n()
const api = useNotifications()
const templateApi = useNotificationTemplates()

// ─── State ────────────────────────────────────────────────────────────────────

const loading = ref(false)
const loadError = ref('')
const saving = ref(false)
const saveError = ref('')

const original = ref<Notification | null>(null)

// Form fields
const title = ref('')
const message = ref('')
const priority = ref<NotificationPriority>('normal')
const selectedTemplateUuid = ref('')
const scheduledAt = ref('') // YYYY-MM-DDTHH:MM en la zona de scheduleTimezone
const scheduleTimezone = ref(browserZone())
const changeSchedule = ref(false)

const waTemplates = ref<NotificationTemplateListItem[]>([])
const templatesLoading = ref(false)

const PRIORITIES: NotificationPriority[] = ['low', 'normal', 'high', 'urgent']
const PRIORITY_LABELS: Record<NotificationPriority, string> = {
  low: 'Baja', normal: 'Normal', high: 'Alta', urgent: 'Urgente',
}

// ─── Load templates ───────────────────────────────────────────────────────────

async function loadWaTemplates() {
  if (waTemplates.value.length) return
  templatesLoading.value = true
  try {
    const all = await templateApi.listTemplates()
    waTemplates.value = all.filter((t) => t.channel === 'whatsapp' && t.is_active)
  } catch {
    // non-critical
  } finally {
    templatesLoading.value = false
  }
}

// ─── Load notification ────────────────────────────────────────────────────────

async function load() {
  if (!props.notificationUuid) return
  loading.value = true
  loadError.value = ''
  try {
    const notif = await api.getNotification(props.notificationUuid)
    original.value = notif
    recipients.value = notif.recipients ?? []

    title.value = notif.title
    message.value = notif.message ?? ''
    priority.value = notif.priority
    selectedTemplateUuid.value = notif.template?.uuid ?? ''
    changeSchedule.value = false

    // Pre-fill scheduling: show time in the notification's own timezone
    const zone = notif.send_timezone || browserZone()
    scheduleTimezone.value = zone
    scheduledAt.value = isoToInputValue(notif.scheduled_for, zone)

    if (notif.channel === 'whatsapp') {
      await loadWaTemplates()
    }
  } catch (e) {
    loadError.value = e instanceof Error ? e.message : 'Error al cargar notificación'
  } finally {
    loading.value = false
  }
}

watch(
  () => props.show,
  (v) => {
    if (v) {
      original.value = null
      saveError.value = ''
      load()
    }
  },
)

// ─── Save ─────────────────────────────────────────────────────────────────────

async function save() {
  if (!props.notificationUuid || !title.value.trim()) return
  saving.value = true
  saveError.value = ''
  try {
    const payload: Parameters<typeof api.updateNotification>[1] = {
      title: title.value.trim(),
      priority: priority.value,
    }

    if (original.value?.channel !== 'whatsapp') {
      payload.message = message.value.trim() || undefined
    } else if (templateChanged.value) {
      // Solo si cambia: el backend valida y bloquea la fila al cambiar de plantilla (spec
      // 2026-12-07 T). Sin plantilla elegida no se manda (WhatsApp no admite `null`).
      payload.template = selectedTemplateUuid.value
    }

    if (changeSchedule.value) {
      payload.scheduled_for = inputValueToIso(scheduledAt.value, scheduleTimezone.value)
      payload.send_timezone = scheduleTimezone.value
    }

    await api.updateNotification(props.notificationUuid, payload)

    // If user changed schedule and notification is still draft, also call schedule endpoint
    if (changeSchedule.value && scheduledAt.value && original.value?.status === 'draft') {
      await api.scheduleNotification(props.notificationUuid, {
        scheduled_for: inputValueToIso(scheduledAt.value, scheduleTimezone.value) ?? undefined,
        send_timezone: scheduleTimezone.value,
      })
    }

    emit('saved')
    emit('close')
  } catch (e) {
    // `scheduled_after_activity`, 403 (no eres TM), `notification_sending`... con texto propio.
    // Plantilla (`template_*`), `notification_locked` y `field_not_editable` también; un 400 sin
    // código conocido no pinta `e.message` (puede traer el inglés crudo de DRF).
    const key = notificationManageErrorKey(e)
    saveError.value = t(key ?? 'notif.errors.save')
  } finally {
    saving.value = false
  }
}

// ─── Destinatarios ────────────────────────────────────────────────────────────
// Solo lectura: el modal se abre con draft/scheduled/failed, así que aquí no hay recordatorio.

const recipients = ref<NotificationRecipient[]>([])

const sortedRecipients = computed(() =>
  sortRecipientsForConfirmation(recipients.value, original.value?.confirmable ?? false)
)

// ─── Derived ──────────────────────────────────────────────────────────────────

const channel = computed<NotificationChannel>(() => original.value?.channel ?? 'email')

const templateChanged = computed(
  () =>
    !!selectedTemplateUuid.value &&
    selectedTemplateUuid.value !== (original.value?.template?.uuid ?? '')
)

/**
 * Plantillas de WhatsApp activas; si la actual ya no está en la lista (inactiva o privada de otro
 * TM), se añade para que el selector no aparezca vacío.
 */
const templateOptions = computed(() => {
  const current = original.value?.template
  const list = waTemplates.value.map((tpl) => ({
    uuid: tpl.uuid,
    name: tpl.name,
    isDefault: tpl.is_default,
  }))
  if (current && !list.some((tpl) => tpl.uuid === current.uuid)) {
    list.unshift({ uuid: current.uuid, name: current.name, isDefault: false })
  }
  return list
})

function formatScheduled(iso: string | null | undefined) {
  if (!iso) return 'Sin programar'
  return formatInZone(iso, scheduleTimezone.value)
}

const autoCancelledMessage = computed(() => {
  if (original.value?.status !== 'cancelled') return null
  const reason = original.value.metadata?.auto_cancelled_reason
  if (typeof reason !== 'string') return null
  return AUTO_CANCEL_REASON_LABELS[reason] ?? 'Cancelada automáticamente por el sistema.'
})

const quotaRetryMessage = computed(() =>
  original.value && isQuotaRetryPending(original.value) ? t('notif.quotaRetryPending') : null
)

const inputClass =
  'w-full bg-glass border border-line rounded-lg px-3 py-2 text-[14px] text-ink placeholder:text-ink-4 outline-none focus:border-line-2 transition-colors'
const labelClass = 'block text-[12px] font-semibold text-ink-2 tracking-[0.5px] uppercase mb-1'
const selectClass =
  'w-full bg-bg-3 border border-line rounded-lg px-3 py-2 text-[14px] text-ink outline-none focus:border-line-2 transition-colors cursor-pointer'
</script>

<template>
  <AppModal
    :show="show"
    @close="emit('close')"
  >
    <!-- Header -->
    <div class="flex items-start justify-between mb-4">
      <div>
        <p class="text-base font-bold text-ink tracking-[-0.2px]">
          Editar Notificación
        </p>
        <div
          v-if="original"
          class="flex items-center gap-2 mt-1"
        >
          <!-- Channel badge -->
          <span class="text-[12px] font-semibold px-1.5 py-0.5 rounded-md bg-glass border border-line text-ink-3">
            {{ CHANNEL_LABELS[channel] }}
          </span>
          <!-- Status badge -->
          <StatusBadge
            :status="notificationBadge(original.status)"
            :label="notifStatusLabel(original.status)"
            size="sm"
            :title="autoCancelledMessage ?? undefined"
          />
        </div>
        <p
          v-if="autoCancelledMessage"
          class="text-[12px] text-ink-4 mt-1 max-w-xs"
        >
          {{ autoCancelledMessage }}
        </p>
        <p
          v-if="quotaRetryMessage"
          class="text-[10px] text-brand-orange mt-1 max-w-xs"
          data-test="notif-quota-retry"
        >
          {{ quotaRetryMessage }}
        </p>
      </div>
      <button
        class="w-7 h-7 flex items-center justify-center rounded-lg border border-line bg-glass text-ink-2 cursor-pointer hover:bg-glass-hover flex-shrink-0"
        @click="emit('close')"
      >
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <line
            x1="18"
            y1="6"
            x2="6"
            y2="18"
          /><line
            x1="6"
            y1="6"
            x2="18"
            y2="18"
          />
        </svg>
      </button>
    </div>

    <!-- Loading -->
    <div
      v-if="loading"
      class="flex justify-center py-8"
    >
      <svg
        class="animate-spin text-ink-4"
        width="18"
        height="18"
        viewBox="0 0 24 24"
        fill="none"
      >
        <circle
          cx="12"
          cy="12"
          r="10"
          stroke="currentColor"
          stroke-width="3"
          stroke-dasharray="40 22"
          stroke-linecap="round"
        />
      </svg>
    </div>

    <p
      v-else-if="loadError"
      class="text-[13px] text-failed-fg py-4 text-center"
    >
      {{ loadError }}
    </p>

    <template v-else-if="original">
      <div class="space-y-3 max-h-[60vh] overflow-y-auto pr-1">
        <!-- Title -->
        <div>
          <label :class="labelClass">Título *</label>
          <input
            v-model="title"
            :class="inputClass"
            placeholder="Título de la notificación"
          >
        </div>

        <!-- Priority -->
        <div>
          <label :class="labelClass">Prioridad</label>
          <select
            v-model="priority"
            :class="selectClass"
          >
            <option
              v-for="p in PRIORITIES"
              :key="p"
              :value="p"
            >
              {{ PRIORITY_LABELS[p] }}
            </option>
          </select>
        </div>

        <!-- WhatsApp template -->
        <div v-if="channel === 'whatsapp'">
          <label
            for="edit-notif-template"
            :class="labelClass"
          >{{ t('notif.templateLabel') }}</label>
          <select
            id="edit-notif-template"
            v-model="selectedTemplateUuid"
            :class="selectClass"
            :disabled="templatesLoading"
            data-test="edit-notif-template"
          >
            <option
              v-if="templatesLoading || !selectedTemplateUuid"
              value=""
              disabled
            >
              {{ templatesLoading ? t('common.loading') : t('notif.templatePlaceholder') }}
            </option>
            <option
              v-for="tpl in templateOptions"
              :key="tpl.uuid"
              :value="tpl.uuid"
            >
              {{ tpl.isDefault ? t('notif.templateDefault', { name: tpl.name }) : tpl.name }}
            </option>
          </select>
        </div>

        <!-- Message -->
        <div v-else>
          <label :class="labelClass">Mensaje</label>
          <textarea
            v-model="message"
            :class="inputClass"
            rows="3"
            placeholder="Contenido del mensaje…"
            style="resize: vertical;"
          />
        </div>

        <!-- Scheduling -->
        <div class="bg-glass border border-line rounded-lg px-3 py-2.5">
          <div class="flex items-center justify-between mb-1">
            <span class="text-[12px] font-semibold text-ink-2 tracking-[0.5px] uppercase">Programación</span>
            <button
              class="text-[12px] font-medium cursor-pointer border-none bg-transparent transition-colors"
              :class="changeSchedule ? 'text-olive' : 'text-ink-4 hover:text-ink'"
              @click="changeSchedule = !changeSchedule"
            >
              {{ changeSchedule ? 'Cancelar cambio' : 'Cambiar' }}
            </button>
          </div>

          <!-- Current scheduled time (read-only display) -->
          <p
            v-if="!changeSchedule"
            class="text-[14px] text-ink font-time tnum"
          >
            {{ formatScheduled(original.scheduled_for) }}
          </p>

          <!-- New datetime picker + timezone -->
          <div
            v-else
            class="mt-1.5 space-y-2"
          >
            <div class="grid grid-cols-2 gap-2">
              <div>
                <label class="text-[11px] text-ink-2 uppercase tracking-[0.4px] block mb-1">Fecha y hora</label>
                <input
                  v-model="scheduledAt"
                  type="datetime-local"
                  :class="inputClass"
                >
              </div>
              <div>
                <label class="text-[11px] text-ink-2 uppercase tracking-[0.4px] block mb-1">Zona horaria</label>
                <select
                  v-model="scheduleTimezone"
                  :class="selectClass"
                >
                  <option
                    v-for="tz in COMMON_TIMEZONES"
                    :key="tz.value"
                    :value="tz.value"
                  >
                    {{ tz.label }}
                  </option>
                </select>
              </div>
            </div>
            <p class="text-[12px] text-ink-4">
              Deja la fecha en blanco para guardar como borrador sin programar.
            </p>
          </div>
        </div>
      </div>

      <!-- Destinatarios -->
      <div
        v-if="recipients.length"
        class="mt-3 bg-glass border border-line rounded-lg px-3 py-2.5"
      >
        <p class="text-[12px] font-semibold text-ink-2 tracking-[0.5px] uppercase mb-1.5">
          {{ t('confirmations.recipients') }}
        </p>
        <div class="space-y-1 max-h-40 overflow-y-auto">
          <div
            v-for="(r, i) in sortedRecipients"
            :key="r.contact_uuid || r.email || r.phone || i"
            class="flex items-center gap-2"
          >
            <div class="flex-1 min-w-0">
              <p class="text-[13px] text-ink truncate">
                {{ r.contact_name || r.recipient_display || '—' }}
              </p>
              <p class="text-[12px] text-ink-4 truncate">
                {{ r.contact_phone || r.phone || r.contact_email || r.email || '' }}
              </p>
            </div>
            <RecipientStatusChip
              :recipient="r"
              :confirmable="original.confirmable"
            />
          </div>
        </div>
      </div>

      <!-- Error -->
      <div
        v-if="saveError"
        class="mt-3 rounded-lg border border-[#FCA5A5] bg-failed-bg px-3 py-2"
      >
        <p class="text-[13px] text-failed-fg whitespace-pre-line font-mono">
          {{ saveError }}
        </p>
      </div>

      <!-- Actions -->
      <div class="flex gap-2 mt-4">
        <button
          class="flex-1 py-2.5 rounded-lg font-semibold text-[14px] border-none cursor-pointer transition-all"
          :class="saving || !title.trim() ? 'bg-glass text-ink-4 cursor-not-allowed' : 'bg-acid text-ink'"
          :disabled="saving || !title.trim()"
          data-test="edit-notif-save"
          @click="save"
        >
          {{ saving ? 'Guardando…' : 'Guardar cambios' }}
        </button>
        <button
          class="px-4 py-2.5 rounded-lg font-semibold text-[14px] bg-glass border border-line text-ink-2 cursor-pointer hover:bg-glass-hover transition-colors"
          @click="emit('close')"
        >
          Cancelar
        </button>
      </div>
    </template>
  </AppModal>
</template>
