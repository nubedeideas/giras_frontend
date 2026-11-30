<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  useActivityAttendees,
  type ActivityAttendee,
  type AttendeeEntry,
} from '@/composables/useActivityAttendees'
import { useContacts } from '@/composables/useContacts'
import type { Contact } from '@/types'

/**
 * Participantes (`attendees`) de una actividad, con la marca «Mostrar en el day sheet» de cada
 * uno. No guarda solo: el modal llama a `save()` tras su PATCH si `hasChanges()` (spec §4.7).
 * Solo se monta para quien gestiona el crew (el PUT exige admin o staff).
 */
const props = defineProps<{ activityUuid: string; tourUuid: string }>()
const emit = defineEmits<{ attendeesSaved: [attendees: ActivityAttendee[]] }>()
const { t } = useI18n()
const attendeesApi = useActivityAttendees()
const contactsApi = useContacts()

interface Row {
  uuid: string
  name: string
  role: string
  hasPhone: boolean
  inTour: boolean
  show: boolean
  /**
   * Añadida en este modal y no estaba al abrirlo: su marca real y su teléfono normalizado solo
   * los conoce el backend. Sin casilla hasta guardar; el PUT no manda su marca (la conserva).
   */
  pending: boolean
}

const rows = ref<Row[]>([])
const tourContacts = ref<Contact[]>([])
const loading = ref(false)
const loadError = ref(false)
const query = ref('')

/** Filas al abrir (o tras guardar), por uuid. Las añadidas después no están. */
let initial = new Map<string, Row>()

function rowFrom(a: ActivityAttendee): Row {
  return {
    uuid: a.contact.uuid,
    name: a.contact.display_name,
    role: a.contact.role_label,
    hasPhone: a.contact.has_phone,
    inTour: a.in_tour,
    show: a.show_in_day_sheet,
    pending: false,
  }
}

function applyAttendees(list: ActivityAttendee[]) {
  rows.value = list.map(rowFrom)
  initial = new Map(list.map((a) => [a.contact.uuid, rowFrom(a)]))
}

let request = 0

async function load() {
  const req = ++request
  loading.value = true
  loadError.value = false
  rows.value = []
  initial = new Map()
  query.value = ''
  try {
    const [attendees, contacts] = await Promise.all([
      attendeesApi.get(props.activityUuid),
      contactsApi.listContacts({ tour: props.tourUuid }),
    ])
    if (req !== request) return
    applyAttendees(attendees)
    tourContacts.value = contacts
  } catch {
    if (req !== request) return
    loadError.value = true
  } finally {
    if (req === request) loading.value = false
  }
}

onMounted(load)
watch(() => [props.activityUuid, props.tourUuid], load)

// ─── Buscador ────────────────────────────────────────────────────────────────

function contactName(c: Contact): string {
  return c.display_name || c.full_name || [c.first_name, c.last_name].filter(Boolean).join(' ')
}

function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
}

const results = computed(() => {
  const q = normalize(query.value)
  if (!q) return []
  const taken = new Set(rows.value.map((r) => r.uuid))
  return tourContacts.value
    .filter((c) => !taken.has(c.uuid) && normalize(contactName(c)).includes(q))
    .slice(0, 8)
})

function add(c: Contact) {
  if (rows.value.some((r) => r.uuid === c.uuid)) return
  // Quitar y volver a añadir recupera la fila tal y como estaba (con su marca real).
  const before = initial.get(c.uuid)
  rows.value.push(
    before
      ? { ...before }
      : {
          uuid: c.uuid,
          name: contactName(c),
          role: c.role?.name || c.job_title || '',
          hasPhone: false,
          inTour: true,
          show: false,
          pending: true,
        }
  )
  query.value = ''
}

function remove(uuid: string) {
  rows.value = rows.value.filter((r) => r.uuid !== uuid)
}

/** Encender la marca exige teléfono y estar en la gira; apagarla, nunca se bloquea. */
function flagLocked(r: Row): boolean {
  return !r.show && (!r.hasPhone || !r.inTour)
}

// ─── API para el modal ───────────────────────────────────────────────────────

/** Solo cuenta lo que el usuario ha tocado de verdad: las filas pendientes nunca. */
function flagChanged(r: Row): boolean {
  const before = initial.get(r.uuid)
  return !r.pending && !!before && r.show !== before.show
}

function hasChanges(): boolean {
  if (loading.value || loadError.value) return false
  if (rows.value.length !== initial.size) return true
  return rows.value.some((r) => !initial.has(r.uuid) || flagChanged(r))
}

/** Conjunto completo; `show_in_day_sheet` solo en las filas cuya marca cambió. */
function entries(): AttendeeEntry[] {
  return rows.value.map((r) =>
    flagChanged(r) ? { contact_uuid: r.uuid, show_in_day_sheet: r.show } : { contact_uuid: r.uuid }
  )
}

/** PUT del conjunto. Lanza si falla (el modal muestra el error y no se cierra). */
async function save(): Promise<void> {
  const saved = await attendeesApi.replace(props.activityUuid, entries())
  applyAttendees(saved)
  emit('attendeesSaved', saved)
}

defineExpose({ hasChanges, entries, save })

const inputClass =
  'w-full bg-glass border border-line rounded-lg px-3 py-2 min-h-[44px] lg:min-h-0 text-[14px] text-ink placeholder:text-ink-4 outline-none focus:border-line-2 transition-colors'
</script>

<template>
  <div data-testid="participants">
    <p
      v-if="loading"
      data-testid="participants-loading"
      class="text-[13px] text-ink-2 py-2"
    >
      {{ t('activityForm.participants.loading') }}
    </p>

    <div
      v-else-if="loadError"
      data-testid="participants-error"
      class="py-2"
    >
      <p class="text-[13px] text-failed-fg">
        {{ t('activityForm.participants.loadError') }}
      </p>
      <button
        type="button"
        class="min-h-[44px] lg:min-h-0 text-[13px] text-ink-2 hover:text-ink cursor-pointer border-none bg-transparent underline p-0"
        @click="load"
      >
        {{ t('daySheet.retry') }}
      </button>
    </div>

    <template v-else>
      <p
        v-if="!rows.length"
        data-testid="participants-none"
        class="text-[13px] text-ink-2 mb-2"
      >
        {{ t('activityForm.participants.none') }}
      </p>
      <ul
        v-else
        class="list-none m-0 p-0 mb-2 space-y-1.5"
      >
        <li
          v-for="r in rows"
          :key="r.uuid"
          data-testid="participant-row"
          :data-uuid="r.uuid"
          class="bg-bg-3 border border-line rounded-lg px-3 py-2"
        >
          <div class="flex items-center gap-2">
            <div class="flex-1 min-w-0">
              <p class="text-[14px] font-semibold text-ink truncate">
                {{ r.name }}
              </p>
              <p
                v-if="r.role"
                class="text-[12px] text-ink-2 truncate"
              >
                {{ r.role }}
              </p>
            </div>
            <button
              type="button"
              data-testid="participant-remove"
              :aria-label="t('activityForm.participants.removeAria', { name: r.name })"
              class="flex-shrink-0 min-h-[44px] lg:min-h-0 px-2 py-1 text-[13px] text-ink-2 hover:text-ink bg-transparent border-none cursor-pointer underline"
              @click="remove(r.uuid)"
            >
              {{ t('activityForm.participants.remove') }}
            </button>
          </div>
          <p
            v-if="r.pending"
            data-testid="participant-pending"
            class="mt-1 text-[13px] text-ink-2"
          >
            {{ t('activityForm.participants.flagAfterSave') }}
          </p>
          <label
            v-else
            class="flex items-center gap-2 min-h-[44px] lg:min-h-0 mt-1 text-[13px] text-ink-2"
            :class="flagLocked(r) ? 'cursor-not-allowed' : 'cursor-pointer'"
          >
            <input
              v-model="r.show"
              type="checkbox"
              data-testid="participant-flag"
              :disabled="flagLocked(r)"
              class="w-4 h-4 accent-[var(--olive)] disabled:opacity-50"
            >
            <span>{{ t('activityForm.participants.showInDaySheet') }}</span>
            <span
              v-if="!r.inTour"
              class="text-pending-fg"
            >· {{ t('activityForm.participants.notInTourBadge') }}</span>
            <span
              v-else-if="!r.hasPhone"
              data-testid="participant-no-phone"
              class="text-pending-fg"
            >· {{ t('activityForm.participants.noPhone') }}</span>
          </label>
        </li>
      </ul>

      <input
        v-model="query"
        data-testid="participants-search"
        type="search"
        :class="inputClass"
        :placeholder="t('activityForm.participants.search')"
        :aria-label="t('activityForm.participants.search')"
      >
      <ul
        v-if="query.trim()"
        class="list-none m-0 p-0 mt-1 bg-bg-3 border border-line rounded-lg overflow-hidden"
      >
        <li
          v-for="c in results"
          :key="c.uuid"
        >
          <button
            type="button"
            data-testid="participant-option"
            :aria-label="t('activityForm.participants.addAria', { name: contactName(c) })"
            class="w-full text-left min-h-[44px] lg:min-h-0 px-3 py-2 text-[14px] text-ink bg-transparent border-none cursor-pointer hover:bg-glass-hover flex items-center justify-between gap-2"
            @click="add(c)"
          >
            <span class="truncate">{{ contactName(c) }}</span>
            <span class="text-[13px] text-olive flex-shrink-0">{{ t('activityForm.participants.add') }}</span>
          </button>
        </li>
        <li
          v-if="!results.length"
          class="px-3 py-2 text-[13px] text-ink-2"
        >
          {{ t('activityForm.participants.noResults') }}
        </li>
      </ul>
    </template>
  </div>
</template>
