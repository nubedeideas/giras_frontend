<script setup lang="ts">
import { ref, computed, watch } from 'vue'
import AppModal from '@/components/ui/AppModal.vue'
import {
  useActivities,
  type Activity,
  type ActivityTypeListItem,
  type ActivityStatus,
  type ActivityPriority,
  type ActivityListItem,
  type UpdateActivityPayload,
  STATUS_LABELS,
  PRIORITY_LABELS,
} from '@/composables/useActivities'
import { useActivitiesStore } from '@/stores/activities'
import { useToursStore } from '@/stores/tours'
import { useI18n } from 'vue-i18n'
import { activitySaveErrorMessage } from '@/utils/aiReview'
import { inputValueToIso, isoToInputValue } from '@/utils/datetime'
import { isValidZone } from '@/utils/timezones'
import { useAuthStore } from '@/stores/auth'
import ActivityParticipantsField from '@/components/activities/ActivityParticipantsField.vue'
import {
  attendeesSaveErrorMessage,
  type ActivityAttendee,
} from '@/composables/useActivityAttendees'

const props = defineProps<{ show: boolean; activity: Activity | null }>()
const emit = defineEmits<{
  close: []
  saved: [activity: Activity]
  attendeesSaved: [attendees: ActivityAttendee[]]
}>()

const api = useActivities()
const store = useActivitiesStore()
const toursStore = useToursStore()
const auth = useAuthStore()
// `t` ya se usa como variable de `v-for` en la plantilla.
const { t: tr } = useI18n()

// ─── Form state ──────────────────────────────────────────────────────────────

const title = ref('')
const activityTypeUuid = ref('')
const originalActivityTypeUuid = ref('')
const status = ref<ActivityStatus>('scheduled')
const priority = ref<ActivityPriority>('normal')
const scheduledAt = ref('')   // "YYYY-MM-DDTHH:MM" local input value
const endAt = ref('')
const allDay = ref(false)
const locationName = ref('')
const destinationName = ref('')
const notes = ref('')
const description = ref('')

/**
 * Detalle recién pedido al abrir: el backend ajusta solo la hora de algunas actividades (traslados
 * propuestos) y la del store puede estar vieja. `null` hasta que llega o si falla.
 */
const fresh = ref<Activity | null>(null)

/** Valores del formulario tal y como se abrió (o se refrescó): el PATCH solo manda lo que difiere. */
interface FormSnapshot {
  title: string
  status: ActivityStatus
  priority: ActivityPriority
  scheduledAt: string
  endAt: string
  allDay: boolean
  locationName: string
  destinationName: string
  notes: string
  description: string
}
let baseline: FormSnapshot | null = null

const activityTypes = ref<ActivityTypeListItem[]>([])
const loadingTypes = ref(false)
const saving = ref(false)
const saveError = ref('')

// ─── Participantes (day sheet) ───────────────────────────────────────────────

/**
 * Participantes y marca del day sheet: solo admin de la gira o staff (el PUT da 403 al resto),
 * con el criterio de `IsTourAdminOrStaff`: `current_user_is_admin` de la gira o `is_staff`.
 */
const canManageCrew = computed(() => {
  const tourUuid = props.activity?.tour
  if (!tourUuid) return false
  // Mismo criterio que `IsTourAdminOrStaff`: solo `is_staff`, no `is_superuser`.
  if (auth.user?.is_staff) return true
  const tour =
    toursStore.tours.find((x) => x.uuid === tourUuid) ??
    (toursStore.activeTour?.uuid === tourUuid ? toursStore.activeTour : null)
  return !!tour?.current_user_is_admin
})

const participantsRef = ref<InstanceType<typeof ActivityParticipantsField> | null>(null)

/** Última respuesta del PATCH: si el PUT falla y se reintenta, `saved` lleva esta. */
let lastUpdated: Activity | null = null

/**
 * Última actividad emitida en `saved` (`uuid` + `updated_at`). El padre la devuelve como
 * `activity` (ActivityDetail → `store.applyDetail`), sea el mismo objeto o una copia; si el modal
 * sigue abierto (falló el PUT), el formulario ya está alineado con ella: ni se repuebla (borraría
 * el error) ni se pide otra vez el detalle.
 */
let echoed: { uuid: string; updatedAt: string | undefined } | null = null

function emitSaved(act: Activity) {
  echoed = { uuid: act.uuid, updatedAt: act.updated_at }
  emit('saved', act)
}

function isEcho(act: Activity): boolean {
  return !!echoed && act.uuid === echoed.uuid && act.updated_at === echoed.updatedAt
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/**
 * Zona en la que se muestran y se guardan las horas: la de la actividad; si no vale, la de la gira
 * activa; si tampoco, UTC. Sin selector de zona en edición (spec F0 §4.3).
 */
const zone = computed(() => {
  const own = (fresh.value ?? props.activity)?.timezone
  if (isValidZone(own)) return own
  const tourZone = toursStore.activeTour?.timezone
  return isValidZone(tourZone) ? tourZone : 'UTC'
})

/** ISO del backend → "YYYY-MM-DDTHH:MM" en la zona de la actividad. */
function toInputValue(iso: string | null | undefined): string {
  return isoToInputValue(iso, zone.value)
}

/** "YYYY-MM-DDTHH:MM" en la zona de la actividad → ISO UTC. */
function fromInputValue(val: string): string | null {
  return inputValueToIso(val, zone.value)
}

const STATUSES: ActivityStatus[] = ['draft', 'scheduled', 'confirmed', 'in_progress', 'completed', 'cancelled', 'delayed']
const PRIORITIES: ActivityPriority[] = ['low', 'normal', 'high', 'urgent']

const CATEGORY_LABELS: Record<string, string> = {
  logistics: 'Logística', production: 'Producción', media: 'Medios',
  meetings: 'Reuniones', fan: 'Fan', personal: 'Personal', other: 'Otro',
}

const typesByCategory = computed(() => {
  const map = new Map<string, ActivityTypeListItem[]>()
  for (const t of activityTypes.value) {
    if (!map.has(t.category)) map.set(t.category, [])
    map.get(t.category)!.push(t)
  }
  return map
})

// ─── Init / sync ──────────────────────────────────────────────────────────────

/** Gira de la que son los tipos cargados: cada gira ofrece los de su owner (`?tour=`). */
let typesTour: string | null = null

async function loadTypes() {
  const tour = props.activity?.tour ?? ''
  if (activityTypes.value.length > 0 && typesTour === tour) return
  loadingTypes.value = true
  try {
    activityTypes.value = await api.listActivityTypes(tour || undefined)
    typesTour = tour
  } catch {
    // ignore, types will be empty
  } finally {
    loadingTypes.value = false
  }
}

function snapshotOf(act: Activity): FormSnapshot {
  return {
    title: act.title,
    status: act.status,
    priority: act.priority,
    scheduledAt: toInputValue(act.scheduled_at),
    endAt: toInputValue(act.end_at),
    allDay: act.all_day,
    locationName: act.location_name,
    destinationName: act.destination_name,
    notes: act.notes,
    description: act.description,
  }
}

function currentForm(): FormSnapshot {
  return {
    title: title.value,
    status: status.value,
    priority: priority.value,
    scheduledAt: scheduledAt.value,
    endAt: endAt.value,
    allDay: allDay.value,
    locationName: locationName.value,
    destinationName: destinationName.value,
    notes: notes.value,
    description: description.value,
  }
}

function applyForm(snap: FormSnapshot, only?: (keyof FormSnapshot)[]) {
  const keys = only ?? (Object.keys(snap) as (keyof FormSnapshot)[])
  for (const key of keys) {
    switch (key) {
      case 'title': title.value = snap.title; break
      case 'status': status.value = snap.status; break
      case 'priority': priority.value = snap.priority; break
      case 'scheduledAt': scheduledAt.value = snap.scheduledAt; break
      case 'endAt': endAt.value = snap.endAt; break
      case 'allDay': allDay.value = snap.allDay; break
      case 'locationName': locationName.value = snap.locationName; break
      case 'destinationName': destinationName.value = snap.destinationName; break
      case 'notes': notes.value = snap.notes; break
      case 'description': description.value = snap.description; break
    }
  }
}

function populateForm(act: Activity) {
  fresh.value = null
  activityTypeUuid.value = act.activity_type?.uuid ?? ''
  originalActivityTypeUuid.value = activityTypeUuid.value
  baseline = snapshotOf(act)
  applyForm(baseline)
  saveError.value = ''
  lastUpdated = null
  echoed = null
}

function toListItem(act: Activity): ActivityListItem {
  return {
    uuid: act.uuid,
    title: act.title,
    scheduled_at: act.scheduled_at,
    end_at: act.end_at,
    timezone: act.timezone,
    local_start_time: null,
    status: act.status,
    priority: act.priority,
    all_day: act.all_day,
    location_name: act.location_name,
    destination_name: act.destination_name,
    activity_type_name: act.activity_type?.name ?? '',
    activity_type_code: act.activity_type?.code ?? '',
    activity_type_icon: act.activity_type?.icon ?? '',
    activity_type_color: act.activity_type?.color ?? '#64748b',
    category: act.activity_type?.category ?? 'other',
    ai_review: act.ai_review ?? null,
  }
}

/** Guard de respuesta obsoleta: cerrar o cambiar de actividad invalida el GET en vuelo. */
let freshRequest = 0

/**
 * Pide el detalle actual y refresca los campos que el usuario aún no ha tocado. Si falla, el
 * formulario se queda con los datos del store (el PATCH parcial ya evita pisar horas).
 */
async function refreshActivity(uuid: string) {
  const request = ++freshRequest
  let act: Activity
  try {
    act = await api.getActivity(uuid)
  } catch {
    return
  }
  if (request !== freshRequest || !props.show || props.activity?.uuid !== uuid || !baseline) return
  const old = baseline
  const now = currentForm()
  const untouched = (Object.keys(old) as (keyof FormSnapshot)[]).filter((k) => now[k] === old[k])
  fresh.value = act
  baseline = snapshotOf(act)
  applyForm(baseline, untouched)
  if (activityTypeUuid.value === originalActivityTypeUuid.value) {
    activityTypeUuid.value = act.activity_type?.uuid ?? ''
  }
  originalActivityTypeUuid.value = act.activity_type?.uuid ?? ''
  // Solo lectura: sincroniza la fila sin recargar las propuestas (eso es para los guardados).
  store.syncActivity(toListItem(act))
}

watch(() => props.show, async (v) => {
  if (v && props.activity) {
    populateForm(props.activity)
    void refreshActivity(props.activity.uuid)
    await loadTypes()
  } else {
    freshRequest++
  }
})

watch(() => props.activity, (act) => {
  if (act && isEcho(act)) return
  if (act && props.show) {
    populateForm(act)
    void refreshActivity(act.uuid)
  }
})

/**
 * Solo lo que el usuario ha cambiado respecto a cómo se abrió el formulario. Las horas y los
 * lugares nunca se reenvían sin tocarlos: el backend puede haberlos ajustado después (traslados
 * propuestos) y un PATCH con los valores viejos los devolvería atrás y avisaría al equipo de un
 * cambio que nadie ha hecho.
 */
function buildPayload(): UpdateActivityPayload {
  const base = baseline ?? currentForm()
  const payload: UpdateActivityPayload = {}
  const trimmed = title.value.trim()
  if (trimmed !== base.title) payload.title = trimmed
  // `activity_type` es de solo lectura en ActivitySerializer: el tipo se escribe con
  // `activity_type_id`, y solo si cambió (un cambio confirma la revisión de la IA).
  if (activityTypeUuid.value && activityTypeUuid.value !== originalActivityTypeUuid.value) {
    payload.activity_type_id = activityTypeUuid.value
  }
  if (status.value !== base.status) payload.status = status.value
  if (priority.value !== base.priority) payload.priority = priority.value
  if (locationName.value !== base.locationName) payload.location_name = locationName.value
  if (destinationName.value !== base.destinationName) {
    payload.destination_name = destinationName.value
  }
  if (notes.value !== base.notes) payload.notes = notes.value
  if (description.value !== base.description) payload.description = description.value

  const allDayChanged = allDay.value !== base.allDay
  const startChanged = scheduledAt.value !== base.scheduledAt
  const endChanged = endAt.value !== base.endAt
  if (allDayChanged || startChanged || (endChanged && !allDay.value)) {
    // `all_day` y `timezone` acompañan siempre a las horas: sin ellos el PATCH no normaliza
    // "todo el día" (`_normalize_all_day_dates` lee ambos de lo que llega).
    payload.all_day = allDay.value
    payload.timezone = zone.value
    if (allDay.value) {
      // Todo el día: mediodía de esa fecha en la zona (no medianoche UTC, que al oeste de UTC el
      // backend normalizaría al día anterior). El backend fija 00:00-23:59:59 locales.
      if (scheduledAt.value) {
        const noon = fromInputValue(`${scheduledAt.value.slice(0, 10)}T12:00`)
        if (noon) payload.scheduled_at = noon
      }
      payload.end_at = null
    } else {
      if (startChanged || allDayChanged) {
        const start = fromInputValue(scheduledAt.value)
        if (start) payload.scheduled_at = start
      }
      if (endChanged || allDayChanged) payload.end_at = fromInputValue(endAt.value)
    }
  }
  return payload
}

// ─── Save ─────────────────────────────────────────────────────────────────────

async function save() {
  if (!props.activity || !title.value.trim()) return
  saving.value = true
  saveError.value = ''
  try {
    const payload = buildPayload()
    const participants = canManageCrew.value ? participantsRef.value : null
    const participantsChanged = participants?.hasChanges() ?? false
    if (Object.keys(payload).length === 0 && !participantsChanged) {
      // Nada que guardar: ni PATCH vacío ni PUT de participantes.
      emit('close')
      return
    }
    let patched = false
    if (Object.keys(payload).length > 0) {
      const updated = await api.updateActivity(props.activity.uuid, payload)
      store.replaceActivity(toListItem(updated))
      lastUpdated = updated
      patched = true
      // Lo guardado pasa a ser la base y el formulario se alinea con la respuesta (textos
      // recortados, formato de «todo el día»): si el PUT falla, reintentar no repite el PATCH.
      baseline = snapshotOf(updated)
      applyForm(baseline)
      // El backend puede traducir el tipo al del owner de la gira: manda el de la respuesta.
      activityTypeUuid.value = updated.activity_type?.uuid ?? ''
      originalActivityTypeUuid.value = activityTypeUuid.value
    }
    // `saved` se emite después del PUT: el padre sustituye `activity` y, con el modal abierto,
    // eso repoblaría el formulario y pediría otra vez el detalle a mitad del guardado.
    if (participants && participantsChanged) {
      try {
        await participants.save()
      } catch (e) {
        // El PATCH ya aplicado se queda (el detalle se actualiza igual); el modal sigue abierto
        // para reintentar.
        if (patched && lastUpdated) emitSaved(lastUpdated)
        saveError.value = attendeesSaveErrorMessage(e, tr, patched || !!lastUpdated)
        return
      }
    }
    emitSaved(lastUpdated ?? fresh.value ?? props.activity)
    emit('close')
  } catch (e) {
    saveError.value = activitySaveErrorMessage(e, tr, tr('activityForm.errors.saveGeneric'))
  } finally {
    saving.value = false
  }
}

// input style class
const inputClass = 'w-full bg-glass border border-line rounded-lg px-3 py-2 text-[14px] text-ink placeholder:text-ink-4 outline-none focus:border-line-2 transition-colors'
const labelClass = 'block text-[12px] font-semibold text-ink-2 tracking-[0.5px] uppercase mb-1'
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
          Editar Actividad
        </p>
        <p
          v-if="activity?.status === 'draft'"
          class="text-[12px] text-pending-fg mt-0.5"
        >
          ⚠ Borrador — importada sin tipo asignado por IA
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

    <div class="space-y-3 max-h-[70vh] overflow-y-auto pr-1">
      <!-- Title -->
      <div>
        <label :class="labelClass">Título *</label>
        <input
          v-model="title"
          :class="inputClass"
          placeholder="Título de la actividad"
        >
      </div>

      <!-- Activity Type -->
      <div>
        <label :class="labelClass">Tipo de Actividad</label>
        <div
          v-if="loadingTypes"
          class="text-[13px] text-ink-4 py-2"
        >
          Cargando tipos…
        </div>
        <select
          v-else
          v-model="activityTypeUuid"
          class="w-full bg-bg-3 border border-line rounded-lg px-3 py-2 text-[14px] text-ink outline-none focus:border-line-2 transition-colors cursor-pointer"
        >
          <option value="">
            — Sin asignar —
          </option>
          <template
            v-for="[cat, types] in typesByCategory"
            :key="cat"
          >
            <optgroup :label="CATEGORY_LABELS[cat] ?? cat">
              <option
                v-for="t in types"
                :key="t.uuid"
                :value="t.uuid"
              >
                {{ t.name }}
              </option>
            </optgroup>
          </template>
        </select>
      </div>

      <!-- Status + Priority row -->
      <div class="grid grid-cols-2 gap-3">
        <div>
          <label :class="labelClass">Estado</label>
          <select
            v-model="status"
            class="w-full bg-bg-3 border border-line rounded-lg px-3 py-2 text-[14px] text-ink outline-none focus:border-line-2 transition-colors cursor-pointer"
          >
            <option
              v-for="s in STATUSES"
              :key="s"
              :value="s"
            >
              {{ STATUS_LABELS[s] }}
            </option>
          </select>
        </div>
        <div>
          <label :class="labelClass">Prioridad</label>
          <select
            v-model="priority"
            class="w-full bg-bg-3 border border-line rounded-lg px-3 py-2 text-[14px] text-ink outline-none focus:border-line-2 transition-colors cursor-pointer"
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
      </div>

      <!-- All day toggle -->
      <div class="flex items-center gap-2">
        <button
          class="w-8 h-4 rounded-full transition-colors relative flex-shrink-0 border-none cursor-pointer"
          :class="allDay ? 'bg-acid' : 'bg-glass-2'"
          @click="allDay = !allDay"
        >
          <span
            class="absolute top-0.5 w-3 h-3 rounded-full bg-white transition-all"
            :class="allDay ? 'left-4' : 'left-0.5'"
          />
        </button>
        <span class="text-[13px] text-ink-2">Todo el día</span>
      </div>

      <!-- Dates -->
      <div class="grid grid-cols-2 gap-3">
        <div>
          <label :class="labelClass">{{ allDay ? 'Fecha inicio' : 'Inicio' }}</label>
          <input
            v-model="scheduledAt"
            :type="allDay ? 'date' : 'datetime-local'"
            :class="inputClass"
          >
        </div>
        <div v-if="!allDay">
          <label :class="labelClass">Fin</label>
          <input
            v-model="endAt"
            type="datetime-local"
            :class="inputClass"
          >
        </div>
        <p
          v-if="!allDay"
          class="col-span-2 -mt-1 text-[12px] text-ink-2"
          data-testid="edit-activity-zone"
        >
          {{ tr('activityForm.timeInZone', { zone }) }}
        </p>
      </div>

      <!-- Location + Destination -->
      <div class="grid grid-cols-2 gap-3">
        <div>
          <label :class="labelClass">Ubicación</label>
          <input
            v-model="locationName"
            :class="inputClass"
            placeholder="Nombre del lugar"
          >
        </div>
        <div>
          <label :class="labelClass">Destino</label>
          <input
            v-model="destinationName"
            :class="inputClass"
            placeholder="Destino (vuelos…)"
          >
        </div>
      </div>

      <!-- Notes -->
      <div>
        <label :class="labelClass">Notas</label>
        <textarea
          v-model="notes"
          :class="inputClass"
          rows="3"
          placeholder="Notas adicionales…"
          style="resize: vertical;"
        />
      </div>

      <!-- Participantes (day sheet) -->
      <div
        v-if="canManageCrew && activity && activity.tour"
        data-testid="edit-activity-participants"
      >
        <label :class="labelClass">{{ tr('activityForm.participants.title') }}</label>
        <ActivityParticipantsField
          ref="participantsRef"
          :activity-uuid="activity.uuid"
          :tour-uuid="activity.tour"
          @attendees-saved="(list) => emit('attendeesSaved', list)"
        />
      </div>

      <!-- Description -->
      <div>
        <label :class="labelClass">Descripción</label>
        <textarea
          v-model="description"
          :class="inputClass"
          rows="2"
          placeholder="Descripción…"
          style="resize: vertical;"
        />
      </div>
    </div>

    <!-- Error -->
    <p
      v-if="saveError"
      class="text-[13px] text-failed-fg mt-2"
    >
      {{ saveError }}
    </p>

    <!-- Actions -->
    <div class="flex gap-2 mt-4">
      <button
        class="flex-1 py-2.5 rounded-lg font-semibold text-[14px] border-none cursor-pointer transition-all"
        :class="saving || !title.trim() ? 'bg-glass text-ink-4 cursor-not-allowed' : 'bg-acid text-ink'"
        :disabled="saving || !title.trim()"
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
  </AppModal>
</template>
