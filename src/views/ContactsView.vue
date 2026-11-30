<script setup lang="ts">
import { ref, computed, watch, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import { useContactsStore } from '@/stores/contacts'
import { useToursStore } from '@/stores/tours'
import { useAuthStore } from '@/stores/auth'
import { useIsMobile } from '@/composables/useIsMobile'
import ContactCard from '@/components/contacts/ContactCard.vue'
import ContactDetail from '@/components/contacts/ContactDetail.vue'
import ContactForm from '@/components/contacts/ContactForm.vue'
import MobileDetailOverlay from '@/components/ui/MobileDetailOverlay.vue'
import DetailPane from '@/components/ui/DetailPane.vue'
import ImportContactsModal from '@/components/modals/ImportContactsModal.vue'
import TourSelectPrompt from '@/components/tour/TourSelectPrompt.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import ImportDropModal from '@/components/import/ImportDropModal.vue'
import UnlinkedContactsPanel from '@/components/contacts/UnlinkedContactsPanel.vue'
import { useImportReturn } from '@/composables/useImportReturn'

const { t } = useI18n()
const store = useContactsStore()
const toursStore = useToursStore()
const auth = useAuthStore()
const { isMobile } = useIsMobile()
const showImport = ref(false)
const autoSyncImport = ref(false)
const route = useRoute()
const router = useRouter()
const editMode = ref(false)
const showRoleFilter = ref(false)

onMounted(() => {
  store.fetchContacts()
  // Vuelta de "Conectar Google Contactos": `?import=google` reabre el modal en la pestaña Google
  // y, si la conexión fue bien, sincroniza sola. Los parámetros google_connect/purpose/reason se
  // quedan para el aviso del modal, que los limpia.
  if (route.query.import === 'google') {
    autoSyncImport.value =
      route.query.google_connect === 'ok' && route.query.purpose === 'contacts'
    showImport.value = true
    const query = { ...route.query }
    delete query.import
    router.replace({ query })
  }
})

function closeImport() {
  showImport.value = false
  autoSyncImport.value = false
}

// ─── Estado vacío de la gira (F1, lote 3) ─────────────────────────────────────
// Gira sin contactos (sin búsqueda ni filtro de rol): invita a importar el equipo. Importar exige
// admin de la gira y fuera de la demo; el resto solo ve el texto.
const showTeamImport = ref(false)
const canImport = computed(
  () => toursStore.activeTour?.current_user_is_admin === true && !auth.isDemoMode
)
// F4: vuelta de "Conectar Google Sheets" desde el importador de equipo (`?import=sheets`).
const importSheets = ref(false)
useImportReturn({
  ready: () => canImport.value && !!toursStore.activeTour?.uuid,
  onSheets: () => {
    importSheets.value = true
    showTeamImport.value = true
  },
})

function closeTeamImport() {
  showTeamImport.value = false
  importSheets.value = false
}

// ─── Pestaña «Sin gira» ──────────────────────────────────────────────────────
// Contactos propios que no están en ninguna gira, para añadirlos a la activa. Solo admins de la
// gira y fuera de la demo (como importar).
const TABS = ['tour', 'unlinked'] as const
const mode = ref<(typeof TABS)[number]>('tour')
const showTabs = computed(() => canImport.value && !!toursStore.activeTour?.uuid)
watch(showTabs, (visible) => {
  if (!visible) mode.value = 'tour'
})
const unlinkedMode = computed(() => showTabs.value && mode.value === 'unlinked')

function setMode(next: (typeof TABS)[number]) {
  mode.value = next
  if (next === 'unlinked') store.clearSelection()
}

// Flechas izquierda/derecha entre pestañas (tabindex itinerante: solo la activa es tabulable).
const tabRefs: Partial<Record<(typeof TABS)[number], HTMLElement>> = {}
function setTabRef(tab: (typeof TABS)[number], el: unknown) {
  if (el instanceof HTMLElement) tabRefs[tab] = el
  else delete tabRefs[tab]
}
function moveTab(step: 1 | -1) {
  const i = TABS.indexOf(mode.value)
  const next = TABS[(i + step + TABS.length) % TABS.length]
  setMode(next)
  tabRefs[next]?.focus()
}

function onUnlinkedLinked() {
  // Los recién añadidos ya salen en «En esta gira» sin recargar.
  store.fetchContacts()
}

const tourEmpty = computed(
  () =>
    !!toursStore.activeTour?.uuid &&
    store.loaded &&
    !store.loading &&
    !store.error &&
    store.contacts.length === 0 &&
    !store.searchQuery.trim() &&
    store.selectedRoles.length === 0
)

// Unique roles present in the contacts list
const availableRoles = computed(() => {
  const seen = new Map<string, { uuid: string; name: string; color: string }>()
  for (const c of store.contacts) {
    if (c.role && !seen.has(c.role.uuid)) {
      seen.set(c.role.uuid, { uuid: c.role.uuid, name: c.role.name, color: c.role.color })
    }
  }
  return [...seen.values()]
})

// Exit edit mode when selection changes
watch(() => store.selectedId, () => { editMode.value = false })

// Alphabetical grouping (by first letter of full_name), same shape as
// activities/notifications' groupedActivities/groupedEvents.
const groupedContacts = computed(() => {
  const map = new Map<string, typeof store.filtered>()
  for (const c of store.filtered) {
    const letter = (c.full_name || c.company_name || '#').trim().charAt(0).toUpperCase() || '#'
    if (!map.has(letter)) map.set(letter, [])
    map.get(letter)!.push(c)
  }
  return Array.from(map.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([label, items]) => ({ label, items }))
})
</script>

<template>
  <div class="flex h-full overflow-hidden">
    <!-- List panel -->
    <div
      class="w-full m-3 lg:w-80 lg:flex-shrink-0 lg:my-3 lg:ml-3 lg:mr-1.5 bg-bg-3 rounded-2xl border border-line shadow-[0_4px_20px_var(--shadow-sm)] flex flex-col overflow-hidden"
    >
      <div class="px-3.5 pt-[18px] pb-2.5 border-b border-line flex-shrink-0">
        <div class="flex items-center justify-between mb-3">
          <p class="text-base font-bold tracking-[-0.2px] text-ink">
            {{ t('contacts.title') }}
          </p>
          <BtnPrimary
            small
            @click="showImport = true"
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
              <line
                x1="12"
                y1="5"
                x2="12"
                y2="19"
              />
              <line
                x1="5"
                y1="12"
                x2="19"
                y2="12"
              />
            </svg>
            {{ t('contacts.addContact') }}
          </BtnPrimary>
        </div>

        <!-- Pestañas «En esta gira» / «Sin gira» -->
        <div
          v-if="showTabs"
          role="tablist"
          :aria-label="t('contacts.tabs.label')"
          class="flex gap-1.5 mb-2.5"
          data-testid="contacts-tabs"
          @keydown.left.prevent="moveTab(-1)"
          @keydown.right.prevent="moveTab(1)"
        >
          <button
            v-for="tab in TABS"
            :id="`contacts-tab-${tab}`"
            :key="tab"
            :ref="(el) => setTabRef(tab, el)"
            type="button"
            role="tab"
            :aria-selected="mode === tab"
            aria-controls="contacts-tabpanel"
            :tabindex="mode === tab ? 0 : -1"
            class="flex-1 min-h-[44px] lg:min-h-0 px-2.5 py-1.5 rounded-sm border text-[13px] font-semibold cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
            :class="
              mode === tab
                ? 'bg-glass-active border-line-acid text-ink'
                : 'bg-glass border-line text-ink-2 hover:border-line-2'
            "
            :data-testid="`contacts-tab-${tab}`"
            @click="setMode(tab)"
          >
            {{ t(`contacts.tabs.${tab}`) }}
          </button>
        </div>

        <!-- Search -->
        <div
          v-if="!unlinkedMode"
          class="flex items-center gap-[7px] bg-glass border border-line rounded-sm px-[11px] py-[7px]"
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
            v-model="store.searchQuery"
            :placeholder="t('contacts.search')"
            class="flex-1 bg-transparent border-none outline-none text-ink text-[14px] placeholder:text-ink-4"
          >
        </div>

        <!-- Role filter (compact dropdown) -->
        <div
          v-if="!unlinkedMode && availableRoles.length > 0"
          class="relative mt-2"
          data-testid="contacts-role-filter"
        >
          <!-- Trigger -->
          <button
            class="w-full flex items-center gap-2 bg-glass border rounded-sm px-[11px] py-[7px] cursor-pointer transition-all duration-150 text-left"
            :class="store.selectedRoles.length > 0 ? 'border-line-acid' : 'border-line hover:border-line-2'"
            @click="showRoleFilter = !showRoleFilter"
          >
            <!-- Selected role dots + label -->
            <div class="flex items-center gap-1.5 flex-1 min-w-0">
              <template v-if="store.selectedRoles.length > 0">
                <span
                  v-for="uuid in store.selectedRoles"
                  :key="uuid"
                  class="w-2 h-2 rounded-full flex-shrink-0"
                  :style="{ background: availableRoles.find((r) => r.uuid === uuid)?.color }"
                />
                <span class="text-[13px] text-ink truncate">
                  {{
                    store.selectedRoles.length === 1
                      ? availableRoles.find((r) => r.uuid === store.selectedRoles[0])?.name
                      : t('contacts.rolesCount', { n: store.selectedRoles.length }, store.selectedRoles.length)
                  }}
                </span>
              </template>
              <span
                v-else
                class="text-[13px] text-ink-4"
              >{{ t('contacts.filterByRole') }}</span>
            </div>
            <!-- Clear + chevron -->
            <div class="flex items-center gap-1.5 flex-shrink-0">
              <span
                v-if="store.selectedRoles.length > 0"
                class="text-[12px] text-ink-4 hover:text-ink leading-none"
                @click.stop="store.selectedRoles.splice(0)"
              >✕</span>
              <svg
                width="9"
                height="9"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2.5"
                stroke-linecap="round"
                stroke-linejoin="round"
                class="text-ink-4 transition-transform duration-150"
                :class="showRoleFilter ? 'rotate-180' : ''"
              >
                <polyline points="6 9 12 15 18 9" />
              </svg>
            </div>
          </button>

          <!-- Dropdown list -->
          <div
            v-if="showRoleFilter"
            class="absolute top-full left-0 right-0 mt-1 bg-bg-4 border border-line rounded-sm z-50 py-1 shadow-lg"
          >
            <button
              v-for="role in availableRoles"
              :key="role.uuid"
              class="w-full flex items-center gap-2.5 px-3 py-[7px] hover:bg-glass cursor-pointer transition-colors border-none bg-transparent text-left"
              @click="store.toggleRole(role.uuid)"
            >
              <!-- Checkbox -->
              <div
                class="w-[13px] h-[13px] rounded-[3px] border flex items-center justify-center flex-shrink-0 transition-all duration-150"
                :class="store.selectedRoles.includes(role.uuid) ? 'border-transparent' : 'border-line-2'"
                :style="store.selectedRoles.includes(role.uuid) ? { background: role.color } : {}"
              >
                <svg
                  v-if="store.selectedRoles.includes(role.uuid)"
                  width="8"
                  height="8"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="#000"
                  stroke-width="3.5"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </div>
              <!-- Color dot -->
              <span
                class="w-2 h-2 rounded-full flex-shrink-0"
                :style="{ background: role.color }"
              />
              <span class="text-[14px] text-ink">{{ role.name }}</span>
            </button>
          </div>

          <!-- Backdrop to close dropdown -->
          <div
            v-if="showRoleFilter"
            class="fixed inset-0 z-40"
            @click="showRoleFilter = false"
          />
        </div>
      </div>

      <!-- No tour selected — mobile shows the compact select right here (this
      panel is the only one visible on mobile); desktop shows the full picker
      in the central column instead (below), so this stays minimal. -->
      <div
        v-if="!toursStore.activeTourId"
        class="flex-1 overflow-hidden"
      >
        <TourSelectPrompt
          v-if="isMobile"
          compact
        />
        <div
          v-else
          class="h-full flex items-center justify-center px-4 text-center"
        >
          <p class="text-[13px] text-ink-4">
            {{ t('contacts.pickTour') }}
          </p>
        </div>
      </div>

      <!-- Contactos sin gira (la gira activa existe: showTabs lo exige) -->
      <UnlinkedContactsPanel
        v-else-if="unlinkedMode && toursStore.activeTour"
        id="contacts-tabpanel"
        :key="toursStore.activeTour.uuid"
        :tour-uuid="toursStore.activeTour.uuid"
        :tour-name="toursStore.activeTour.name"
        role="tabpanel"
        aria-labelledby="contacts-tab-unlinked"
        @linked="onUnlinkedLinked"
      />

      <!-- Contact list -->
      <div
        v-else
        :id="showTabs ? 'contacts-tabpanel' : undefined"
        :role="showTabs ? 'tabpanel' : undefined"
        :aria-labelledby="showTabs ? 'contacts-tab-tour' : undefined"
        class="flex-1 overflow-y-auto px-2 py-2"
        data-testid="contacts-list"
      >
        <div
          v-if="store.loading"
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
        <template v-else>
          <template
            v-for="group in groupedContacts"
            :key="group.label"
          >
            <p class="text-[11px] font-bold text-ink-2 tracking-[1.2px] uppercase px-1 pt-2.5 pb-1.5">
              {{ group.label }}
            </p>
            <div
              v-for="c in group.items"
              :key="c.uuid"
              class="relative"
            >
              <ContactCard
                :contact="c"
                :selected="store.selectedId === c.uuid"
                @select="store.selectContact"
              />
            </div>
          </template>
          <div
            v-if="store.error && store.contacts.length === 0"
            class="text-center py-8 px-3"
            data-testid="contacts-error"
          >
            <p class="text-[14px] text-failed-fg">
              {{ t('contacts.loadError') }}
            </p>
            <button
              type="button"
              class="mt-2 inline-flex items-center min-h-[44px] lg:min-h-0 text-[14px] font-semibold text-olive hover:text-olive-strong cursor-pointer border-none bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive rounded-sm"
              @click="store.fetchContacts()"
            >
              {{ t('contacts.retry') }}
            </button>
          </div>
          <div
            v-else-if="tourEmpty"
            class="text-center py-8 px-3"
            data-testid="contacts-empty-tour"
          >
            <p class="text-[15px] font-semibold text-ink">
              {{ t('contacts.emptyTour.title') }}
            </p>
            <p class="mt-1.5 text-[14px] text-ink-2 leading-relaxed">
              {{ canImport ? t('contacts.emptyTour.body') : t('contacts.emptyTour.bodyMember') }}
            </p>
            <div
              v-if="canImport"
              class="mt-4 flex flex-col items-center gap-2"
            >
              <BtnPrimary
                type="button"
                data-testid="contacts-empty-import"
                @click="showTeamImport = true"
              >
                {{ t('importer.cta.importTeam') }}
              </BtnPrimary>
              <BtnSecondary
                type="button"
                data-testid="contacts-empty-manual"
                @click="showImport = true"
              >
                {{ t('contacts.emptyTour.manual') }}
              </BtnSecondary>
            </div>
          </div>
          <div
            v-else-if="store.filtered.length === 0"
            class="text-center py-8 text-ink-4 text-[14px]"
            data-testid="contacts-no-results"
          >
            {{ t('contacts.noContacts') }}
          </div>
        </template>
      </div>
    </div>

    <!-- Detail / Edit panel (desktop only — mobile uses the full-screen overlay below) -->
    <DetailPane
      v-if="!isMobile"
      class="flex-1"
    >
      <Transition
        name="fade"
        mode="out-in"
      >
        <!-- No tour selected — the full picker lives here on desktop (the
        lateral list panel stays minimal, see above) -->
        <TourSelectPrompt
          v-if="!toursStore.activeTourId"
          key="picker"
        />
        <div
          v-else-if="unlinkedMode"
          key="unlinked"
          class="flex-1 bg-bg-3 flex flex-col items-center justify-center gap-2.5 text-ink-3 px-6 text-center"
          data-testid="contacts-unlinked-hint"
        >
          <p class="text-[14px]">
            {{ t('contacts.unlinked.selectHint') }}
          </p>
        </div>
        <ContactForm
          v-else-if="store.selectedContact && editMode"
          :key="store.selectedContact.uuid + '-form'"
          :contact="store.selectedContact"
          @cancel="editMode = false"
          @saved="editMode = false"
        />
        <ContactDetail
          v-else-if="store.selectedContact"
          :key="store.selectedContact.uuid + '-detail'"
          :contact="store.selectedContact"
          @edit="editMode = true"
        />
        <div
          v-else
          key="empty"
          class="flex-1 bg-bg-3 flex flex-col items-center justify-center gap-2.5 text-ink-3"
        >
          <div
            class="w-12 h-12 rounded-[15px] bg-glass border border-line flex items-center justify-center"
          >
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              stroke-width="1.5"
              stroke-linecap="round"
              stroke-linejoin="round"
              class="text-ink-4"
            >
              <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
              <circle
                cx="9"
                cy="7"
                r="4"
              />
            </svg>
          </div>
          <p class="text-[14px]">
            {{ t('contacts.selectContact') }}
          </p>
        </div>
      </Transition>
    </DetailPane>

    <!-- Detail / Edit panel (mobile only — full-screen overlay) -->
    <MobileDetailOverlay
      v-if="isMobile"
      :show="!unlinkedMode && !!store.selectedContact"
      @close="store.clearSelection()"
    >
      <ContactForm
        v-if="store.selectedContact && editMode"
        :key="store.selectedContact.uuid + '-form'"
        :contact="store.selectedContact"
        @cancel="editMode = false"
        @saved="editMode = false"
      />
      <ContactDetail
        v-else-if="store.selectedContact"
        :contact="store.selectedContact"
        @edit="editMode = true"
      />
    </MobileDetailOverlay>

    <ImportContactsModal
      :show="showImport"
      :auto-sync="autoSyncImport"
      @close="closeImport"
    />

    <ImportDropModal
      v-if="canImport && toursStore.activeTour?.uuid"
      :show="showTeamImport"
      :tour-uuid="toursStore.activeTour.uuid"
      entry-point="contacts"
      expected="team"
      :start-with-sheets="importSheets"
      @close="closeTeamImport"
    />
  </div>
</template>
