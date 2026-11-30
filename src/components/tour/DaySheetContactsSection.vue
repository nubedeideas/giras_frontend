<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import {
  useDaySheetContacts,
  type DaySheetContactRow,
} from '@/composables/useDaySheetContacts'

// Mi Gira › Crew: qué contactos (participantes de alguna actividad) ve el crew en el day sheet.
// Solo se monta para quien gestiona el portal (`can_manage_crew`); el backend da 403 al resto.
const props = defineProps<{ tourUuid: string }>()
const { t } = useI18n()
const api = useDaySheetContacts()

const rows = ref<DaySheetContactRow[]>([])
const loading = ref(false)
const loadError = ref(false)
const busy = ref<Set<string>>(new Set())
const rowErrors = ref<Record<string, boolean>>({})

// Guard de respuesta vieja: al cambiar de gira se descartan las respuestas de la anterior.
let request = 0

async function load() {
  const req = ++request
  loading.value = true
  loadError.value = false
  rows.value = []
  rowErrors.value = {}
  try {
    const data = await api.list(props.tourUuid)
    if (req !== request) return
    // Siempre un array, aunque el payload no sea el esperado.
    rows.value = Array.isArray(data?.results) ? data.results : []
  } catch {
    if (req !== request) return
    loadError.value = true
  } finally {
    if (req === request) loading.value = false
  }
}

onMounted(load)
watch(() => props.tourUuid, load)

/** Sin teléfono o fuera de la gira no se puede encender (sí apagar, si estaba encendido). */
function locked(row: DaySheetContactRow): boolean {
  return !row.show_in_day_sheet && (!row.in_tour || !row.contact.has_phone)
}

function setBusy(uuid: string, on: boolean) {
  const next = new Set(busy.value)
  if (on) next.add(uuid)
  else next.delete(uuid)
  busy.value = next
}

async function toggle(row: DaySheetContactRow) {
  const uuid = row.contact.uuid
  if (busy.value.has(uuid) || locked(row)) return
  const tourUuid = props.tourUuid
  const req = request
  const prev = row.show_in_day_sheet
  row.show_in_day_sheet = !prev
  rowErrors.value = { ...rowErrors.value, [uuid]: false }
  setBusy(uuid, true)
  try {
    const updated = await api.setFlag(tourUuid, uuid, !prev)
    if (req !== request) return
    const idx = rows.value.findIndex((r) => r.contact.uuid === uuid)
    if (idx >= 0) rows.value[idx] = updated
  } catch {
    if (req !== request) return
    row.show_in_day_sheet = prev
    rowErrors.value = { ...rowErrors.value, [uuid]: true }
  } finally {
    setBusy(uuid, false)
  }
}
</script>

<template>
  <section
    data-testid="ds-contacts"
    class="bg-bg-3 border border-line rounded-lg shadow-[0_1px_3px_var(--shadow-sm)] p-5 mt-4"
  >
    <h3 class="text-[11px] font-bold text-ink-2 tracking-[1px] uppercase mb-2">
      {{ t('tourHub.crew.daySheetContacts.title') }}
    </h3>
    <p class="text-[13px] text-ink-2 leading-relaxed mb-3">
      {{ t('tourHub.crew.daySheetContacts.help') }}
    </p>

    <div
      v-if="loading && !rows.length"
      data-testid="ds-contacts-loading"
      class="space-y-2"
      aria-busy="true"
    >
      <div class="h-14 rounded bg-bg-4 animate-pulse motion-reduce:animate-none" />
      <div class="h-14 rounded bg-bg-4 animate-pulse motion-reduce:animate-none" />
    </div>

    <div
      v-else-if="loadError"
      data-testid="ds-contacts-error"
      class="py-4 text-center"
    >
      <p class="text-[14px] text-failed-fg mb-2">
        {{ t('tourHub.crew.daySheetContacts.loadError') }}
      </p>
      <button
        type="button"
        data-testid="ds-contacts-retry"
        class="min-h-[44px] lg:min-h-0 text-[13px] text-ink-2 hover:text-ink cursor-pointer border-none bg-transparent underline"
        @click="load"
      >
        {{ t('tourHub.crew.daySheetContacts.retry') }}
      </button>
    </div>

    <p
      v-else-if="!rows.length"
      data-testid="ds-contacts-empty"
      class="text-[14px] text-ink-2 py-2"
    >
      {{ t('tourHub.crew.daySheetContacts.empty') }}
    </p>

    <ul
      v-else
      class="list-none m-0 p-0 divide-y divide-line"
    >
      <li
        v-for="row in rows"
        :key="row.contact.uuid"
        data-testid="ds-contact-row"
        class="py-2 flex items-center gap-3"
      >
        <div class="flex-1 min-w-0">
          <p class="text-[14px] font-semibold text-ink truncate">
            {{ row.contact.display_name }}
          </p>
          <p class="text-[13px] text-ink-2">
            <span v-if="row.contact.role_label">{{ row.contact.role_label }} · </span>
            <span data-testid="ds-contact-count">{{
              t('tourHub.crew.daySheetContacts.activities', { n: row.activity_count }, row.activity_count)
            }}</span>
          </p>
          <p
            v-if="!row.in_tour"
            data-testid="ds-contact-note"
            class="text-[13px] text-pending-fg"
          >
            {{ t('tourHub.crew.daySheetContacts.notInTour') }}
          </p>
          <p
            v-else-if="!row.contact.has_phone"
            data-testid="ds-contact-note"
            class="text-[13px] text-pending-fg"
          >
            {{ t('tourHub.crew.daySheetContacts.noPhone') }}
          </p>
          <p
            v-if="rowErrors[row.contact.uuid]"
            data-testid="ds-contact-error"
            class="text-[13px] text-failed-fg"
          >
            {{ t('tourHub.crew.daySheetContacts.saveError') }}
          </p>
        </div>
        <button
          type="button"
          role="switch"
          data-testid="ds-contact-toggle"
          :aria-checked="row.show_in_day_sheet ? 'true' : 'false'"
          :aria-label="t('tourHub.crew.daySheetContacts.toggleAria', { name: row.contact.display_name })"
          :disabled="locked(row) || busy.has(row.contact.uuid)"
          class="flex-shrink-0 min-w-[44px] min-h-[44px] flex items-center justify-center bg-transparent border-none p-0 cursor-pointer disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive rounded-sm"
          @click="toggle(row)"
        >
          <span
            class="relative w-9 h-5 rounded-full border transition-colors"
            :class="row.show_in_day_sheet ? 'bg-acid border-line-acid' : 'bg-glass-2 border-line-2'"
          >
            <span
              class="absolute top-[2px] w-[14px] h-[14px] rounded-full transition-all"
              :class="row.show_in_day_sheet ? 'left-[18px] bg-night' : 'left-[2px] bg-ink-3'"
            />
          </span>
        </button>
      </li>
    </ul>
  </section>
</template>
