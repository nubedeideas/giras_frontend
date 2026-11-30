<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Pill from '@/components/ui/Pill.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import DaySheetRecipientsEstimate from '@/components/tour/DaySheetRecipientsEstimate.vue'
import {
  recipientsErrorCode,
  useDaySheetRecipients,
  type DaySheetRecipientRow,
  type DaySheetRecipients,
  type DaySheetRecipientsErrorCode,
} from '@/composables/useDaySheetRecipients'
import { canReceive, estimateDaySheet } from '@/utils/daySheetEstimate'

// Mi Gira › Crew: quién recibe el day sheet cada noche (spec 2026-11-30-day-sheet-destinatarios
// §4.2). Solo para quien gestiona el portal; el backend da 403 al resto. Estado local: sin store.
const props = withDefaults(
  defineProps<{
    tourUuid: string
    /** `enabled` local del panel: el estado de cada enlace depende de él. */
    portalEnabled: boolean
    /** Admin fuera de la demo: puede importar el equipo desde el estado vacío. */
    canImport?: boolean
  }>(),
  { canImport: false }
)
const emit = defineEmits<{ importTeam: [] }>()
const { t } = useI18n()
const api = useDaySheetRecipients()

const K = 'tourHub.crew.daySheetRecipients'

const data = ref<DaySheetRecipients | null>(null)
const selected = ref<Set<string>>(new Set())
const whatsappEnabled = ref(true)
/** Lo que hay guardado: Guardar solo se activa si la selección o el canal difieren. */
const saved = ref<{ uuids: Set<string>; whatsapp: boolean }>({ uuids: new Set(), whatsapp: true })

const loading = ref(false)
const loadError = ref(false)
const saving = ref(false)
const saveError = ref<DaySheetRecipientsErrorCode | null>(null)
const justSaved = ref(false)

// Guard de respuesta vieja: al cambiar de gira (o de portal) se descartan las anteriores.
let request = 0

/** Un payload sin la forma esperada se trata como error de carga, no rompe la sección. */
function isPayload(p: unknown): p is DaySheetRecipients {
  if (!p || typeof p !== 'object') return false
  const d = p as Partial<DaySheetRecipients>
  return (
    Array.isArray(d.results) && !!d.admins && !!d.channels && !!d.portal && !!d.schedule
  )
}

function apply(payload: DaySheetRecipients) {
  const rows = payload.results
  data.value = payload
  const uuids = new Set(rows.filter((r) => r.selected).map((r) => r.contact.uuid))
  const whatsapp = payload.channels.whatsapp_enabled ?? true
  saved.value = { uuids, whatsapp }
  selected.value = new Set(uuids)
  whatsappEnabled.value = whatsapp
}

async function load() {
  const req = ++request
  loading.value = true
  loadError.value = false
  saveError.value = null
  justSaved.value = false
  data.value = null
  try {
    const payload = await api.get(props.tourUuid)
    if (req !== request) return
    if (!isPayload(payload)) throw new Error('unexpected payload')
    apply(payload)
  } catch {
    if (req !== request) return
    loadError.value = true
  } finally {
    if (req === request) loading.value = false
  }
}

onMounted(load)
watch(() => [props.tourUuid, props.portalEnabled], load)

// ─── Derivados ───────────────────────────────────────────────────────────────

const rows = computed<DaySheetRecipientRow[]>(() => data.value?.results ?? [])

function hasContactData(row: DaySheetRecipientRow): boolean {
  return row.contact.has_phone || row.contact.has_email
}

function isSelected(row: DaySheetRecipientRow): boolean {
  return selected.value.has(row.contact.uuid)
}

/** Solo se puede desmarcar: sin teléfono ni email, o ya fuera de la gira (D2). */
function locked(row: DaySheetRecipientRow): boolean {
  return !isSelected(row) && (!row.in_tour || !hasContactData(row))
}

/** Un elegido que no lo recibirá: aviso en la fila (D4/D8). */
function blockedText(row: DaySheetRecipientRow): string | null {
  if (!isSelected(row) || canReceive(row) || !hasContactData(row)) return null
  return t(`${K}.blocked.${row.blocked_reason ?? 'portal_unavailable'}`)
}

function contactNote(row: DaySheetRecipientRow): string | null {
  const { has_phone: phone, has_email: email } = row.contact
  if (!phone && !email) return t(`${K}.noContact`)
  if (!phone) return t(`${K}.noPhone`)
  if (!email) return t(`${K}.noEmail`)
  return null
}

const teamRows = computed(() => rows.value.filter((r) => r.in_team && r.in_tour))

const dirty = computed(() => {
  if (whatsappEnabled.value !== saved.value.whatsapp) return true
  if (selected.value.size !== saved.value.uuids.size) return true
  for (const uuid of selected.value) if (!saved.value.uuids.has(uuid)) return true
  return false
})

const adminsNote = computed(() => {
  const d = data.value
  const whatsapp =
    !!d && d.admins.with_phone > 0 && whatsappEnabled.value && d.channels.whatsapp_ready
  return t(whatsapp ? `${K}.adminsNoteWhatsapp` : `${K}.adminsNote`)
})

const portalBlockText = computed(() => {
  const code = data.value?.portal.block_code
  if (!code) return null
  return t(code === 'disabled' ? `${K}.blocked.portal_disabled` : `${K}.blocked.portal_unavailable`)
})

const estimate = computed(() => {
  const d = data.value
  if (!d) return null
  const people = rows.value
    .filter((r) => isSelected(r) && canReceive(r))
    .map((r) => ({ uuid: r.contact.uuid, has_phone: r.contact.has_phone, has_email: r.contact.has_email }))
  return estimateDaySheet({
    people,
    admins: d.admins,
    whatsappEnabled: whatsappEnabled.value,
    whatsappReady: d.channels.whatsapp_ready,
    schedule: d.schedule,
    costPerWhatsappUsd: d.cost_per_whatsapp_usd,
    plan: d.plan,
  })
})

// ─── Acciones ────────────────────────────────────────────────────────────────

function touched() {
  saveError.value = null
  justSaved.value = false
}

function toggle(row: DaySheetRecipientRow) {
  if (locked(row) || saving.value) return
  const next = new Set(selected.value)
  if (next.has(row.contact.uuid)) next.delete(row.contact.uuid)
  else next.add(row.contact.uuid)
  selected.value = next
  touched()
}

/** Marca a todo el Equipo con teléfono o email, sin desmarcar a nadie. */
function selectTeam() {
  const next = new Set(selected.value)
  for (const r of teamRows.value) if (hasContactData(r)) next.add(r.contact.uuid)
  selected.value = next
  touched()
}

function clearAll() {
  selected.value = new Set()
  touched()
}

function toggleWhatsapp() {
  whatsappEnabled.value = !whatsappEnabled.value
  touched()
}

async function save() {
  if (!dirty.value || saving.value) return
  const tourUuid = props.tourUuid
  const req = request
  saving.value = true
  saveError.value = null
  justSaved.value = false
  try {
    // En el orden de la lista: el PUT sustituye el conjunto entero.
    const contact_uuids = rows.value
      .map((r) => r.contact.uuid)
      .filter((uuid) => selected.value.has(uuid))
    const payload = await api.save(tourUuid, {
      contact_uuids,
      whatsapp_enabled: whatsappEnabled.value,
    })
    if (req !== request || tourUuid !== props.tourUuid) return
    if (isPayload(payload)) apply(payload)
    else await load()
    justSaved.value = true
  } catch (e) {
    if (req !== request || tourUuid !== props.tourUuid) return
    // La selección local se conserva para reintentar.
    saveError.value = recipientsErrorCode(e)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <section
    data-testid="dsr"
    class="bg-bg-3 border border-line rounded-lg shadow-[0_1px_3px_var(--shadow-sm)] p-5 mt-4"
  >
    <h3 class="text-[11px] font-bold text-ink-2 tracking-[1px] uppercase mb-2">
      {{ t(`${K}.title`) }}
    </h3>
    <p class="text-[13px] text-ink-2 leading-relaxed">
      {{ t(`${K}.help`) }}
    </p>

    <div
      v-if="loading && !data"
      data-testid="dsr-loading"
      class="space-y-2 mt-3"
      aria-busy="true"
    >
      <div class="h-12 rounded bg-bg-4 animate-pulse motion-reduce:animate-none" />
      <div class="h-12 rounded bg-bg-4 animate-pulse motion-reduce:animate-none" />
      <div class="h-12 rounded bg-bg-4 animate-pulse motion-reduce:animate-none" />
    </div>

    <div
      v-else-if="loadError"
      data-testid="dsr-error"
      class="py-4 text-center"
    >
      <p class="text-[14px] text-failed-fg mb-2">
        {{ t(`${K}.loadError`) }}
      </p>
      <button
        type="button"
        data-testid="dsr-retry"
        class="min-h-[44px] lg:min-h-0 text-[13px] text-ink-2 hover:text-ink cursor-pointer border-none bg-transparent underline"
        @click="load"
      >
        {{ t(`${K}.retry`) }}
      </button>
    </div>

    <template v-else-if="data">
      <p
        data-testid="dsr-admins-note"
        class="text-[13px] text-ink-2 leading-relaxed mt-1"
      >
        {{ adminsNote }}
      </p>

      <!-- Avisos de gira -->
      <div
        v-if="portalBlockText"
        data-testid="dsr-portal-blocked"
        class="bg-bg-3 border border-line rounded px-3 py-2.5 mt-3 flex flex-col items-start gap-1.5"
      >
        <StatusBadge
          status="pending"
          size="sm"
          :label="t(`${K}.portalBadge`)"
        />
        <p class="text-[13px] text-ink-2 leading-relaxed">
          {{ portalBlockText }}
        </p>
      </div>
      <p
        v-if="!data.schedule.runs"
        data-testid="dsr-not-running"
        class="text-[13px] text-pending-fg bg-pending-bg rounded px-3 py-2 mt-3"
      >
        {{ t(`${K}.notRunning`) }}
      </p>
      <p
        v-else-if="data.schedule.nights === 0"
        data-testid="dsr-no-nights"
        class="text-[13px] text-pending-fg bg-pending-bg rounded px-3 py-2 mt-3"
      >
        {{ t(`${K}.noNights`) }}
      </p>

      <!-- Vacío -->
      <div
        v-if="!rows.length"
        data-testid="dsr-empty"
        class="py-4 text-center"
      >
        <p class="text-[14px] text-ink-2 max-w-md mx-auto leading-relaxed">
          {{ t(`${K}.empty`) }}
        </p>
        <BtnSecondary
          v-if="canImport"
          type="button"
          class="mt-3"
          data-testid="dsr-empty-import"
          @click="emit('importTeam')"
        >
          {{ t('importer.cta.importTeam') }}
        </BtnSecondary>
      </div>

      <template v-else>
        <!-- Acciones de selección -->
        <div class="flex flex-wrap items-center gap-2 mt-4 mb-2">
          <BtnSecondary
            small
            type="button"
            data-testid="dsr-select-team"
            :disabled="!teamRows.length || saving"
            class="disabled:opacity-50 disabled:cursor-not-allowed"
            @click="selectTeam"
          >
            {{ t(`${K}.selectTeam`) }}
          </BtnSecondary>
          <BtnSecondary
            small
            type="button"
            data-testid="dsr-clear"
            :disabled="!selected.size || saving"
            class="disabled:opacity-50 disabled:cursor-not-allowed"
            @click="clearAll"
          >
            {{ t(`${K}.clear`) }}
          </BtnSecondary>
          <span
            data-testid="dsr-count"
            class="text-[13px] text-ink-2 ml-auto"
          >{{ t(`${K}.count`, { n: selected.size }, selected.size) }}</span>
        </div>

        <!-- Lista -->
        <ul class="list-none m-0 p-0 divide-y divide-line border-y border-line">
          <li
            v-for="row in rows"
            :key="row.contact.uuid"
            data-testid="dsr-row"
          >
            <label
              class="min-h-[44px] py-2 flex items-start gap-3"
              :class="locked(row) ? 'cursor-not-allowed' : 'cursor-pointer'"
            >
              <span class="flex-shrink-0 w-6 h-6 mt-px flex items-center justify-center">
                <input
                  type="checkbox"
                  data-testid="dsr-check"
                  class="w-[18px] h-[18px] accent-olive cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
                  :checked="isSelected(row)"
                  :disabled="locked(row) || saving"
                  :aria-label="t(`${K}.selectAria`, { name: row.contact.display_name })"
                  @change="toggle(row)"
                >
              </span>
              <span class="flex-1 min-w-0">
                <span class="flex flex-wrap items-center gap-1.5">
                  <span class="text-[14px] font-semibold text-ink break-words">
                    {{ row.contact.display_name }}
                  </span>
                  <Pill
                    v-if="row.in_team"
                    data-testid="dsr-team"
                    variant="n"
                  >
                    {{ t(`${K}.team`) }}
                  </Pill>
                </span>
                <span
                  v-if="row.contact.role_label"
                  class="block text-[13px] text-ink-2"
                >
                  {{ row.contact.role_label }}
                </span>
                <span
                  v-if="contactNote(row)"
                  data-testid="dsr-contact-note"
                  class="block text-[12px] text-ink-2"
                >
                  {{ contactNote(row) }}
                </span>
                <span
                  v-if="!row.in_tour"
                  data-testid="dsr-not-in-tour"
                  class="block text-[12px] text-pending-fg"
                >
                  {{ t(`${K}.notInTour`) }}
                </span>
                <span
                  v-if="blockedText(row)"
                  data-testid="dsr-blocked"
                  class="mt-1 flex flex-col items-start gap-1"
                >
                  <StatusBadge
                    status="failed"
                    size="sm"
                    :label="t(`${K}.wontReceive`)"
                  />
                  <span class="text-[12px] text-ink-2 leading-relaxed">{{ blockedText(row) }}</span>
                </span>
              </span>
            </label>
          </li>
        </ul>
      </template>

      <!-- Canal -->
      <div class="mt-4">
        <button
          type="button"
          role="switch"
          data-testid="dsr-whatsapp"
          :aria-checked="whatsappEnabled ? 'true' : 'false'"
          :disabled="saving"
          class="min-h-[44px] flex items-center gap-2.5 bg-transparent border-none p-0 cursor-pointer text-left disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive rounded-sm"
          @click="toggleWhatsapp"
        >
          <span
            class="relative w-9 h-5 rounded-full flex-shrink-0 border transition-colors"
            :class="whatsappEnabled ? 'bg-acid border-line-acid' : 'bg-glass-2 border-line-2'"
          >
            <span
              class="absolute top-[2px] w-[14px] h-[14px] rounded-full transition-all"
              :class="whatsappEnabled ? 'left-[18px] bg-night' : 'left-[2px] bg-ink-3'"
            />
          </span>
          <span class="text-[14px] text-ink">{{ t(`${K}.whatsappToggle`) }}</span>
        </button>
        <p
          v-if="!data.channels.whatsapp_ready"
          data-testid="dsr-whatsapp-pending"
          class="text-[13px] text-ink-2 leading-relaxed"
        >
          {{ t(`${K}.whatsappPending`) }}
        </p>
      </div>

      <!-- Estimación -->
      <DaySheetRecipientsEstimate
        v-if="estimate"
        class="mt-4"
        :estimate="estimate"
        :plan="data.plan"
        :to="data.schedule.nights > 0 ? data.schedule.to : null"
      />

      <!-- Guardar -->
      <div class="flex flex-wrap items-center gap-3 mt-4">
        <BtnPrimary
          type="button"
          data-testid="dsr-save"
          :disabled="!dirty || saving"
          class="disabled:opacity-50 disabled:cursor-not-allowed"
          @click="save"
        >
          {{ t(`${K}.save`) }}
        </BtnPrimary>
        <span
          v-if="justSaved"
          data-testid="dsr-saved"
          class="text-[13px] text-olive"
        >{{ t(`${K}.saved`) }}</span>
        <span
          v-if="saveError"
          data-testid="dsr-save-error"
          role="alert"
          class="text-[13px] text-failed-fg"
        >{{ t(`${K}.errors.${saveError}`) }}</span>
      </div>
    </template>
  </section>
</template>
