<script setup lang="ts">
import { ref, computed, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import { useContactsStore } from '@/stores/contacts'
import { useAuthStore } from '@/stores/auth'
import { useToursStore } from '@/stores/tours'
import {
  createdContactName,
  importContactStatus,
  useGoogleContactsImport,
  type CreatedContact,
  GoogleImportScopeError,
  type GoogleContactItem,
  type GoogleImportResult,
  type ImportRole,
} from '@/composables/useGoogleContactsImport'
import { useContacts } from '@/composables/useContacts'
import { isGoogleScopeMissing } from '@/composables/useGoogleIntegration'
import { useGoogleStore } from '@/stores/google'
import AppModal from '@/components/ui/AppModal.vue'
import ContactAvatar from '@/components/contacts/ContactAvatar.vue'
import GooglePhonePicker from '@/components/contacts/GooglePhonePicker.vue'
import {
  countPrimaryPhoneIgnored,
  canPickPrimaryPhone,
  defaultPrimaryPhone,
  googleImportItem,
  hasSeveralPhones,
} from '@/utils/googlePhones'
import GoogleConnectCta from '@/components/settings/GoogleConnectCta.vue'
import GoogleConnectNotice from '@/components/settings/GoogleConnectNotice.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import ImportDropZone from '@/components/import/ImportDropZone.vue'
import ImportProgress from '@/components/import/ImportProgress.vue'
import type { ImportJob } from '@/composables/useImportJobs'
import { errorKey } from '@/utils/importReview'
import { useRouter } from 'vue-router'

const props = defineProps<{
  show: boolean
  /** Al abrirse, carga la lista de Google sola (vuelta de "Conectar Google Contactos"). */
  autoSync?: boolean
}>()
const emit = defineEmits<{ close: [] }>()
const { t } = useI18n()
const contactsStore = useContactsStore()
const authStore = useAuthStore()
const toursStore = useToursStore()
const api = useGoogleContactsImport()
const contactsApi = useContacts()
const googleStore = useGoogleStore()

// Vuelta tras conectar Google: `/contacts?import=google` reabre este modal en la pestaña Google.
const CONNECT_RETURN_TO = '/contacts?import=google'

// Sin permiso de Contactos se ofrece "Conectar Google Contactos" en lugar de cargar la lista.
const scopeMissing = ref(false)
const needsConnect = computed(
  () => !authStore.isDemoMode && (scopeMissing.value || googleStore.knownMissing('contacts'))
)

// ─── Source tab ───────────────────────────────────────────────────────────────

const source = ref<'google' | 'excel' | 'manual'>('google')

// ─── Hoja o foto (importador F1) ──────────────────────────────────────────────
// Importa a la gira activa: sin gira o sin ser admin de ella, solo se explica por qué no.
const router = useRouter()
const importTourUuid = computed(() => toursStore.activeTour?.uuid ?? '')
const importIsAdmin = computed(() => toursStore.activeTour?.current_user_is_admin === true)
const importJobUuid = ref<string | null>(null)
const importFailed = ref('')

function resetImport() {
  importJobUuid.value = null
  importFailed.value = ''
}

function onImportReady(job: ImportJob) {
  resetImport()
  emit('close')
  void router.push({ name: 'tour-import', params: { jobUuid: job.uuid } })
}

function onImportFailed(job: ImportJob) {
  importFailed.value = t(
    job.status === 'discarded' && job.error_code !== 'expired'
      ? 'importer.errors.generic'
      : errorKey(job.error_code)
  )
}

watch(
  () => props.show,
  (open) => {
    if (!open) resetImport()
  }
)

// ─── Shared roles (used by Google + manual tabs) ──────────────────────────────

const roles = ref<ImportRole[]>([])

async function loadRoles() {
  if (roles.value.length === 0) {
    roles.value = await api.fetchRoles()
  }
}

// ─── Google state machine ─────────────────────────────────────────────────────
// La lista se lee en vivo de Google y no se guarda: solo se guardan los que se importan.

/** Máximo de peticiones simultáneas al vincular los importados a la gira. */
const LINK_CONCURRENCY = 4

type Step = 'idle' | 'loading' | 'selecting' | 'importing' | 'done'

const step = ref<Step>('idle')
const contacts = ref<GoogleContactItem[]>([])
const truncated = ref(false)
const total = ref(0)
const error = ref('')
const searchFilter = ref('')

// Estado local por `resource_name`: seleccionado + rol elegido + teléfono para los avisos
interface RowState {
  selected: boolean
  roleUuid: string
  /** Solo cuenta si el contacto tiene varios teléfonos (spec 2026-12-06, §4.2). */
  primaryPhone: string
}
const contactState = ref<Record<string, RowState>>({})

const filteredContacts = computed(() => {
  const q = searchFilter.value.toLowerCase().trim()
  if (!q) return contacts.value
  return contacts.value.filter(
    (c) =>
      c.display_name.toLowerCase().includes(q) ||
      c.primary_email.toLowerCase().includes(q) ||
      c.primary_phone.toLowerCase().includes(q) ||
      c.company_name.toLowerCase().includes(q) ||
      c.job_title.toLowerCase().includes(q)
  )
})

const selectedNames = computed(() =>
  Object.entries(contactState.value)
    .filter(([, s]) => s.selected)
    .map(([name]) => name)
)

const contactsByName = computed(() => new Map(contacts.value.map((c) => [c.resource_name, c])))

/** Seleccionados con varios teléfonos: se avisa encima de «Importar» (no bloquea, P3). */
const multiPhoneSelected = computed(
  () =>
    selectedNames.value.filter((name) => {
      const c = contactsByName.value.get(name)
      return !!c && canPickPrimaryPhone(c)
    }).length
)

// Contactos de Giras ya vinculados a la gira activa: un contacto importado para otra gira (o
// cuyo vínculo falló) sigue siendo seleccionable aquí.
const linkedUuids = ref<Set<string> | null>(null)
let linkedRequest = 0

async function loadLinked() {
  const req = ++linkedRequest
  const tourUuid = importTourUuid.value
  const linked = tourUuid ? await api.fetchTourContactUuids(tourUuid) : new Set<string>()
  if (req !== linkedRequest) return
  linkedUuids.value = linked
  // Al cambiar de gira, lo que ya está en la nueva no puede quedar seleccionado.
  contacts.value.forEach((c) => {
    const s = contactState.value[c.resource_name]
    if (s?.selected && importContactStatus(c, linked) === 'inTour') s.selected = false
  })
}

function statusOf(c: GoogleContactItem) {
  return importContactStatus(c, linkedUuids.value)
}

const selectableContacts = computed(() =>
  filteredContacts.value.filter((c) => statusOf(c) !== 'inTour')
)

const allFilteredSelected = computed(
  () =>
    selectableContacts.value.length > 0 &&
    selectableContacts.value.every((c) => contactState.value[c.resource_name]?.selected)
)

function toggleAll() {
  const val = !allFilteredSelected.value
  selectableContacts.value.forEach((c) => {
    const s = contactState.value[c.resource_name]
    if (s) s.selected = val
  })
}

function toggleRow(c: GoogleContactItem) {
  const s = contactState.value[c.resource_name]
  if (statusOf(c) !== 'inTour' && s) s.selected = !s.selected
}

function initContactState(list: GoogleContactItem[]) {
  const state: Record<string, RowState> = {}
  list.forEach((c) => {
    // Solo se precarga un rol que exista en el desplegable (si no, quedaría seleccionado sin verse).
    const roleUuid = c.role && roles.value.some((r) => r.uuid === c.role?.uuid) ? c.role.uuid : ''
    state[c.resource_name] = { selected: false, roleUuid, primaryPhone: defaultPrimaryPhone(c) }
  })
  contactState.value = state
}

function onGoogleError(e: unknown, fallbackKey: string) {
  if (isGoogleScopeMissing(e)) {
    // Sin texto de error genérico: el estado `idle` ya muestra "Conectar Google Contactos".
    scopeMissing.value = true
    googleStore.load(true)
  } else {
    console.error('[ImportContactsModal]', e)
    error.value = t(fallbackKey)
  }
  step.value = 'idle'
}

let loadRequest = 0

async function loadGoogle() {
  const req = ++loadRequest
  error.value = ''
  step.value = 'loading'
  try {
    const [, list] = await Promise.all([loadRoles(), api.fetchGoogleContacts(), loadLinked()])
    if (req !== loadRequest) return
    contacts.value = list.results
    truncated.value = list.truncated
    total.value = list.total
    initContactState(list.results)
    step.value = 'selecting'
  } catch (e) {
    if (req !== loadRequest) return
    onGoogleError(e, 'contacts.googleImport.loadError')
  }
}

watch(
  () => props.show,
  async (val) => {
    if (!val || authStore.isDemoMode) return
    await googleStore.load()
    if (props.autoSync && !needsConnect.value && step.value === 'idle') loadGoogle()
  },
  { immediate: true }
)

watch(importTourUuid, () => {
  if (step.value === 'selecting') void loadLinked()
})

/** Contactos que no se han podido importar o vincular a la gira en la última importación. */
const linkFailed = ref(0)
const importedOk = ref(0)
/** Ya importados en los que el backend no ha cambiado el teléfono principal elegido. */
const primaryIgnored = ref(0)

async function doImport() {
  if (selectedNames.value.length === 0) return
  // Al cerrar el modal `loadRequest` cambia: lo que acabe después no pinta nada.
  const req = loadRequest
  step.value = 'importing'
  error.value = ''
  linkFailed.value = 0
  importedOk.value = 0
  primaryIgnored.value = 0
  const tourUuid = toursStore.activeTour?.uuid
  const items = selectedNames.value.map((name) =>
    googleImportItem(
      contactsByName.value.get(name) ?? { resource_name: name, primary_phone: '' },
      contactState.value[name]
    )
  )
  let result: GoogleImportResult
  let scopeError: unknown = null
  try {
    result = await api.importGoogleContacts(items)
  } catch (e) {
    if (!(e instanceof GoogleImportScopeError)) {
      if (req === loadRequest) onGoogleError(e, 'contacts.googleImport.importError')
      return
    }
    // 403 a mitad: se vincula lo ya importado y después se pide reconectar.
    result = e.partial
    scopeError = e.scopeError
  }
  if (req !== loadRequest) return
  if (result.results.length === 0) {
    // Nada importado (todos los lotes fallaron o sin permiso): no hay "importados" que celebrar.
    if (scopeError) onGoogleError(scopeError, 'contacts.googleImport.importError')
    else {
      error.value = t('contacts.googleImport.importError')
      step.value = 'idle'
    }
    return
  }
  // Sin el vínculo, el contacto no sale en el panel (filtra por gira): un fallo se cuenta y se
  // muestra, nunca se traga en silencio.
  let failed = result.failed.length
  const uuids = result.results.map((r) => r.contact_uuid)
  if (tourUuid) {
    for (let i = 0; i < uuids.length; i += LINK_CONCURRENCY) {
      const batch = uuids.slice(i, i + LINK_CONCURRENCY)
      const settled = await Promise.allSettled(
        batch.map((uuid) => contactsApi.addToTour(uuid, tourUuid))
      )
      settled.forEach((r, j) => {
        if (r.status === 'rejected') {
          failed++
          console.error('[ImportContactsModal] add_to_tour', batch[j], r.reason)
        }
      })
    }
  }
  await contactsStore.fetchContacts()
  if (req !== loadRequest) return
  if (scopeError) {
    onGoogleError(scopeError, 'contacts.googleImport.importError')
    return
  }
  linkFailed.value = failed
  importedOk.value = Math.max(0, items.length - failed)
  primaryIgnored.value = countPrimaryPhoneIgnored(result.results)
  step.value = 'done'
}

// ─── Manual create ────────────────────────────────────────────────────────────

type ManualStep = 'form' | 'saving' | 'done'
const manualStep = ref<ManualStep>('form')
const manualError = ref('')
const createdContact = ref<CreatedContact | null>(null)

const form = reactive({
  contact_type: 'person' as 'person' | 'company',
  first_name: '',
  last_name: '',
  company_name: '',
  job_title: '',
  role: '',
  primary_email: '',
  primary_phone: '',
  city: '',
  country: '',
  website: '',
  notes: '',
  is_favorite: false,
  is_emergency: false,
})

function resetManualForm() {
  Object.assign(form, {
    contact_type: 'person',
    first_name: '',
    last_name: '',
    company_name: '',
    job_title: '',
    role: '',
    primary_email: '',
    primary_phone: '',
    city: '',
    country: '',
    website: '',
    notes: '',
    is_favorite: false,
    is_emergency: false,
  })
  manualStep.value = 'form'
  manualError.value = ''
  createdContact.value = null
}

const manualValid = computed(() => {
  if (form.contact_type === 'person') return !!(form.first_name.trim() || form.last_name.trim())
  return !!form.company_name.trim()
})

async function submitManual() {
  if (!manualValid.value) return
  manualStep.value = 'saving'
  manualError.value = ''
  try {
    await loadRoles()
    const payload: Record<string, unknown> = {
      contact_type: form.contact_type,
      first_name: form.first_name.trim(),
      last_name: form.last_name.trim(),
      company_name: form.company_name.trim(),
      job_title: form.job_title.trim(),
      primary_email: form.primary_email.trim(),
      primary_phone: form.primary_phone.trim(),
      city: form.city.trim(),
      country: form.country.trim(),
      website: form.website.trim(),
      notes: form.notes.trim(),
      is_favorite: form.is_favorite,
      is_emergency: form.is_emergency,
    }
    if (form.role) payload.role = form.role

    const created = await api.createContact(payload)
    createdContact.value = created

    const tourUuid = toursStore.activeTour?.uuid
    if (tourUuid) {
      // Non-fatal — the contact is created either way, just may need manual
      // linking to the tour later if this fails.
      await contactsApi.addToTour(created.uuid, tourUuid).catch(() => null)
    }

    contactsStore.fetchContacts()
    manualStep.value = 'done'
  } catch (e) {
    console.error('[ImportContactsModal] crear contacto', e)
    manualError.value = t('onboarding.crew.createError')
    manualStep.value = 'form'
  }
}

// ─── Load roles when switching to manual tab ──────────────────────────────────

watch(source, (val) => {
  if (val === 'manual' && !authStore.isDemoMode) loadRoles()
})

// ─── Reset when modal closes ───────────────────────────────────────────────────

watch(
  () => props.show,
  (val) => {
    if (!val) {
      // Invalida al momento cargas e importaciones en curso (no esperan al reset).
      loadRequest++
      setTimeout(() => {
        step.value = 'idle'
        contacts.value = []
        truncated.value = false
        total.value = 0
        searchFilter.value = ''
        error.value = ''
        contactState.value = {}
        linkedUuids.value = null
        linkFailed.value = 0
        resetManualForm()
        source.value = 'google'
        scopeMissing.value = false
      }, 300)
    }
  },
)
</script>

<template>
  <AppModal
    :show="show"
    @close="emit('close')"
  >
    <!-- Close button -->
    <button
      type="button"
      :aria-label="t('common.close')"
      class="absolute top-3.5 right-3.5 flex items-center justify-center w-[26px] h-[26px] rounded-[7px] border border-line bg-glass text-ink-2 cursor-pointer hover:bg-glass-hover hover:text-ink"
      @click="emit('close')"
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

    <!-- Header -->
    <div class="flex items-center gap-2.5 mb-[18px]">
      <div class="w-[34px] h-[34px] rounded-[9px] bg-acid-dim text-acid-muted flex items-center justify-center flex-shrink-0">
        <svg
          width="15"
          height="15"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
          <circle
            cx="9"
            cy="7"
            r="4"
          />
          <line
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
      </div>
      <div>
        <p class="text-[15px] font-bold text-ink">
          {{ t('modal.importContacts') }}
        </p>
        <p class="text-[13px] text-ink-2 mt-px">
          {{ t('modal.importContactsSub') }}
        </p>
      </div>
    </div>

    <!-- Source selector -->
    <div class="grid grid-cols-3 gap-2 mb-5">
      <div
        v-for="opt in [
          { key: 'google', label: 'Google', sub: t('contacts.googleImport.sourceSub'), color: 'var(--brand-blue)' },
          { key: 'manual', label: t('onboarding.crew.manual'), sub: t('onboarding.crew.manualSub'), color: 'var(--acid-muted)' },
          { key: 'excel', label: t('importer.contactsTab.label'), sub: t('importer.contactsTab.sub'), color: 'var(--ink-3)' },
        ]"
        :key="opt.key"
        class="bg-glass border rounded-xl p-3 text-center cursor-pointer transition-all duration-200"
        :class="source === opt.key ? 'border-line-acid bg-glass-active' : 'border-line hover:bg-glass-2'"
        @click="source = opt.key as 'google' | 'manual' | 'excel'"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          :stroke="source === opt.key ? opt.color : 'var(--ink-3)'"
          stroke-width="1.5"
          stroke-linecap="round"
          stroke-linejoin="round"
          class="mx-auto mb-1.5"
        >
          <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle
            cx="9"
            cy="7"
            r="4"
          />
          <path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
        </svg>
        <p class="text-[12px] font-semibold text-ink">
          {{ opt.label }}
        </p>
        <p class="text-[12px] text-ink-3 mt-0.5">
          {{ opt.sub }}
        </p>
      </div>
    </div>

    <!-- ── Google tab ────────────────────────────────────────────────────────── -->
    <template v-if="source === 'google'">
      <div
        v-if="authStore.isDemoMode"
        class="bg-glass border border-line rounded-lg px-3.5 py-3 text-center mb-4"
      >
        <svg
          class="mx-auto mb-1.5 text-ink-4"
          width="18"
          height="18"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        >
          <circle
            cx="12"
            cy="12"
            r="10"
          /><line
            x1="12"
            y1="8"
            x2="12"
            y2="12"
          /><line
            x1="12"
            y1="16"
            x2="12.01"
            y2="16"
          />
        </svg>
        <p class="text-[14px] font-semibold text-ink-2 mb-0.5">
          {{ t('onboarding.calendar.demoTitle') }}
        </p>
        <p class="text-[13px] text-ink-3">
          {{ t('onboarding.crew.demoBody') }}
        </p>
      </div>

      <template v-else>
        <GoogleConnectNotice purpose="contacts" />

        <!-- IDLE sin permiso de Google Contactos -->
        <GoogleConnectCta
          v-if="step === 'idle' && needsConnect"
          purpose="contacts"
          :return-to="CONNECT_RETURN_TO"
          :intro="t('googleIntegration.missing.contacts')"
        />

        <!-- IDLE -->
        <div
          v-else-if="step === 'idle'"
          class="text-center"
          data-testid="contacts-sync-idle"
        >
          <div class="bg-glass border border-line rounded-xl p-5 mb-4">
            <div class="w-10 h-10 rounded-xl bg-scheduled-bg flex items-center justify-center mx-auto mb-3">
              <svg
                viewBox="0 0 24 24"
                width="18"
                height="18"
                aria-hidden="true"
              >
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
            </div>
            <p class="text-[15px] font-semibold text-ink mb-1">
              Google Contacts
            </p>
            <p class="text-[13px] text-ink-2">
              {{ t('contacts.googleImport.intro') }}
            </p>
          </div>
          <p
            v-if="error"
            role="alert"
            class="text-[13px] text-failed-fg mb-3"
            data-test="google-error"
          >
            {{ error }}
          </p>
          <BtnPrimary
            full
            data-testid="contacts-start-sync"
            @click="loadGoogle"
          >
            {{ t('contacts.googleImport.load') }}
          </BtnPrimary>
        </div>

        <!-- LOADING -->
        <div
          v-else-if="step === 'loading'"
          class="text-center py-6"
        >
          <svg
            class="animate-spin text-olive mx-auto mb-3"
            width="24"
            height="24"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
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
          <p class="text-[15px] font-semibold text-ink mb-1">
            {{ t('contacts.googleImport.loading') }}
          </p>
          <p class="text-[13px] text-ink-2">
            {{ t('contacts.googleImport.loadingHint') }}
          </p>
        </div>

        <!-- SELECTING -->
        <div v-else-if="step === 'selecting'">
          <p
            v-if="truncated"
            class="text-[13px] text-pending-fg bg-pending-bg rounded-sm px-3 py-2 mb-2.5"
            data-test="google-truncated"
          >
            {{ t('contacts.googleImport.truncated', { max: total }) }}
          </p>
          <p
            v-if="contacts.length === 0"
            class="py-6 text-center text-[14px] text-ink-2 border border-line rounded-lg mb-3"
            data-test="google-empty"
          >
            {{ t('contacts.googleImport.empty') }}
          </p>
          <template v-else>
            <div class="flex items-center gap-[7px] bg-glass border border-line rounded px-2.5 py-2 mb-2.5">
              <svg
                width="11"
                height="11"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
                class="text-ink-4 flex-shrink-0"
                aria-hidden="true"
              >
                <circle
                  cx="11"
                  cy="11"
                  r="8"
                /><line
                  x1="21"
                  y1="21"
                  x2="16.65"
                  y2="16.65"
                />
              </svg>
              <input
                v-model="searchFilter"
                :placeholder="t('contacts.googleImport.filterPlaceholder')"
                :aria-label="t('contacts.googleImport.filterPlaceholder')"
                class="flex-1 bg-transparent border-none outline-none text-ink text-[14px] placeholder:text-ink-4"
                data-test="google-filter"
              >
              <button
                v-if="searchFilter"
                type="button"
                class="text-ink-4 hover:text-ink border-none bg-transparent cursor-pointer"
                :aria-label="t('common.close')"
                @click="searchFilter = ''"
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
                  aria-hidden="true"
                ><line
                  x1="18"
                  y1="6"
                  x2="6"
                  y2="18"
                /><line
                  x1="6"
                  y1="6"
                  x2="18"
                  y2="18"
                /></svg>
              </button>
            </div>
            <div class="flex items-center gap-2 px-1 mb-1.5">
              <button
                type="button"
                class="flex items-center gap-2 min-h-[44px] lg:min-h-0 border-none bg-transparent p-0 cursor-pointer"
                data-test="google-select-all"
                @click="toggleAll"
              >
                <span
                  class="w-4 h-4 rounded border-[1.5px] flex items-center justify-center flex-shrink-0"
                  :class="allFilteredSelected ? 'bg-acid border-acid' : 'border-line-2 bg-glass'"
                >
                  <svg
                    v-if="allFilteredSelected"
                    width="8"
                    height="8"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="3.5"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    class="text-ink"
                    aria-hidden="true"
                  ><polyline points="20 6 9 17 4 12" /></svg>
                </span>
                <span class="text-[12px] text-ink-2">{{
                  allFilteredSelected
                    ? t('contacts.googleImport.deselectAll', { n: selectableContacts.length })
                    : t('contacts.googleImport.selectAll', { n: selectableContacts.length })
                }}</span>
              </button>
              <span
                class="ml-auto text-[12px] text-olive font-semibold"
                data-test="google-selected-count"
              >{{ t('contacts.googleImport.selectedCount', { n: selectedNames.length }, selectedNames.length) }}</span>
            </div>
            <div class="max-h-56 overflow-y-auto mb-2 border border-line rounded-lg overflow-hidden">
              <div
                v-if="filteredContacts.length === 0"
                class="py-6 text-center text-[14px] text-ink-2"
              >
                {{ t('contacts.googleImport.noMatches') }}
              </div>
              <template
                v-for="c in filteredContacts"
                :key="c.resource_name"
              >
                <div
                  class="flex items-center gap-2 px-2.5 py-2 min-h-[44px] transition-colors border-b border-line last:border-b-0"
                  :class="statusOf(c) === 'inTour' ? 'cursor-default' : contactState[c.resource_name]?.selected ? 'bg-glass-active cursor-pointer' : 'hover:bg-glass cursor-pointer'"
                  :data-test="`import-row-${c.resource_name}`"
                  @click="toggleRow(c)"
                >
                  <!-- Checkbox / indicador de ya en la gira -->
                  <div
                    class="w-4 h-4 rounded border-[1.5px] flex items-center justify-center flex-shrink-0"
                    :class="statusOf(c) === 'inTour' ? 'bg-wa-bg border-wa-fg' : contactState[c.resource_name]?.selected ? 'bg-acid border-acid' : 'border-line-2 bg-glass'"
                  >
                    <svg
                      v-if="statusOf(c) === 'inTour'"
                      width="8"
                      height="8"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="var(--wa-fg)"
                      stroke-width="3.5"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      aria-hidden="true"
                    ><polyline points="20 6 9 17 4 12" /></svg>
                    <svg
                      v-else-if="contactState[c.resource_name]?.selected"
                      width="8"
                      height="8"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="3.5"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                      class="text-ink"
                      aria-hidden="true"
                    ><polyline points="20 6 9 17 4 12" /></svg>
                  </div>
                  <ContactAvatar
                    :photo-url="c.photo_url"
                    :first-name="c.first_name"
                    :last-name="c.last_name"
                    :fallback-name="c.display_name"
                    :bg="c.role?.color"
                    size-class="w-7 h-7 border border-line"
                  />
                  <div class="flex-1 min-w-0">
                    <p
                      class="text-[14px] font-medium truncate leading-snug"
                      :class="statusOf(c) === 'inTour' ? 'text-ink-2' : 'text-ink'"
                    >
                      {{ c.display_name }}
                    </p>
                    <p class="text-[12px] text-ink-2 truncate">
                      {{ c.primary_email || c.primary_phone || c.job_title || '—' }}
                    </p>
                    <p
                      v-if="hasSeveralPhones(c)"
                      class="text-[12px] text-ink-2 truncate"
                      data-test="import-phones-count"
                    >
                      {{ t('contacts.googleImport.phonesCount', { n: c.phones?.length ?? 0 }) }}
                    </p>
                    <p
                      v-if="statusOf(c) === 'unlinked'"
                      class="text-[12px] text-ink-2 truncate"
                      data-test="import-unlinked"
                    >
                      {{ t('contacts.googleImport.unlinked') }}
                    </p>
                  </div>
                  <div
                    class="flex-shrink-0"
                    @click.stop
                  >
                    <StatusBadge
                      v-if="statusOf(c) === 'inTour'"
                      status="off"
                      :label="t('contacts.googleImport.inTour')"
                      size="sm"
                      data-test="already-imported"
                    />
                    <div
                      v-else-if="contactState[c.resource_name]"
                      class="relative flex items-center gap-1"
                    >
                      <div
                        v-if="contactState[c.resource_name].roleUuid"
                        class="w-1.5 h-1.5 rounded-full flex-shrink-0"
                        :style="{ background: roles.find((r) => r.uuid === contactState[c.resource_name].roleUuid)?.color ?? 'var(--ink-3)' }"
                      />
                      <select
                        v-model="contactState[c.resource_name].roleUuid"
                        :aria-label="t('onboarding.crew.role')"
                        class="bg-glass border border-line rounded px-1.5 py-1 text-ink-2 text-[12px] outline-none focus-visible:ring-2 focus-visible:ring-olive transition-colors appearance-none cursor-pointer max-w-[90px]"
                      >
                        <option value="">
                          {{ t('contacts.googleImport.noRole') }}
                        </option>
                        <option
                          v-for="r in roles"
                          :key="r.uuid"
                          :value="r.uuid"
                        >
                          {{ r.name }}
                        </option>
                      </select>
                    </div>
                  </div>
                </div>
                <div
                  v-if="canPickPrimaryPhone(c) && contactState[c.resource_name]?.selected && statusOf(c) !== 'inTour'"
                  class="px-2.5 pb-2 pl-[52px] border-b border-line bg-glass-active"
                >
                  <GooglePhonePicker
                    v-model="contactState[c.resource_name].primaryPhone"
                    :phones="c.phones ?? []"
                    :name="`primary-${c.resource_name}`"
                  />
                </div>
              </template>
            </div>
          </template>
          <p
            v-if="multiPhoneSelected > 0"
            class="text-[13px] text-pending-fg bg-pending-bg rounded-sm px-2.5 py-2 mb-2"
            data-test="google-multi-phone-warning"
          >
            {{ t('contacts.googleImport.multiPhoneWarning', { n: multiPhoneSelected }, multiPhoneSelected) }}
          </p>
          <p
            class="text-[13px] text-ink-2 mb-4"
            data-test="google-privacy-note"
          >
            {{ t('contacts.googleImport.privacyNote') }}
          </p>
          <div class="flex gap-2">
            <BtnPrimary
              full
              :disabled="selectedNames.length === 0"
              data-test="google-import"
              @click="doImport"
            >
              <svg
                width="11"
                height="11"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.5"
                stroke-linecap="round"
                stroke-linejoin="round"
                aria-hidden="true"
              ><polyline points="20 6 9 17 4 12" /></svg>
              {{
                selectedNames.length > 0
                  ? t('contacts.googleImport.importN', { n: selectedNames.length }, selectedNames.length)
                  : t('contacts.googleImport.importSelected')
              }}
            </BtnPrimary>
            <BtnSecondary
              :aria-label="t('contacts.googleImport.back')"
              :title="t('contacts.googleImport.back')"
              data-test="google-back"
              @click="step = 'idle'"
            >
              ↩
            </BtnSecondary>
          </div>
        </div>

        <!-- IMPORTING -->
        <div
          v-else-if="step === 'importing'"
          class="text-center py-6"
        >
          <svg
            class="animate-spin text-olive mx-auto mb-3"
            width="22"
            height="22"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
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
          <p class="text-[15px] text-ink-2">
            {{ t('contacts.googleImport.importing') }}
          </p>
        </div>

        <!-- DONE -->
        <div
          v-else-if="step === 'done'"
          class="text-center py-4"
        >
          <div class="w-10 h-10 rounded-xl bg-acid flex items-center justify-center mx-auto mb-3">
            <svg
              width="18"
              height="18"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.5"
              stroke-linecap="round"
              stroke-linejoin="round"
              class="text-ink"
              aria-hidden="true"
            ><polyline points="20 6 9 17 4 12" /></svg>
          </div>
          <p class="text-[15px] font-bold text-ink mb-1">
            {{ t('contacts.googleImport.importedTitle') }}
          </p>
          <p class="text-[13px] text-ink-2 mb-4">
            {{ t('onboarding.crew.importedCount', importedOk) }}
          </p>
          <p
            v-if="linkFailed > 0"
            role="alert"
            class="text-[13px] text-failed-fg mb-4"
            data-test="import-link-error"
          >
            {{ t('contacts.googleImport.importFailed', { n: linkFailed }, linkFailed) }}
          </p>
          <p
            v-if="primaryIgnored > 0"
            class="text-[13px] text-ink-2 mb-4"
            data-test="import-primary-ignored"
          >
            {{ t('contacts.googleImport.primaryIgnored', { n: primaryIgnored }, primaryIgnored) }}
          </p>
          <BtnPrimary
            full
            @click="emit('close')"
          >
            {{ t('common.close') }}
          </BtnPrimary>
        </div>
      </template>
    </template>

    <!-- ── Manual create tab ─────────────────────────────────────────────────── -->
    <template v-else-if="source === 'manual'">
      <!-- SAVING -->
      <div
        v-if="manualStep === 'saving'"
        class="text-center py-6"
      >
        <svg
          class="animate-spin text-olive mx-auto mb-3"
          width="22"
          height="22"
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
        <p class="text-[15px] text-ink-2">
          {{ t('onboarding.crew.creating') }}
        </p>
      </div>

      <!-- DONE -->
      <div
        v-else-if="manualStep === 'done'"
        class="text-center py-4"
      >
        <div class="w-10 h-10 rounded-xl bg-acid flex items-center justify-center mx-auto mb-3">
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            class="text-ink"
            stroke-width="2.5"
            stroke-linecap="round"
            stroke-linejoin="round"
          ><polyline points="20 6 9 17 4 12" /></svg>
        </div>
        <p class="text-[15px] font-bold text-ink mb-1">
          {{ t('onboarding.crew.createdTitle') }}
        </p>
        <p class="text-[13px] text-ink-3 mb-4">
          {{ t('contacts.googleImport.manualCreated', { name: createdContactName(createdContact) }) }}
        </p>
        <div class="flex gap-2">
          <BtnPrimary
            full
            @click="resetManualForm"
          >
            {{ t('onboarding.crew.addAnother') }}
          </BtnPrimary>
          <BtnSecondary
            full
            @click="emit('close')"
          >
            {{ t('common.close') }}
          </BtnSecondary>
        </div>
      </div>

      <!-- FORM -->
      <div
        v-else
        class="space-y-3"
      >
        <!-- Pista hacia el importador (F1, lote 3) -->
        <p
          v-if="!authStore.isDemoMode"
          class="flex flex-wrap items-center gap-x-1.5 text-[14px] text-ink-2"
          data-test="manual-import-hint"
        >
          <span>{{ t('importer.contactsTab.manualHint') }}</span>
          <button
            type="button"
            class="inline-flex items-center min-h-[44px] lg:min-h-0 p-0 border-none bg-transparent text-[14px] font-semibold text-olive hover:text-olive-strong cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive rounded-sm"
            data-test="manual-import-hint-cta"
            @click="source = 'excel'"
          >
            {{ t('importer.contactsTab.manualHintCta') }}
          </button>
        </p>

        <!-- Contact type toggle -->
        <div class="flex gap-[3px] bg-glass border border-line rounded-[7px] p-0.5">
          <button
            v-for="ct in [{ key: 'person', label: t('onboarding.crew.person') }, { key: 'company', label: t('onboarding.crew.company') }]"
            :key="ct.key"
            class="flex-1 py-[5px] rounded-[5px] border-none text-[13px] font-semibold cursor-pointer transition-all duration-150"
            :class="form.contact_type === ct.key ? 'bg-acid text-ink' : 'bg-transparent text-ink-3 hover:text-ink'"
            @click="form.contact_type = ct.key as 'person' | 'company'"
          >
            {{ ct.label }}
          </button>
        </div>

        <!-- Name fields -->
        <div
          v-if="form.contact_type === 'person'"
          class="grid grid-cols-2 gap-2"
        >
          <div>
            <label class="text-[12px] font-semibold text-ink-3 block mb-1">{{ t('onboarding.crew.firstName') }} *</label>
            <input
              v-model="form.first_name"
              :placeholder="t('onboarding.crew.firstNamePlaceholder')"
              class="w-full bg-glass border border-line rounded px-2.5 py-2 text-ink text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-olive transition-colors placeholder:text-ink-4"
            >
          </div>
          <div>
            <label class="text-[12px] font-semibold text-ink-3 block mb-1">{{ t('onboarding.crew.lastName') }}</label>
            <input
              v-model="form.last_name"
              :placeholder="t('onboarding.crew.lastNamePlaceholder')"
              class="w-full bg-glass border border-line rounded px-2.5 py-2 text-ink text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-olive transition-colors placeholder:text-ink-4"
            >
          </div>
        </div>
        <div v-else>
          <label class="text-[12px] font-semibold text-ink-3 block mb-1">{{ t('onboarding.crew.company') }} *</label>
          <input
            v-model="form.company_name"
            :placeholder="t('onboarding.crew.companyPlaceholder')"
            class="w-full bg-glass border border-line rounded px-2.5 py-2 text-ink text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-olive transition-colors placeholder:text-ink-4"
          >
        </div>

        <!-- Role + Job title -->
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="text-[12px] font-semibold text-ink-3 block mb-1">{{ t('onboarding.crew.role') }}</label>
            <div class="relative flex items-center">
              <div
                v-if="form.role"
                class="absolute left-2.5 w-2 h-2 rounded-full flex-shrink-0 pointer-events-none"
                :style="{ background: roles.find((r) => r.uuid === form.role)?.color ?? 'var(--ink-3)' }"
              />
              <select
                v-model="form.role"
                class="w-full bg-glass border border-line rounded py-2 text-ink text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-olive transition-colors appearance-none cursor-pointer"
                :class="form.role ? 'pl-7 pr-2.5' : 'px-2.5'"
              >
                <option value="">
                  {{ t('contacts.googleImport.noRole') }}
                </option>
                <option
                  v-for="r in roles"
                  :key="r.uuid"
                  :value="r.uuid"
                >
                  {{ r.name }}
                </option>
              </select>
            </div>
          </div>
          <div>
            <label class="text-[12px] font-semibold text-ink-3 block mb-1">{{ t('onboarding.crew.jobTitle') }}</label>
            <input
              v-model="form.job_title"
              :placeholder="t('onboarding.crew.jobTitlePlaceholder')"
              class="w-full bg-glass border border-line rounded px-2.5 py-2 text-ink text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-olive transition-colors placeholder:text-ink-4"
            >
          </div>
        </div>

        <!-- Email + Phone -->
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="text-[12px] font-semibold text-ink-3 block mb-1">{{ t('onboarding.crew.email') }}</label>
            <input
              v-model="form.primary_email"
              type="email"
              :placeholder="t('onboarding.crew.emailPlaceholder')"
              class="w-full bg-glass border border-line rounded px-2.5 py-2 text-ink text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-olive transition-colors placeholder:text-ink-4"
            >
          </div>
          <div>
            <label class="text-[12px] font-semibold text-ink-3 block mb-1">{{ t('onboarding.crew.phone') }}</label>
            <input
              v-model="form.primary_phone"
              type="tel"
              :placeholder="t('onboarding.crew.phonePlaceholder')"
              class="w-full bg-glass border border-line rounded px-2.5 py-2 text-ink text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-olive transition-colors placeholder:text-ink-4"
            >
          </div>
        </div>

        <!-- City + Country -->
        <div class="grid grid-cols-2 gap-2">
          <div>
            <label class="text-[12px] font-semibold text-ink-3 block mb-1">{{ t('onboarding.crew.city') }}</label>
            <input
              v-model="form.city"
              :placeholder="t('onboarding.crew.cityPlaceholder')"
              class="w-full bg-glass border border-line rounded px-2.5 py-2 text-ink text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-olive transition-colors placeholder:text-ink-4"
            >
          </div>
          <div>
            <label class="text-[12px] font-semibold text-ink-3 block mb-1">{{ t('onboarding.crew.country') }}</label>
            <input
              v-model="form.country"
              :placeholder="t('onboarding.crew.countryPlaceholder')"
              class="w-full bg-glass border border-line rounded px-2.5 py-2 text-ink text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-olive transition-colors placeholder:text-ink-4"
            >
          </div>
        </div>

        <!-- Notes -->
        <div>
          <label class="text-[12px] font-semibold text-ink-3 block mb-1">{{ t('onboarding.crew.notes') }}</label>
          <textarea
            v-model="form.notes"
            rows="2"
            :placeholder="t('onboarding.crew.notesPlaceholder')"
            class="w-full bg-glass border border-line rounded px-2.5 py-2 text-ink text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-olive transition-colors placeholder:text-ink-4 resize-none"
          />
        </div>

        <!-- Toggles -->
        <div class="flex gap-2">
          <button
            class="flex-1 flex items-center gap-2 px-3 py-2.5 rounded border transition-all cursor-pointer"
            :class="form.is_favorite ? 'border-olive bg-glass-active text-olive' : 'border-line bg-glass text-ink-3 hover:border-line-2 hover:text-ink'"
            @click="form.is_favorite = !form.is_favorite"
          >
            <svg
              width="11"
              height="11"
              viewBox="0 0 24 24"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              :fill="form.is_favorite ? 'currentColor' : 'none'"
            >
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
            </svg>
            <span class="text-[13px] font-medium">{{ t('onboarding.crew.favorite') }}</span>
          </button>
          <button
            class="flex-1 flex items-center gap-2 px-3 py-2.5 rounded border transition-all cursor-pointer"
            :class="form.is_emergency ? 'border-brand-orange bg-glass-active text-brand-orange' : 'border-line bg-glass text-ink-3 hover:border-line-2 hover:text-ink'"
            @click="form.is_emergency = !form.is_emergency"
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
              <polygon points="7.86 2 16.14 2 22 7.86 22 16.14 16.14 22 7.86 22 2 16.14 2 7.86 7.86 2" />
              <line
                x1="12"
                y1="8"
                x2="12"
                y2="12"
              /><line
                x1="12"
                y1="16"
                x2="12.01"
                y2="16"
              />
            </svg>
            <span class="text-[13px] font-medium">{{ t('onboarding.crew.emergency') }}</span>
          </button>
        </div>

        <p
          v-if="manualError"
          class="text-[13px] text-failed-fg"
        >
          {{ manualError }}
        </p>

        <!-- Actions -->
        <div class="flex gap-2 pt-1">
          <BtnPrimary
            full
            :disabled="!manualValid"
            @click="submitManual"
          >
            <svg
              width="11"
              height="11"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="2.5"
              stroke-linecap="round"
              stroke-linejoin="round"
            >
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle
                cx="9"
                cy="7"
                r="4"
              />
              <line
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
            {{ t('onboarding.crew.create') }}
          </BtnPrimary>
          <BtnSecondary @click="emit('close')">
            {{ t('common.cancel') }}
          </BtnSecondary>
        </div>
      </div>
    </template>

    <!-- ── Hoja o foto (importador F1) ──────────────────────────────────────── -->
    <template v-else>
      <div
        v-if="authStore.isDemoMode"
        class="bg-glass border border-line rounded-lg px-3.5 py-4 text-center mb-4"
        data-test="import-tab-demo"
      >
        <p class="text-[14px] font-semibold text-ink-2 mb-0.5">
          {{ t('onboarding.calendar.demoTitle') }}
        </p>
        <p class="text-[13px] text-ink-2">
          {{ t('onboarding.crew.importDemo') }}
        </p>
      </div>
      <p
        v-else-if="!importTourUuid"
        class="text-[14px] text-ink-2 rounded-sm bg-bg-2 border border-line px-3.5 py-3 mb-4"
        data-test="import-tab-no-tour"
      >
        {{ t('importer.contactsTab.noTour') }}
      </p>
      <p
        v-else-if="!importIsAdmin"
        class="text-[14px] text-ink-2 rounded-sm bg-bg-2 border border-line px-3.5 py-3 mb-4"
        data-test="import-tab-not-admin"
      >
        {{ t('importer.contactsTab.notAdmin') }}
      </p>
      <template v-else>
        <ImportDropZone
          v-if="!importJobUuid"
          :tour-uuid="importTourUuid"
          entry-point="contacts"
          expected="team"
          compact
          @created="importJobUuid = $event.uuid"
        />
        <div
          v-else-if="importFailed"
          class="flex flex-col items-start gap-3 mb-4"
        >
          <p
            class="text-[14px] text-failed-fg rounded-sm bg-failed-bg px-3 py-2 w-full"
            role="alert"
          >
            {{ importFailed }}
          </p>
          <BtnSecondary
            type="button"
            @click="resetImport"
          >
            {{ t('importer.retry') }}
          </BtnSecondary>
        </div>
        <div
          v-else
          class="flex flex-col gap-3 mb-4"
        >
          <ImportProgress
            :job-uuid="importJobUuid"
            @ready="onImportReady"
            @failed="onImportFailed"
          />
          <p class="text-[13px] text-ink-2">
            {{ t('importer.progress.background') }}
          </p>
        </div>
      </template>
      <div
        v-if="authStore.isDemoMode || !importTourUuid || !importIsAdmin"
        class="flex gap-2"
      >
        <BtnSecondary
          full
          @click="emit('close')"
        >
          {{ t('common.cancel') }}
        </BtnSecondary>
      </div>
    </template>
  </AppModal>
</template>
