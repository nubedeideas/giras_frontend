<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Contact, PhoneOption } from '@/types'
import { useContactsStore } from '@/stores/contacts'
import { useContacts } from '@/composables/useContacts'
import { samePhone, setPrimaryPhoneErrorKey } from '@/utils/contactForm'
import { phoneStatusBadge } from '@/utils/statusBadge'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import {
  useNotificationReports,
  type ContactHistoryItem,
} from '@/composables/useNotificationReports'
import { browserZone, formatInZoneShort } from '@/utils/datetime'
import GlassBlock from '@/components/ui/GlassBlock.vue'
import ContactAvatar from '@/components/contacts/ContactAvatar.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import RecipientStatusChip from '@/components/activities/RecipientStatusChip.vue'

const props = defineProps<{ contact: Contact }>()
const emit = defineEmits<{ edit: [] }>()
const { t } = useI18n()
const contactStore = useContactsStore()
const reportsApi = useNotificationReports()
const contactsApi = useContacts()

// ─── Detalle (GET /contacts/{uuid}/): teléfonos y emails extra y `phone_options` ───
// La lista no los trae. Si la carga falla, la ficha sigue con los datos de la lista (solo el
// teléfono y el email principales) y sin la acción de cambiar el principal.

const detail = ref<Contact | null>(null)
let detailRequest = 0
/** Teléfono que se está poniendo como principal (desactiva las acciones mientras tanto). */
const settingPhone = ref<string | null>(null)
const phoneError = ref('')

async function loadDetail() {
  const id = ++detailRequest
  detail.value = null
  phoneError.value = ''
  // Un «Usar para los avisos» en vuelo del contacto anterior no bloquea los botones de este.
  settingPhone.value = null
  try {
    const c = await contactsApi.getContact(props.contact.uuid)
    if (id !== detailRequest) return
    detail.value = c
  } catch {
    // Sin detalle: se pinta lo de la lista.
  }
}

watch(() => props.contact.uuid, loadDetail, { immediate: true })

/** Datos a pintar: el detalle si ya está, si no el contacto de la lista. */
const shown = computed<Contact>(() => detail.value ?? props.contact)

const phoneOptions = computed<PhoneOption[]>(() => detail.value?.phone_options ?? [])

// ─── Teléfono que recibe los avisos (POST set-primary-phone/) ───

async function useForNotices(option: PhoneOption) {
  if (settingPhone.value) return
  const uuid = props.contact.uuid
  const id = detailRequest
  settingPhone.value = option.phone
  phoneError.value = ''
  try {
    const updated = await contactsApi.setPrimaryPhone(uuid, option.phone)
    // El store va por uuid: se actualiza aunque ya se esté viendo otro contacto.
    contactStore.updateContact(uuid, updated)
    if (id !== detailRequest) return
    detail.value = updated
  } catch (e) {
    if (id !== detailRequest) return
    phoneError.value = t(setPrimaryPhoneErrorKey(e, option.status))
  } finally {
    if (id === detailRequest) settingPhone.value = null
  }
}

const PHONE_LABELS = ['mobile', 'work', 'home', 'fax', 'other']

function phoneLabel(label: string): string {
  return PHONE_LABELS.includes(label) ? t(`contacts.phones.labels.${label}`) : ''
}

// ─── Historial real de notificaciones (GET /notifications/reports/contact-history/) ───

const HISTORY_PAGE_SIZE = 20
const history = ref<ContactHistoryItem[]>([])
const historyPage = ref(1)
const historyHasMore = ref(false)
const historyLoading = ref(false)
const historyError = ref('')
let historyRequest = 0

async function loadHistory(reset: boolean) {
  const requestId = ++historyRequest
  const page = reset ? 1 : historyPage.value + 1
  historyLoading.value = true
  historyError.value = ''
  if (reset) {
    history.value = []
    historyHasMore.value = false
  }
  try {
    const data = await reportsApi.getContactHistory(props.contact.uuid, {
      page,
      pageSize: HISTORY_PAGE_SIZE,
    })
    if (requestId !== historyRequest) return
    // Dedup por notificación: un envío nuevo entre páginas desplaza y repetiría filas.
    const seen = new Set(reset ? [] : history.value.map((h) => h.notification_uuid))
    const fresh = data.results.filter((h) => !seen.has(h.notification_uuid))
    history.value = reset ? data.results : [...history.value, ...fresh]
    historyPage.value = page
    historyHasMore.value = !!data.next
  } catch (e) {
    if (requestId !== historyRequest) return
    historyError.value = e instanceof Error && e.message ? e.message : t('contacts.historyError')
  } finally {
    if (requestId === historyRequest) historyLoading.value = false
  }
}

watch(
  () => props.contact.uuid,
  () => loadHistory(true),
  { immediate: true }
)

function historyDate(iso: string): string {
  return formatInZoneShort(iso, browserZone())
}

// Extra emails (beyond primary). Forma A (solo extra) o B (también el principal): se quita el
// principal por valor, no por `is_primary`.
const extraEmails = computed(() =>
  (shown.value.emails ?? []).filter(
    (e) => !e.is_primary && e.email.trim().toLowerCase() !== shown.value.primary_email.toLowerCase()
  )
)

// Extra phones (beyond primary): solo si el backend no manda `phone_options`.
const extraPhones = computed(() =>
  (shown.value.phones ?? []).filter(
    (p) => !p.is_primary && !samePhone(p.phone, shown.value.primary_phone)
  )
)

const typeIconPath: Record<string, string> = {
  whatsapp: `<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>`,
  email: `<path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z"/><polyline points="22,6 12,13 2,6"/>`,
}
const typeIconClass: Record<string, string> = {
  whatsapp: 'bg-wa-green-dim text-wa-green',
  email: 'bg-brand-blue-dim text-brand-blue',
}

const EMAIL_LABEL: Record<string, string> = {
  work: 'Trabajo', personal: 'Personal', booking: 'Booking', press: 'Prensa', other: 'Otro',
}
</script>

<template>
  <div class="flex-1 bg-bg-3 flex flex-col overflow-hidden">
    <!-- Profile header -->
    <div class="px-6 pt-6 pb-5 border-b border-line flex-shrink-0">
      <div class="flex items-start gap-4 mb-4">
        <!-- Avatar -->
        <div
          class="relative w-14 h-14 rounded-full overflow-hidden flex-shrink-0 border-2"
          :style="{ borderColor: contact.role?.color ?? 'var(--acid)' }"
        >
          <ContactAvatar
            :photo-url="contact.photo_url || contact.avatar"
            :first-name="contact.first_name"
            :last-name="contact.last_name"
            :fallback-name="contact.company_name || contact.full_name"
            :bg="contact.role?.color"
            size-class="w-full h-full"
            text-class="text-lg font-bold text-white"
          />
          <!-- Favorite / Emergency badge -->
          <div
            v-if="contact.is_favorite"
            class="absolute bottom-0 right-0 w-4 h-4 rounded-full bg-acid border-2 border-bg-3 flex items-center justify-center"
          >
            <svg
              width="7"
              height="7"
              viewBox="0 0 24 24"
              fill="currentColor"
              class="text-ink"
            >
              <path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z" />
            </svg>
          </div>
          <div
            v-else-if="contact.is_emergency"
            class="absolute bottom-0 right-0 w-4 h-4 rounded-full border-2 border-bg-3"
            style="background: var(--brand-orange)"
            :title="t('contacts.emergency')"
          />
        </div>

        <!-- Name block -->
        <div class="flex-1">
          <h2 class="text-lg font-bold text-ink tracking-[-0.3px] mb-px">
            {{ contact.full_name }}
          </h2>
          <p
            v-if="contact.job_title"
            class="text-[14px] text-ink-2 mb-0.5"
          >
            {{ contact.job_title }}
          </p>
          <p
            v-if="contact.company_name"
            class="text-[13px] text-ink-3 mb-1.5"
          >
            {{ contact.company_name }}
          </p>
          <!-- Role badge -->
          <span
            v-if="contact.role"
            class="inline-flex items-center gap-1 text-[12px] font-semibold px-2 py-0.5 rounded-full"
            :style="{
              background: contact.role.color + '22',
              color: contact.role.color,
            }"
          >
            {{ contact.role.name }}
          </span>
        </div>
      </div>

      <!-- Badges row -->
      <div class="flex gap-1.5 mb-3">
        <span
          v-if="contact.is_favorite"
          class="text-[11px] font-bold tracking-[0.4px] uppercase px-2 py-[3px] rounded-full bg-acid-dim text-olive"
        >
          ★ {{ t('contacts.favorite') }}
        </span>
        <span
          v-if="contact.is_emergency"
          class="text-[11px] font-bold tracking-[0.4px] uppercase px-2 py-[3px] rounded-full"
          style="background: var(--brand-orange-dim); color: var(--brand-orange)"
        >
          ⚠ {{ t('contacts.emergency') }}
        </span>
        <span
          v-if="contact.source && contact.source !== 'manual'"
          class="text-[11px] font-bold tracking-[0.4px] uppercase px-2 py-[3px] rounded-full bg-glass border border-line text-ink-2"
        >
          {{ contact.source }}
        </span>
      </div>

      <!-- Action buttons -->
      <div class="flex gap-2">
        <BtnSecondary
          small
          @click="emit('edit')"
        >
          <svg
            width="11"
            height="11"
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
          {{ t('contacts.editContact') }}
        </BtnSecondary>
        <BtnSecondary
          small
          @click="contactStore.removeContact(contact.uuid)"
        >
          <svg
            width="11"
            height="11"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <polyline points="3 6 5 6 21 6" />
            <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
          </svg>
          {{ t('contacts.removeContact') }}
        </BtnSecondary>
      </div>
    </div>

    <!-- Scrollable content -->
    <div class="flex-1 overflow-y-auto px-6 py-5 space-y-4">
      <!-- Contact info -->
      <GlassBlock :title="t('contacts.info')">
        <div class="flex flex-col gap-3">
          <!-- Teléfonos: con `phone_options` (detalle), todos con su estado y la acción de usar
               uno para los avisos; si no, el principal y los extra de la lista/detalle -->
          <div
            v-if="phoneOptions.length || shown.primary_phone"
            class="flex items-start gap-3"
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              class="text-ink-3 flex-shrink-0 mt-px"
            >
              <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.69 12 19.79 19.79 0 0 1 1.6 3.34 2 2 0 0 1 3.55 1h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L7.91 8.4a16 16 0 0 0 6 6l.38-.38a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
            </svg>
            <div class="flex-1 min-w-0">
              <p class="text-[11px] text-ink-2 uppercase tracking-[0.5px] font-semibold mb-0.5">
                {{ t('contacts.phone') }}
              </p>
              <ul
                v-if="phoneOptions.length"
                class="flex flex-col gap-1.5"
              >
                <li
                  v-for="opt in phoneOptions"
                  :key="opt.phone"
                  class="flex flex-wrap items-center gap-x-2 gap-y-1"
                  data-testid="contact-phone-option"
                >
                  <span
                    class="text-ink"
                    :class="opt.is_primary ? 'text-[14px]' : 'text-[13px]'"
                  >{{ opt.phone }}</span>
                  <span
                    v-if="!opt.is_primary && phoneLabel(opt.label)"
                    class="text-[12px] text-ink-2"
                  >{{ phoneLabel(opt.label) }}</span>
                  <StatusBadge
                    size="sm"
                    :status="phoneStatusBadge(opt.status)"
                    :label="t(`contacts.phones.status.${opt.status}`)"
                  />
                  <p
                    v-if="opt.is_primary"
                    class="basis-full text-[12px] text-ink-2"
                  >
                    {{ t('contacts.phones.primaryHelp') }}
                  </p>
                  <BtnSecondary
                    v-else-if="phoneOptions.length > 1 && opt.status !== 'invalid'"
                    small
                    class="min-h-[44px] lg:min-h-0"
                    :disabled="settingPhone !== null"
                    data-testid="contact-use-for-notices"
                    @click="useForNotices(opt)"
                  >
                    {{ t('contacts.phones.useForNotices') }}
                  </BtnSecondary>
                </li>
              </ul>
              <template v-else>
                <p class="text-[14px] text-ink">
                  {{ shown.primary_phone }}
                </p>
                <!-- Extra phones -->
                <div
                  v-for="ph in extraPhones"
                  :key="ph.id"
                  class="mt-1 flex items-center gap-1.5"
                >
                  <span class="text-[12px] text-ink-2">{{ phoneLabel(ph.label) }}</span>
                  <span class="text-[13px] text-ink-2">{{ ph.phone }}</span>
                </div>
              </template>
              <p
                v-if="phoneError"
                role="alert"
                class="mt-1.5 text-[13px] text-failed-fg"
                data-testid="contact-phone-error"
              >
                {{ phoneError }}
              </p>
            </div>
          </div>

          <!-- Primary email -->
          <div
            v-if="shown.primary_email"
            class="flex items-start gap-3"
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              class="text-ink-3 flex-shrink-0 mt-px"
            >
              <path d="M4 4h16c1.1 0 2 .9 2 2v12c0 1.1-.9 2-2 2H4c-1.1 0-2-.9-2-2V6c0-1.1.9-2 2-2z" />
              <polyline points="22,6 12,13 2,6" />
            </svg>
            <div class="flex-1">
              <p class="text-[11px] text-ink-2 uppercase tracking-[0.5px] font-semibold mb-0.5">
                {{ t('contacts.email') }}
              </p>
              <p class="text-[14px] text-ink">
                {{ shown.primary_email }}
              </p>
              <!-- Extra emails -->
              <div
                v-for="em in extraEmails"
                :key="em.id"
                class="mt-1 flex items-center gap-1.5"
              >
                <span class="text-[11px] text-ink-2 uppercase tracking-[0.3px]">{{ EMAIL_LABEL[em.label] ?? em.label }}</span>
                <span class="text-[13px] text-ink-2">{{ em.email }}</span>
              </div>
            </div>
          </div>

          <!-- Location -->
          <div
            v-if="contact.city || contact.country"
            class="flex items-center gap-3"
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              class="text-ink-3 flex-shrink-0"
            >
              <circle
                cx="12"
                cy="10"
                r="3"
              />
              <path d="M12 2a8 8 0 0 0-8 8c0 5.5 8 14 8 14s8-8.5 8-14a8 8 0 0 0-8-8z" />
            </svg>
            <div>
              <p class="text-[11px] text-ink-2 uppercase tracking-[0.5px] font-semibold mb-0.5">
                {{ t('contacts.location') }}
              </p>
              <p class="text-[14px] text-ink">
                {{ [contact.city, contact.country].filter(Boolean).join(', ') }}
              </p>
            </div>
          </div>

          <!-- Website -->
          <div
            v-if="contact.website"
            class="flex items-center gap-3"
          >
            <svg
              width="13"
              height="13"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              class="text-ink-3 flex-shrink-0"
            >
              <circle
                cx="12"
                cy="12"
                r="10"
              />
              <line
                x1="2"
                y1="12"
                x2="22"
                y2="12"
              />
              <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
            </svg>
            <div>
              <p class="text-[11px] text-ink-2 uppercase tracking-[0.5px] font-semibold mb-0.5">
                Web
              </p>
              <a
                :href="contact.website"
                target="_blank"
                rel="noopener"
                class="text-[14px] text-acid-muted hover:text-olive transition-colors truncate block"
              >
                {{ contact.website }}
              </a>
            </div>
          </div>
        </div>
      </GlassBlock>

      <!-- Tour relations -->
      <GlassBlock
        v-if="contact.tour_relations?.length"
        :title="t('contacts.tours')"
      >
        <div class="flex flex-col gap-2">
          <div
            v-for="rel in contact.tour_relations"
            :key="rel.tour"
            class="flex items-center gap-2.5 p-2 rounded-lg bg-bg-2 border border-line"
          >
            <svg
              width="11"
              height="11"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              class="text-ink-3 flex-shrink-0"
            >
              <circle
                cx="6"
                cy="19"
                r="3"
              />
              <path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15" />
              <circle
                cx="18"
                cy="5"
                r="3"
              />
            </svg>
            <div class="flex-1 min-w-0">
              <p class="text-[13px] font-semibold text-ink truncate">
                {{ rel.tour_name }}
              </p>
              <p
                v-if="rel.role_name"
                class="text-[12px] text-ink-3"
              >
                {{ rel.role_name }}
              </p>
            </div>
            <span
              v-if="rel.is_primary"
              class="text-[12px] font-bold text-olive bg-acid-dim px-1.5 py-0.5 rounded-full flex-shrink-0"
            >
              Principal
            </span>
          </div>
        </div>
      </GlassBlock>

      <!-- Notes -->
      <GlassBlock
        v-if="contact.notes"
        :title="t('contacts.notes')"
      >
        <p class="text-[14px] text-ink-2 leading-relaxed">
          {{ contact.notes }}
        </p>
      </GlassBlock>

      <!-- Notifications received -->
      <GlassBlock :title="t('contacts.notifications')">
        <div
          v-if="history.length > 0"
          class="flex flex-col gap-2"
        >
          <div
            v-for="item in history"
            :key="item.notification_uuid"
            class="flex items-center gap-2.5 p-2.5 rounded-lg bg-bg-2 border border-line"
          >
            <div
              class="w-7 h-7 rounded-lg flex items-center justify-center flex-shrink-0"
              :class="typeIconClass[item.channel]"
            >
              <svg
                width="11"
                height="11"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                v-html="typeIconPath[item.channel]"
              />
            </div>
            <div class="flex-1 min-w-0">
              <p class="text-[13px] font-semibold text-ink truncate">
                {{ item.title }}
              </p>
              <p class="text-[12px] text-ink-3 truncate">
                <span class="font-time tnum">{{ historyDate(item.reference_at) }}</span> · {{ item.tour_name }}
              </p>
              <p
                v-if="item.status === 'skipped' && item.duplicate_of_name"
                class="text-[12px] text-ink-2"
                data-testid="contact-history-skipped"
              >
                {{ t('contacts.history.skippedDuplicate', { name: item.duplicate_of_name }) }}
              </p>
            </div>
            <RecipientStatusChip
              :recipient="item"
              :confirmable="item.confirmable"
            />
          </div>
        </div>

        <!-- Loading -->
        <div
          v-if="historyLoading"
          class="flex flex-col gap-2"
          :class="history.length ? 'mt-2' : ''"
        >
          <div
            v-for="i in history.length ? 1 : 3"
            :key="i"
            class="h-[50px] rounded-lg bg-bg-2 border border-line animate-pulse"
          />
        </div>

        <!-- Error -->
        <div
          v-else-if="historyError"
          class="flex flex-col items-center gap-2 py-2"
        >
          <p class="text-[14px] text-failed-fg text-center">
            {{ historyError }}
          </p>
          <BtnSecondary
            small
            @click="loadHistory(history.length === 0)"
          >
            {{ t('reports.retry') }}
          </BtnSecondary>
        </div>

        <!-- Empty -->
        <p
          v-else-if="history.length === 0"
          class="text-[14px] text-ink-3 text-center py-2"
        >
          {{ t('contacts.noNotifications') }}
        </p>

        <!-- Load more -->
        <div
          v-else-if="historyHasMore"
          class="flex justify-center mt-2"
        >
          <BtnSecondary
            small
            @click="loadHistory(false)"
          >
            {{ t('contacts.historyLoadMore') }}
          </BtnSecondary>
        </div>
      </GlassBlock>
    </div>
  </div>
</template>
