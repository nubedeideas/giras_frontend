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
  recipientsErrorUuids,
  useDaySheetRecipients,
  type DaySheetRecipientRow,
  type DaySheetRecipients,
  type DaySheetRecipientsErrorCode,
} from '@/composables/useDaySheetRecipients'
import {
  effectiveChannels,
  estimateDaySheet,
  receives,
  selectedPeople,
} from '@/utils/daySheetEstimate'

// Mi Gira › Crew: quién recibe el day sheet cada noche (spec 2026-11-30-day-sheet-destinatarios
// §4.2). Solo para quien gestiona el portal; el backend da 403 al resto. Estado local: sin store.
const props = withDefaults(
  defineProps<{
    tourUuid: string
    /**
     * El panel lo incrementa cuando cambia algo que afecta al estado de los enlaces ya guardado
     * (portal encendido o apagado, días del portal, revocar o regenerar): la sección recarga sin
     * perder los cambios sin guardar. Al montar no hace falta: ya se carga una vez.
     */
    refreshKey?: number
    /** Admin fuera de la demo: puede importar el equipo desde el estado vacío. */
    canImport?: boolean
  }>(),
  { refreshKey: 0, canImport: false }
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
/** UUID rechazados por el último PUT (`contact_not_in_tour`): se resaltan en la lista. */
const invalidUuids = ref<Set<string>>(new Set())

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

/**
 * Carga completa (montaje, cambio de gira, Reintentar) o, con `keep`, recarga sobre la que ya
 * hay: sigue a la vista mientras llega y, si había cambios sin guardar, la selección local se
 * fusiona con las filas nuevas (se quedan los elegidos que siguen en la lista) y el canal local
 * se conserva. Si la recarga falla, se queda lo que había.
 */
async function load(opts: { keep?: boolean } = {}) {
  const req = ++request
  const keep = !!opts.keep && !!data.value
  loading.value = true
  loadError.value = false
  if (!keep) {
    saveError.value = null
    justSaved.value = false
    invalidUuids.value = new Set()
    data.value = null
  }
  try {
    const payload = await api.get(props.tourUuid)
    if (req !== request) return
    if (!isPayload(payload)) throw new Error('unexpected payload')
    // Lo local se lee al llegar la respuesta: incluye lo que se marcó mientras cargaba.
    const local = keep && dirty.value
      ? { uuids: new Set(selected.value), whatsapp: whatsappEnabled.value }
      : null
    apply(payload)
    if (local) {
      const present = new Set(payload.results.map((r) => r.contact.uuid))
      selected.value = new Set([...local.uuids].filter((u) => present.has(u)))
      whatsappEnabled.value = local.whatsapp
    }
  } catch {
    if (req !== request) return
    if (!keep) loadError.value = true
  } finally {
    if (req === request) loading.value = false
  }
}

onMounted(() => load())
watch(
  () => props.tourUuid,
  () => load()
)
watch(
  () => props.refreshKey,
  () => load({ keep: true })
)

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

/** Configuración de WhatsApp local (el interruptor puede no estar guardado). */
const channelOpts = computed(() => ({
  whatsappEnabled: whatsappEnabled.value,
  whatsappReady: data.value?.channels.whatsapp_ready ?? false,
  savedWhatsappEnabled: saved.value.whatsapp,
}))

/**
 * Elegido guardado, sin bloqueo, con email, pero sin `email` en `channels`: el backend lo quita de
 * la audiencia porque esa dirección ya la recibe un admin sin ficha (normalmente el propio TM).
 * Solo en filas elegidas en el backend: en el resto `channels` refleja los datos del contacto.
 */
function emailViaAdmin(row: DaySheetRecipientRow): boolean {
  return (
    !row.as_admin &&
    row.selected &&
    isSelected(row) &&
    row.blocked_reason === null &&
    row.contact.has_email &&
    !row.channels.includes('email')
  )
}

/**
 * Un elegido que no lo recibirá: aviso en la fila (D4/D8). Con bloqueo, su motivo; sin bloqueo
 * pero sin ningún canal (sin email y sin WhatsApp disponible), que no le llegará nada. Sin
 * teléfono ni email ya lo dice la nota de contacto; si su email ya lo recibe un admin, lo dice
 * `emailViaAdmin` sin aviso.
 */
function blockedText(row: DaySheetRecipientRow): string | null {
  if (row.as_admin || !isSelected(row) || !hasContactData(row)) return null
  if (receives(row, channelOpts.value)) return null
  if (row.blocked_reason) return t(`${K}.blocked.${row.blocked_reason}`)
  if (emailViaAdmin(row)) return null
  return t(`${K}.noChannels`)
}

/** «Lo recibirá por …» de un elegido que sí lo recibirá. */
function channelsText(row: DaySheetRecipientRow): string | null {
  if (!isSelected(row) || !receives(row, channelOpts.value)) return null
  const ch = effectiveChannels(row, channelOpts.value)
  const key =
    ch.includes('email') && ch.includes('whatsapp') ? 'both' : ch.includes('email') ? 'email' : 'whatsapp'
  return t(`${K}.receivesBy.${key}`)
}

function contactNote(row: DaySheetRecipientRow): string | null {
  const { has_phone: phone, has_email: email } = row.contact
  if (!phone && !email) return t(`${K}.noContact`)
  if (!phone) return t(`${K}.noPhone`)
  if (!email) return t(`${K}.noEmail`)
  return null
}

const teamRows = computed(() => rows.value.filter((r) => r.in_team && r.in_tour))

/** Rechazado por el último PUT y aún marcado. */
function isInvalid(row: DaySheetRecipientRow): boolean {
  return invalidUuids.value.has(row.contact.uuid) && isSelected(row)
}

/**
 * Elegidos que ya no están en la gira (D2): el PUT los rechaza con `contact_not_in_tour` aunque
 * solo cambie el canal, así que hay que desmarcarlos antes de guardar.
 */
const staleSelected = computed(() => rows.value.filter((r) => !r.in_tour && isSelected(r)))

const dirty = computed(() => {
  if (whatsappEnabled.value !== saved.value.whatsapp) return true
  if (selected.value.size !== saved.value.uuids.size) return true
  for (const uuid of selected.value) if (!saved.value.uuids.has(uuid)) return true
  return false
})

/** Algún admin recibe el WhatsApp: tiene teléfono, el canal está encendido y la plantilla lista. */
const adminsGetWhatsapp = computed(() => {
  const d = data.value
  return !!d && d.admins.with_phone > 0 && whatsappEnabled.value && d.channels.whatsapp_ready
})

/** Por qué canales lo reciben el TM y los admins (D1), según sus datos; null si no hay admins. */
const adminsNote = computed(() => {
  const d = data.value
  if (!d || d.admins.count <= 0) return null
  const email = d.admins.with_email > 0
  const whatsapp = adminsGetWhatsapp.value
  const key = email && whatsapp ? 'both' : email ? 'email' : whatsapp ? 'whatsapp' : 'none'
  return t(`${K}.admins.${key}`)
})

/** Última noche para la estimación; null si ahora no se envía (no corre o no quedan noches). */
const estimateTo = computed(() => {
  const s = data.value?.schedule
  return s && s.runs && s.nights > 0 ? s.to : null
})

const portalBlockText = computed(() => {
  const code = data.value?.portal.block_code
  if (!code) return null
  return t(code === 'disabled' ? `${K}.blocked.portal_disabled` : `${K}.blocked.portal_unavailable`)
})

const estimate = computed(() => {
  const d = data.value
  if (!d) return null
  const people = selectedPeople(rows.value, isSelected, channelOpts.value)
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

const canSave = computed(() => dirty.value && !saving.value && !staleSelected.value.length)

async function save() {
  if (!canSave.value) return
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
    invalidUuids.value = new Set()
    if (isPayload(payload)) apply(payload)
    else await load()
    justSaved.value = true
  } catch (e) {
    if (req !== request || tourUuid !== props.tourUuid) return
    // La selección local se conserva para reintentar; los rechazados se resaltan.
    saveError.value = recipientsErrorCode(e)
    invalidUuids.value = new Set(recipientsErrorUuids(e))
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
        @click="load()"
      >
        {{ t(`${K}.retry`) }}
      </button>
    </div>

    <template v-else-if="data">
      <p
        v-if="adminsNote"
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
            :data-invalid="isInvalid(row) ? 'true' : undefined"
            :class="isInvalid(row) ? 'bg-failed-bg' : 'bg-transparent'"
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
                  v-if="!row.in_tour || isInvalid(row)"
                  data-testid="dsr-not-in-tour"
                  class="block text-[12px]"
                  :class="isInvalid(row) ? 'text-failed-fg' : 'text-pending-fg'"
                >
                  {{ t(`${K}.notInTour`) }}
                </span>
                <span
                  v-if="row.as_admin"
                  data-testid="dsr-as-admin"
                  class="block text-[12px] text-ink-2"
                >
                  {{ t(`${K}.asAdmin`) }}
                </span>
                <span
                  v-else-if="channelsText(row)"
                  data-testid="dsr-channels"
                  class="block text-[12px] text-olive"
                >
                  {{ channelsText(row) }}
                </span>
                <span
                  v-if="emailViaAdmin(row)"
                  data-testid="dsr-email-as-admin"
                  class="block text-[12px] text-ink-2"
                >
                  {{ t(`${K}.emailAsAdmin`) }}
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
        :to="estimateTo"
        :admins-get-whatsapp="adminsGetWhatsapp"
      />

      <!-- Guardar -->
      <div class="flex flex-wrap items-center gap-3 mt-4">
        <BtnPrimary
          type="button"
          data-testid="dsr-save"
          :disabled="!canSave"
          class="disabled:opacity-50 disabled:cursor-not-allowed"
          @click="save"
        >
          {{ t(`${K}.save`) }}
        </BtnPrimary>
        <span
          v-if="staleSelected.length && !saveError"
          data-testid="dsr-must-uncheck"
          class="text-[13px] text-pending-fg"
        >{{ t(`${K}.mustUncheck`) }}</span>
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
