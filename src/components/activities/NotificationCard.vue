<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useOnlineStatus } from '@/composables/useOnlineStatus'
import {
  useNotifications,
  CHANNEL_LABELS,
  notifStatusLabel,
  type NotificationListItem,
  type NotificationRecipient,
} from '@/composables/useNotifications'
import { formatInZone, browserZone } from '@/utils/datetime'
import { notificationManageErrorKey } from '@/utils/notificationErrors'
import { canManageNotification } from '@/utils/notificationAccess'
import AddContactsToNotificationModal from '@/components/modals/AddContactsToNotificationModal.vue'
import EditRecipientModal from '@/components/modals/EditRecipientModal.vue'
import EditNotificationModal from '@/components/modals/EditNotificationModal.vue'
import RecipientStatusChip from '@/components/activities/RecipientStatusChip.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import { notificationBadge } from '@/utils/statusBadge'
import RemindUnconfirmedButton from '@/components/activities/RemindUnconfirmedButton.vue'
import {
  canRemindUnconfirmed,
  isActivityPast,
  sortRecipientsForConfirmation,
} from '@/utils/confirmations'

const props = defineProps<{
  notification: NotificationListItem
  activityUuid: string
  /** `scheduled_at` de la actividad: si ya pasó, el backend no admite recordatorios. */
  activityScheduledAt?: string | null
  /**
   * El usuario es TM de la gira de la actividad. Solo cuenta si la notificación no trae
   * `can_manage` (backend anterior al 2026-12-06): ver `canManageNotification`.
   */
  isTourManager: boolean
}>()
const emit = defineEmits<{ refresh: [] }>()

const { t } = useI18n()
// Sin red no se envía (spec PWA §4.3): el botón se desactiva y dice por qué.
const { online } = useOnlineStatus()
const api = useNotifications()
const showAddContacts = ref(false)
const showEdit = ref(false)
const actionLoading = ref(false)
const actionError = ref('')
const showDeleteConfirm = ref(false)
const expanded = ref(false)

// Recipients list
const recipients = ref<NotificationRecipient[]>([])
const loadingRecipients = ref(false)
const recipientsError = ref('')
const editingRecipient = ref<NotificationRecipient | null>(null)

const sortedRecipients = computed(() =>
  sortRecipientsForConfirmation(recipients.value, props.notification.confirmable)
)

watch(expanded, async (val) => {
  if (val && recipients.value.length === 0) {
    await loadRecipients()
  }
})

async function loadRecipients() {
  loadingRecipients.value = true
  recipientsError.value = ''
  try {
    recipients.value = await api.listContacts(props.notification.uuid)
  } catch (e) {
    recipients.value = []
    recipientsError.value = e instanceof Error ? e.message : 'Error al cargar contactos'
  } finally {
    loadingRecipients.value = false
  }
}

function formatDateTime(iso: string | null | undefined, zone?: string): string {
  return formatInZone(iso, zone || browserZone())
}

const RECIPIENT_DOT_CLASS: Record<string, string> = {
  pending: 'bg-pending-fg',
  sent: 'bg-scheduled-fg',
  delivered: 'bg-wa-fg',
  read: 'bg-sent-fg',
  confirmed: 'bg-sent-fg',
  failed: 'bg-failed-fg',
  bounced: 'bg-failed-fg',
  skipped: 'bg-off-fg',
}

// Las acciones y colores siguen a la prop: tras un `refresh` el padre pasa un objeto nuevo
// con la misma key y el componente se reutiliza.
const n = computed(() => props.notification)

const showConfirmBadge = computed(
  () => props.notification.confirmable && props.notification.status === 'sent'
)
// Solo el TM gestiona (regla de Oscar, 2026-12-06): el resto del crew ve la tarjeta en modo
// consulta, sin acciones ni edición de destinatarios.
const canManage = computed(() => canManageNotification(props.notification, props.isTourManager))

const canRemind = computed(
  () =>
    canManage.value &&
    canRemindUnconfirmed(props.notification, isActivityPast(props.activityScheduledAt))
)

function actionErrorText(e: unknown, fallbackKey: string): string {
  return t(notificationManageErrorKey(e) ?? fallbackKey)
}

let reloadTimer: ReturnType<typeof setTimeout> | null = null
function onReminderQueued() {
  if (reloadTimer) clearTimeout(reloadTimer)
  // El envío va en una task de Celery: se recargan los destinatarios cuando ya ha salido.
  reloadTimer = setTimeout(() => {
    reloadTimer = null
    loadRecipients()
    emit('refresh')
  }, 5000)
}
onBeforeUnmount(() => {
  if (reloadTimer) clearTimeout(reloadTimer)
})

async function send() {
  actionLoading.value = true
  actionError.value = ''
  try {
    await api.sendNotification(n.value.uuid)
    emit('refresh')
  } catch (e) {
    actionError.value = actionErrorText(e, 'notif.errors.send')
  } finally {
    actionLoading.value = false
  }
}

async function cancel() {
  actionLoading.value = true
  actionError.value = ''
  try {
    await api.cancelNotification(n.value.uuid)
    emit('refresh')
  } catch (e) {
    actionError.value = actionErrorText(e, 'notif.errors.cancel')
  } finally {
    actionLoading.value = false
  }
}

async function doDelete() {
  actionLoading.value = true
  actionError.value = ''
  try {
    await api.deleteNotification(n.value.uuid)
    emit('refresh')
  } catch (e) {
    actionError.value = actionErrorText(e, 'notif.errors.delete')
    showDeleteConfirm.value = false
  } finally {
    actionLoading.value = false
  }
}

async function onContactsAdded() {
  showAddContacts.value = false
  await loadRecipients()
  emit('refresh')
}

const canSend = computed(
  () => canManage.value && ['draft', 'scheduled', 'failed'].includes(n.value.status)
)
const canCancel = computed(() => canManage.value && ['draft', 'scheduled'].includes(n.value.status))
const canDelete = computed(() => canManage.value && !['sending', 'sent'].includes(n.value.status))
const canAddContacts = computed(
  () => canManage.value && ['draft', 'scheduled'].includes(n.value.status)
)
const canEdit = computed(
  () => canManage.value && ['draft', 'scheduled', 'failed'].includes(n.value.status)
)

function openRecipient(r: NotificationRecipient) {
  if (canManage.value) editingRecipient.value = r
}
</script>

<template>
  <div class="bg-glass border border-line rounded-xl overflow-hidden">
    <!-- Main row -->
    <button
      class="w-full flex items-center gap-3 px-3 py-2.5 text-left border-none bg-transparent cursor-pointer hover:bg-glass-hover transition-colors"
      @click="expanded = !expanded"
    >
      <!-- Channel badge -->
      <span
        class="text-[12px] font-bold px-1.5 py-0.5 rounded-md flex-shrink-0"
        style="background: var(--acid-dim); color: var(--olive)"
      >{{ CHANNEL_LABELS[notification.channel] }}</span>

      <!-- Title + meta -->
      <div class="flex-1 min-w-0">
        <p class="text-[14px] font-medium text-ink truncate">
          {{ notification.title }}
        </p>
        <p class="text-[12px] text-ink-4">
          <span
            v-if="notification.scheduled_for"
            class="font-time tnum"
          >{{ formatDateTime(notification.scheduled_for, notification.send_timezone) }}</span>
          <span v-else>Sin programar</span>
          <span v-if="notification.recipient_count"> · {{ notification.recipient_count }} contacto{{ notification.recipient_count !== 1 ? 's' : '' }}</span>
          <span
            v-if="(notification.duplicate_phone_count ?? 0) > 0"
            data-testid="notification-duplicate-count"
          > · {{ t('notif.duplicatePhoneCount', { n: notification.duplicate_phone_count }) }}</span>
        </p>
      </div>

      <!-- Confirmaciones -->
      <span
        v-if="showConfirmBadge"
        class="text-[12px] font-semibold px-1.5 py-0.5 rounded-full flex-shrink-0 whitespace-nowrap"
        :class="
          notification.confirmed_count >= notification.recipient_count && notification.recipient_count > 0
            ? 'bg-acid-dim text-olive'
            : 'bg-glass-2 text-ink-2'
        "
      >
        {{
          t('confirmations.badge', {
            confirmed: notification.confirmed_count,
            total: notification.recipient_count,
          })
        }}
      </span>

      <!-- Status pill -->
      <StatusBadge
        class="flex-shrink-0"
        :status="notificationBadge(notification.status)"
        :label="notifStatusLabel(notification.status)"
        size="sm"
      />

      <!-- Chevron -->
      <svg
        class="flex-shrink-0 text-ink-4 transition-transform"
        :class="expanded ? 'rotate-180' : ''"
        width="10"
        height="10"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
      >
        <polyline points="6 9 12 15 18 9" />
      </svg>
    </button>

    <!-- Expanded content -->
    <div
      v-if="expanded"
      class="border-t border-line"
    >
      <!-- Recipients list -->
      <div class="px-3 pt-2.5 pb-2">
        <p class="text-[11px] font-semibold text-ink-2 uppercase tracking-[0.5px] mb-1.5">
          Contactos
        </p>

        <div
          v-if="loadingRecipients"
          class="flex items-center justify-center py-2"
        >
          <svg
            class="animate-spin text-ink-4"
            width="12"
            height="12"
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
          v-else-if="recipientsError"
          class="text-[13px] text-failed-fg py-1"
        >
          {{ recipientsError }}
        </p>

        <p
          v-else-if="recipients.length === 0"
          class="text-[13px] text-ink-4 italic py-1"
        >
          Sin contactos asignados
        </p>

        <div
          v-else
          class="space-y-0.5 max-h-36 overflow-y-auto"
        >
          <component
            :is="canManage ? 'button' : 'div'"
            v-for="(r, i) in sortedRecipients"
            :key="r.contact_uuid || r.email || r.phone || i"
            :type="canManage ? 'button' : undefined"
            data-testid="notification-recipient"
            class="w-full flex items-center gap-2 py-1.5 px-1.5 rounded-lg border-none bg-transparent text-left transition-colors group"
            :class="canManage ? 'cursor-pointer hover:bg-glass' : 'cursor-default'"
            @click="openRecipient(r)"
          >
            <!-- Status dot -->
            <span
              class="w-1.5 h-1.5 rounded-full flex-shrink-0"
              :class="RECIPIENT_DOT_CLASS[r.status] ?? 'bg-ink-4'"
            />
            <!-- Name + contact -->
            <div class="flex-1 min-w-0">
              <p class="text-[13px] text-ink truncate">
                {{ r.contact_name || r.recipient_display || '—' }}
              </p>
              <p class="text-[12px] text-ink-4 truncate">
                {{ r.contact_email || r.contact_phone || r.email || r.phone || '' }}
              </p>
              <p
                v-if="r.in_wallet === true"
                data-testid="recipient-in-wallet"
                class="flex items-center gap-1 text-[12px] text-ink-2"
              >
                <svg
                  aria-hidden="true"
                  width="12"
                  height="12"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                  class="flex-shrink-0"
                >
                  <rect
                    x="2"
                    y="5"
                    width="20"
                    height="14"
                    rx="2"
                  />
                  <line
                    x1="2"
                    y1="10"
                    x2="22"
                    y2="10"
                  />
                </svg>
                {{ t('notif.inWallet') }}
              </p>
            </div>
            <!-- Status label + edit hint -->
            <RecipientStatusChip
              :recipient="r"
              :confirmable="notification.confirmable"
              :class="canManage ? 'group-hover:hidden' : ''"
            />
            <svg
              v-if="canManage"
              class="hidden group-hover:block flex-shrink-0 text-ink-3"
              width="10"
              height="10"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
            </svg>
          </component>
        </div>
      </div>

      <!-- Actions -->
      <div class="px-3 pb-3 space-y-2">
        <p
          v-if="actionError"
          class="text-[13px] text-failed-fg"
        >
          {{ actionError }}
        </p>

        <p
          v-if="!canManage"
          class="text-[13px] text-ink-2"
          data-testid="notification-read-only"
        >
          {{ t('notif.readOnly') }}
        </p>

        <div
          v-if="canManage"
          class="flex flex-wrap gap-1.5"
        >
          <!-- Edit -->
          <button
            v-if="canEdit"
            class="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[13px] font-medium bg-glass border border-line text-ink-2 hover:bg-glass-hover cursor-pointer transition-colors"
            @click="showEdit = true"
          >
            <svg
              width="10"
              height="10"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7" />
              <path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z" />
            </svg>
            Editar
          </button>

          <!-- Add contacts -->
          <button
            v-if="canAddContacts"
            class="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[13px] font-medium bg-glass border border-line text-ink-2 hover:bg-glass-hover cursor-pointer transition-colors"
            @click="showAddContacts = true"
          >
            <svg
              width="10"
              height="10"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle
                cx="9"
                cy="7"
                r="4"
              /><line
                x1="23"
                y1="11"
                x2="17"
                y2="11"
              /><line
                x1="20"
                y1="8"
                x2="20"
                y2="14"
              />
            </svg>
            Agregar contactos
          </button>

          <!-- Send now -->
          <button
            v-if="canSend"
            class="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[13px] font-medium border-none cursor-pointer transition-all"
            :class="actionLoading || !online ? 'opacity-50 bg-acid text-ink' : 'bg-acid text-ink'"
            :disabled="actionLoading || !online"
            :title="online ? undefined : t('pwa.offline.sendDisabled')"
            data-test="notification-send-now"
            @click="send"
          >
            <svg
              width="10"
              height="10"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.5"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <line
                x1="22"
                y1="2"
                x2="11"
                y2="13"
              /><polygon points="22 2 15 22 11 13 2 9 22 2" />
            </svg>
            {{ actionLoading ? '…' : 'Enviar ahora' }}
          </button>

          <!-- Cancel -->
          <button
            v-if="canCancel"
            class="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[13px] font-medium bg-glass border border-line text-ink-2 hover:bg-glass-hover cursor-pointer transition-colors"
            :disabled="actionLoading"
            @click="cancel"
          >
            Cancelar
          </button>

          <!-- Delete -->
          <template v-if="canDelete">
            <button
              v-if="!showDeleteConfirm"
              class="flex items-center gap-1 px-2.5 py-1 rounded-lg text-[13px] font-medium bg-glass border border-line text-ink-4 hover:text-failed-fg hover:border-[#FCA5A5] cursor-pointer transition-colors"
              @click="showDeleteConfirm = true"
            >
              <svg
                width="10"
                height="10"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
              </svg>
              Eliminar
            </button>
            <div
              v-else
              class="flex gap-1"
            >
              <button
                class="px-2.5 py-1 rounded-lg text-[13px] font-semibold cursor-pointer border-none"
                style="background: var(--failed-bg); color: var(--failed-fg)"
                :class="actionLoading ? 'opacity-50' : ''"
                @click="doDelete"
              >
                {{ actionLoading ? '…' : 'Confirmar' }}
              </button>
              <button
                class="px-2.5 py-1 rounded-lg text-[13px] font-medium bg-glass border border-line text-ink-2 hover:bg-glass-hover cursor-pointer"
                @click="showDeleteConfirm = false"
              >
                Cancelar
              </button>
            </div>
          </template>
        </div>

        <!-- Recordar a los que no han confirmado -->
        <RemindUnconfirmedButton
          v-if="canRemind"
          :notification-uuid="notification.uuid"
          @queued="onReminderQueued"
        />

        <!-- Sent summary -->
        <p
          v-if="notification.status === 'sent'"
          class="text-[13px] text-ink-3"
        >
          Enviada <span class="font-time tnum">{{ formatDateTime(notification.sent_at, notification.send_timezone) }}</span>
          <span v-if="notification.recipient_count">
            · {{ notification.recipient_count }} destinatario{{ notification.recipient_count !== 1 ? 's' : '' }}
          </span>
        </p>
      </div>
    </div>

    <!-- Modals -->
    <AddContactsToNotificationModal
      v-if="canManage"
      :show="showAddContacts"
      :notification-uuid="notification.uuid"
      :channel="notification.channel"
      @close="showAddContacts = false"
      @added="onContactsAdded"
    />

    <EditNotificationModal
      v-if="canManage"
      :show="showEdit"
      :notification-uuid="notification.uuid"
      @close="showEdit = false"
      @saved="() => { showEdit = false; emit('refresh') }"
    />

    <EditRecipientModal
      v-if="canManage"
      :show="!!editingRecipient"
      :recipient="editingRecipient"
      :notification-uuid="notification.uuid"
      @close="editingRecipient = null"
      @updated="() => { editingRecipient = null; loadRecipients() }"
      @removed="() => { editingRecipient = null; loadRecipients(); emit('refresh') }"
    />
  </div>
</template>
