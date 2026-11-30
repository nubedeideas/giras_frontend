<script setup lang="ts">
/**
 * Pestaña «Sin gira» de Contactos: contactos propios confirmados que no están en ninguna gira
 * (`GET /contacts/?no_tour=1`, paginado de 50 en 50 con «Cargar más» y búsqueda en el servidor)
 * y alta en bloque en la gira activa (`POST /contacts/bulk-add-to-tour/`, máximo 100).
 * Estado local: solo lo usa ContactsView y la lista no depende de la gira.
 *
 * Las cargas y el alta se excluyen entre sí: mientras hay un alta en vuelo no se pide ninguna
 * página (la búsqueda se aplaza hasta que termine) y mientras se carga no se puede añadir. Así
 * una página pedida antes del alta no vuelve a traer a los recién añadidos ni descuadra el
 * desplazamiento de «Cargar más».
 */
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Contact } from '@/types'
import {
  UNLINKED_PAGE_SIZE,
  useContacts,
  type BulkAddToTourResult,
} from '@/composables/useContacts'
import { ApiError } from '@/utils/apiClient'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'

const MAX_SELECTION = 100
const SEARCH_DEBOUNCE_MS = 300

const props = defineProps<{ tourUuid: string; tourName: string }>()
const emit = defineEmits<{ linked: [result: BulkAddToTourResult] }>()

const { t } = useI18n()
const { listUnlinkedContacts, bulkAddToTour } = useContacts()

const items = ref<Contact[]>([])
const count = ref(0)
const page = ref(0)
const hasNext = ref(false)
const loading = ref(false)
const loadingMore = ref(false)
const error = ref(false)
const search = ref('')
/** Búsqueda con la que se pidió la lista visible (para distinguir vacío de «sin resultados»). */
const loadedSearch = ref('')
const selected = ref(new Set<string>())
const addToTeam = ref(false)
const submitting = ref(false)
const feedback = ref<{ kind: 'ok' | 'error'; text: string } | null>(null)
const maxReached = ref(false)

// Guard de respuesta obsoleta: solo pinta la respuesta de la última petición.
let request = 0
// Contactos quitados de la lista tras un alta: desplazan las páginas del servidor hacia atrás.
let removedSinceLoad = 0
// Recarga desde la página 1 pedida mientras había un alta en vuelo.
let reloadAfterSubmit = false
let debounce: ReturnType<typeof setTimeout> | null = null

const busy = computed(() => loading.value || loadingMore.value || submitting.value)

function append(results: Contact[]) {
  const seen = new Set(items.value.map((c) => c.uuid))
  items.value = [...items.value, ...results.filter((c) => !seen.has(c.uuid))]
}

async function load(reset: boolean) {
  if (submitting.value) {
    // Se recarga al terminar el alta (una página de antes del alta los volvería a traer).
    if (reset) reloadAfterSubmit = true
    return
  }
  if (!reset && (loading.value || loadingMore.value)) return
  const id = ++request
  const removedAtStart = reset ? 0 : removedSinceLoad
  // Tras quitar filas, la primera fila no vista está en `page * 50 - quitadas`: se pide la
  // página que la contiene y se deduplica por uuid.
  const nextPage = reset
    ? 1
    : Math.floor((page.value * UNLINKED_PAGE_SIZE - removedAtStart) / UNLINKED_PAGE_SIZE) + 1
  const query = search.value.trim()
  if (reset) {
    loading.value = true
    loadingMore.value = false
    error.value = false
  } else {
    loadingMore.value = true
  }
  try {
    let pageNo = nextPage
    let data = await listUnlinkedContacts({ page: pageNo, search: query })
    if (id !== request) return
    if (reset) {
      items.value = data.results
      removedSinceLoad = 0
    } else {
      append(data.results)
      removedSinceLoad -= removedAtStart
      // Tras quitar filas, la página que contiene el desplazamiento solo trae unas pocas nuevas:
      // se pide también la siguiente para que «Cargar más» siga trayendo una tanda completa.
      if (removedAtStart > 0 && data.next) {
        page.value = pageNo
        pageNo += 1
        data = await listUnlinkedContacts({ page: pageNo, search: query })
        if (id !== request) return
        append(data.results)
      }
    }
    count.value = data.count
    page.value = pageNo
    hasNext.value = !!data.next
    loadedSearch.value = query
    error.value = false
  } catch (e) {
    if (id !== request) return
    if (reset) {
      items.value = []
      hasNext.value = false
      error.value = true
    } else if (e instanceof ApiError && e.status === 404) {
      // Página fuera de rango (se vincularon contactos desde otro sitio): se empieza de nuevo.
      loadingMore.value = false
      load(true)
      return
    } else {
      feedback.value = { kind: 'error', text: t('contacts.unlinked.loadError') }
    }
  } finally {
    if (id === request) {
      loading.value = false
      loadingMore.value = false
    }
  }
}

onMounted(() => load(true))

watch(search, () => {
  if (debounce) clearTimeout(debounce)
  debounce = setTimeout(() => {
    debounce = null
    load(true)
  }, SEARCH_DEBOUNCE_MS)
})

onBeforeUnmount(() => {
  if (debounce) clearTimeout(debounce)
  request++
})

// ─── Selección ────────────────────────────────────────────────────────────────

function toggle(uuid: string, event: Event) {
  const input = event.target as HTMLInputElement
  const next = new Set(selected.value)
  if (next.has(uuid)) {
    next.delete(uuid)
    maxReached.value = false
  } else if (next.size >= MAX_SELECTION) {
    input.checked = false
    maxReached.value = true
    return
  } else {
    next.add(uuid)
  }
  selected.value = next
}

function selectVisible() {
  const next = new Set(selected.value)
  let capped = false
  for (const c of items.value) {
    if (next.has(c.uuid)) continue
    if (next.size >= MAX_SELECTION) {
      capped = true
      break
    }
    next.add(c.uuid)
  }
  selected.value = next
  maxReached.value = capped
}

function clearSelection() {
  selected.value = new Set()
  maxReached.value = false
}

// ─── Alta en bloque ───────────────────────────────────────────────────────────

/** uuids de `details.missing` de un 400 (formato envuelto o plano). */
function missingFrom(e: unknown): string[] | null {
  if (!(e instanceof ApiError) || e.status !== 400) return null
  const missing = e.fieldErrors?.missing
  return Array.isArray(missing) ? missing.map(String) : null
}

async function submit() {
  if (busy.value || selected.value.size === 0) return
  const uuids = [...selected.value]
  const withTeam = addToTeam.value
  submitting.value = true
  reloadAfterSubmit = false
  feedback.value = null
  try {
    const result = await bulkAddToTour(props.tourUuid, uuids, { addToTeam: withTeam })
    const sent = new Set(uuids)
    const before = items.value.length
    items.value = items.value.filter((c) => !sent.has(c.uuid))
    // Solo cuentan los que estaban en la lista visible: los seleccionados en otra búsqueda no
    // forman parte de `count`.
    const removed = before - items.value.length
    removedSinceLoad += removed
    count.value = Math.max(0, count.value - removed)
    selected.value = new Set()
    maxReached.value = false
    const n = result.linked + result.already_linked
    let text = t('contacts.unlinked.added', { n }, n)
    if (withTeam && !result.team_available) {
      text += ' ' + t('contacts.unlinked.teamUnavailable')
    } else if (withTeam && result.added_to_team > 0) {
      const m = result.added_to_team
      text += ' ' + t('contacts.unlinked.addedTeam', { n: m }, m)
    }
    feedback.value = { kind: 'ok', text }
    // Se han añadido todas las filas cargadas y quedan más en el servidor: se sigue cargando.
    if (items.value.length === 0 && hasNext.value) reloadAfterSubmit = true
    emit('linked', result)
  } catch (e) {
    const missing = missingFrom(e)
    if (missing) {
      const next = new Set(selected.value)
      for (const uuid of missing) next.delete(uuid)
      selected.value = next
      feedback.value = { kind: 'error', text: t('contacts.unlinked.staleError') }
      reloadAfterSubmit = true
    } else {
      feedback.value = { kind: 'error', text: t('contacts.unlinked.addError') }
    }
  } finally {
    submitting.value = false
  }
  if (reloadAfterSubmit) {
    reloadAfterSubmit = false
    load(true)
  }
}

function displayName(c: Contact): string {
  return c.full_name?.trim() || c.company_name || '—'
}

function secondary(c: Contact): string {
  return c.primary_phone || c.primary_email || ''
}

const showFooter = computed(() => selected.value.size > 0 || !!feedback.value)
const showEmpty = computed(() => items.value.length === 0 && !hasNext.value)
</script>

<template>
  <div class="flex flex-col flex-1 min-h-0">
    <div class="px-3.5 pt-1 pb-2.5 border-b border-line flex-shrink-0">
      <p class="text-[13px] text-ink-2 leading-relaxed">
        {{ t('contacts.unlinked.hint', { tour: tourName }) }}
      </p>
      <p
        v-if="!loading && !error"
        class="mt-1 text-[12px] font-semibold text-ink"
        data-testid="unlinked-count"
      >
        {{ t('contacts.unlinked.count', { n: count }, count) }}
      </p>

      <div
        class="mt-2 flex items-center gap-[7px] bg-glass border border-line rounded-sm px-[11px] py-[7px]"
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
          class="text-ink-4 flex-shrink-0"
        >
          <circle
            cx="11"
            cy="11"
            r="8"
          />
          <line
            x1="21"
            y1="21"
            x2="16.65"
            y2="16.65"
          />
        </svg>
        <input
          v-model="search"
          type="search"
          :placeholder="t('contacts.unlinked.search')"
          :aria-label="t('contacts.unlinked.searchLabel')"
          class="flex-1 min-w-0 bg-transparent border-none outline-none text-ink text-[14px] placeholder:text-ink-4"
          data-testid="unlinked-search"
        >
      </div>

      <div
        v-if="items.length > 0"
        class="mt-1.5 flex items-center justify-between gap-2"
      >
        <button
          type="button"
          class="inline-flex items-center min-h-[44px] lg:min-h-0 py-1 text-[13px] font-semibold text-olive hover:text-olive-strong cursor-pointer border-none bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive rounded-sm"
          data-testid="unlinked-select-visible"
          @click="selectVisible"
        >
          {{ t('contacts.unlinked.selectVisible') }}
        </button>
        <button
          v-if="selected.size > 0"
          type="button"
          class="inline-flex items-center min-h-[44px] lg:min-h-0 py-1 text-[13px] font-semibold text-ink-2 hover:text-ink cursor-pointer border-none bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive rounded-sm"
          data-testid="unlinked-clear"
          @click="clearSelection"
        >
          {{ t('contacts.unlinked.clearSelection') }}
        </button>
      </div>
      <p
        v-if="maxReached"
        class="mt-1 text-[13px] text-failed-fg"
        data-testid="unlinked-max"
      >
        {{ t('contacts.unlinked.maxSelection') }}
      </p>
    </div>

    <div class="flex-1 overflow-y-auto px-2 py-2">
      <div
        v-if="loading"
        class="flex justify-center py-8"
        data-testid="unlinked-loading"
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

      <div
        v-else-if="error"
        class="text-center py-8 px-3"
        data-testid="unlinked-error"
      >
        <p class="text-[14px] text-failed-fg">
          {{ t('contacts.unlinked.loadError') }}
        </p>
        <button
          type="button"
          class="mt-2 inline-flex items-center min-h-[44px] lg:min-h-0 text-[14px] font-semibold text-olive hover:text-olive-strong cursor-pointer border-none bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive rounded-sm"
          @click="load(true)"
        >
          {{ t('contacts.retry') }}
        </button>
      </div>

      <p
        v-else-if="showEmpty"
        class="text-center py-8 px-3 text-[14px] text-ink-2"
        data-testid="unlinked-empty"
      >
        {{ loadedSearch ? t('contacts.unlinked.noResults') : t('contacts.unlinked.empty') }}
      </p>

      <template v-else>
        <label
          v-for="c in items"
          :key="c.uuid"
          class="flex items-center gap-2.5 min-h-[44px] lg:min-h-0 px-2.5 py-2 mb-1 rounded border cursor-pointer transition-colors duration-150"
          :class="
            selected.has(c.uuid)
              ? 'bg-glass-active border-line-acid'
              : 'bg-glass border-line hover:bg-glass-2 hover:border-line-2'
          "
          data-testid="unlinked-row"
        >
          <input
            type="checkbox"
            class="w-4 h-4 flex-shrink-0 rounded-[3px] border-olive accent-olive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
            :checked="selected.has(c.uuid)"
            @change="toggle(c.uuid, $event)"
          >
          <span class="flex-1 min-w-0">
            <span class="block text-[14px] font-semibold text-ink truncate">
              {{ displayName(c) }}
            </span>
            <span
              v-if="secondary(c)"
              class="block text-[12px] text-ink-2 truncate"
            >
              {{ secondary(c) }}
            </span>
          </span>
        </label>

        <div
          v-if="hasNext"
          class="flex justify-center pt-1 pb-2"
        >
          <button
            type="button"
            class="inline-flex items-center min-h-[44px] lg:min-h-0 px-3 py-1.5 text-[14px] font-semibold text-olive hover:text-olive-strong cursor-pointer border border-line rounded-sm bg-bg-3 disabled:opacity-50 disabled:cursor-default focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
            :disabled="busy"
            data-testid="unlinked-load-more"
            @click="load(false)"
          >
            {{ t('contacts.unlinked.loadMore') }}
          </button>
        </div>
      </template>
    </div>

    <div
      v-if="showFooter"
      class="flex-shrink-0 border-t border-line bg-bg-3 px-3.5 py-2.5"
    >
      <p
        v-if="feedback"
        class="text-[13px] leading-relaxed"
        :class="feedback.kind === 'ok' ? 'text-ink' : 'text-failed-fg'"
        role="status"
        data-testid="unlinked-feedback"
      >
        {{ feedback.text }}
      </p>
      <template v-if="selected.size > 0">
        <label
          class="flex items-center gap-2 min-h-[44px] lg:min-h-0 cursor-pointer"
          :class="feedback ? 'mt-2' : ''"
        >
          <input
            v-model="addToTeam"
            type="checkbox"
            class="w-4 h-4 flex-shrink-0 rounded-[3px] border-olive accent-olive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
            data-testid="unlinked-add-team"
          >
          <span class="text-[14px] text-ink">{{ t('contacts.unlinked.addToTeam') }}</span>
        </label>
        <p class="mt-0.5 text-[12px] text-ink-2 leading-relaxed">
          {{ t('contacts.unlinked.addToTeamHint') }}
        </p>
        <BtnPrimary
          type="button"
          full
          class="mt-2"
          :disabled="busy"
          data-testid="unlinked-add"
          @click="submit"
        >
          {{ t('contacts.unlinked.addSelected', { n: selected.size }, selected.size) }}
        </BtnPrimary>
      </template>
    </div>
  </div>
</template>
