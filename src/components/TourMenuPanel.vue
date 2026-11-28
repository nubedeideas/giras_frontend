<script setup lang="ts">
import { ref, computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useToursStore } from '@/stores/tours'
import { useTours as useToursApi, type TourFull } from '@/composables/useTours'
import type { Tour, TourStatus } from '@/types'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import { tourBadge } from '@/utils/statusBadge'
import TourForm from '@/components/tour/TourForm.vue'
import AssignCalendarModal from '@/components/modals/AssignCalendarModal.vue'
import IcalSubscribeModal from '@/components/ical/IcalSubscribeModal.vue'

type Anchor = { top: number; left: number; bottom: number; width: number }

const props = withDefaults(
  defineProps<{
    show: boolean
    mobile?: boolean
    anchor?: Anchor | null
    /** 'end': el borde derecho del panel se alinea con el del disparador (header). */
    align?: 'start' | 'end'
  }>(),
  { mobile: false, anchor: null, align: 'start' }
)
const emit = defineEmits<{ close: [] }>()

// Desktop: anchored dropdown positioned right next to the trigger button that opened it,
// sized to content instead of the full viewport height.
const desktopPanelStyle = computed(() => {
  if (props.mobile || !props.anchor) return {}
  const gap = 8
  const maxHeight = Math.min(window.innerHeight - props.anchor.bottom - gap - 16, 520)
  const width = Math.max(props.anchor.width, 320)
  const left =
    props.align === 'end'
      ? Math.max(8, props.anchor.left + props.anchor.width - width)
      : props.anchor.left
  return {
    top: `${props.anchor.bottom + gap}px`,
    left: `${left}px`,
    width: `${width}px`,
    maxHeight: `${Math.max(maxHeight, 240)}px`,
  }
})
const { t } = useI18n()
const router = useRouter()
const toursStore = useToursStore()
const toursApi = useToursApi()

// ─── Constants ────────────────────────────────────────────────────────────────

const STATUS_OPTIONS: { value: TourStatus; labelKey: string }[] = [
  { value: 'draft', labelKey: 'tours.statusDraft' },
  { value: 'active', labelKey: 'tours.statusActive' },
  { value: 'completed', labelKey: 'tours.statusCompleted' },
  { value: 'cancelled', labelKey: 'tours.statusCancelled' },
]

// ─── Panel mode ───────────────────────────────────────────────────────────────

type Mode = 'list' | 'create' | 'edit'
const mode = ref<Mode>('list')
const editTarget = ref<Tour | null>(null)
/** Detalle de la gira en edición (lo necesita `TourForm`); null mientras carga o si falla. */
const editDetail = ref<TourFull | null>(null)
const editLoadFailed = ref(false)
const loadingEdit = ref(false)
const deletingUuid = ref<string | null>(null)
const assignCalTour = ref<Tour | null>(null)
/** F3 (A10): gira con el modal de suscripción iCal abierto (desde "Asignar calendario"). */
const icalTour = ref<Tour | null>(null)

function openIcal(tour: Tour) {
  assignCalTour.value = null
  icalTour.value = tour
}

/** Color del punto de la cabecera del formulario. */
const formColor = computed(() =>
  mode.value === 'edit' ? (editTarget.value?.color ?? '#a8d800') : '#a8d800'
)

// ─── Helpers ─────────────────────────────────────────────────────────────────

function statusLabel(status: TourStatus) {
  return t(STATUS_OPTIONS.find((s) => s.value === status)?.labelKey ?? 'tours.statusDraft')
}

// ─── List mode actions ────────────────────────────────────────────────────────

function selectTour(id: number | null) {
  toursStore.setActiveTour(id)
  emit('close')
}

function goToTourHub() {
  router.push('/tour')
  emit('close')
}

function openCreate() {
  mode.value = 'create'
  editTarget.value = null
  editDetail.value = null
  deletingUuid.value = null
}

async function openEdit(tour: Tour) {
  deletingUuid.value = null
  mode.value = 'edit'
  editTarget.value = tour
  editDetail.value = null
  editLoadFailed.value = false
  loadingEdit.value = true
  // Si mientras llega la respuesta se abre otra gira (o se vuelve a la lista), se descarta.
  const isCurrent = () => mode.value === 'edit' && editTarget.value?.uuid === tour.uuid
  try {
    const full = await toursApi.getTour(tour.uuid)
    if (isCurrent()) editDetail.value = full
  } catch {
    if (isCurrent()) editLoadFailed.value = true
  } finally {
    if (isCurrent() || mode.value !== 'edit') loadingEdit.value = false
  }
}

function backToList() {
  mode.value = 'list'
  editTarget.value = null
  editDetail.value = null
}

function onCreated(tour: Tour) {
  toursStore.setActiveTour(tour.id)
  backToList()
}

// ─── Delete ───────────────────────────────────────────────────────────────────

const deleteError = ref('')
const deleting = ref(false)

async function confirmDelete(uuid: string) {
  deleting.value = true
  deleteError.value = ''
  try {
    await toursStore.deleteTour(uuid)
    deletingUuid.value = null
  } catch (e) {
    deleteError.value = e instanceof Error ? e.message : 'Error al eliminar'
  } finally {
    deleting.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <!-- Backdrop: cierra solo en modo lista; en alta/edición se sale con Cancelar o la flecha -->
    <Transition name="tp-fade">
      <div
        v-if="show"
        class="fixed inset-0 z-[55]"
        data-testid="tour-menu-backdrop"
        @click="mode === 'list' && emit('close')"
      />
    </Transition>

    <!-- Panel -->
    <Transition :name="props.mobile ? 'tp-slide-up' : 'tp-slide'">
      <div
        v-if="show"
        class="sidebar-dark fixed bg-bg-3 z-[56] flex flex-col"
        :class="props.mobile
          ? 'left-0 right-0 bottom-[calc(63px+env(safe-area-inset-bottom))] rounded-t-2xl border-t border-line max-h-[75vh] overflow-hidden'
          : 'rounded-2xl border border-line overflow-hidden'"
        :style="props.mobile
          ? 'box-shadow: 0 -4px 28px rgba(0, 0, 0, 0.5)'
          : { boxShadow: '0 12px 40px rgba(0, 0, 0, 0.5)', ...desktopPanelStyle }"
      >
        <!-- ═══════════════════════════════ LIST MODE ═══════════════════════════════ -->
        <template v-if="mode === 'list'">
          <!-- Header -->
          <div class="flex items-center justify-between px-3.5 py-3 border-b border-line flex-shrink-0">
            <span class="text-[13px] font-bold text-ink tracking-[0.5px] uppercase">
              {{ t('tours.title') }}
            </span>
            <div class="flex items-center gap-1.5">
              <BtnPrimary
                small
                @click="openCreate"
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
                  /><line
                    x1="5"
                    y1="12"
                    x2="19"
                    y2="12"
                  />
                </svg>
                {{ t('tours.newTour') }}
              </BtnPrimary>
              <button
                class="w-11 h-11 lg:w-[22px] lg:h-[22px] flex items-center justify-center rounded-md text-ink-3 hover:text-ink hover:bg-glass-hover transition-colors cursor-pointer border-none bg-transparent"
                @click="emit('close')"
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
          </div>

          <!-- Loading -->
          <div
            v-if="toursStore.loading"
            class="flex-1 flex items-center justify-center"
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
            <!-- Active tour summary block -->
            <div
              class="px-3.5 py-3 border-b border-line flex-shrink-0"
              :style="
                toursStore.activeTour
                  ? { background: `color-mix(in srgb, ${toursStore.activeTour.color} 8%, transparent)` }
                  : {}
              "
            >
              <p class="text-[11px] font-bold text-ink-2 tracking-[1px] uppercase mb-1.5">
                {{ t('tours.activeTourLabel') }}
              </p>
              <div
                v-if="toursStore.activeTour"
                class="flex items-center gap-2.5"
              >
                <div
                  class="w-3 h-3 rounded-full flex-shrink-0"
                  :style="{ background: toursStore.activeTour.color }"
                />
                <div class="min-w-0 flex-1">
                  <p class="text-[15px] font-bold text-ink truncate leading-snug">
                    {{ toursStore.activeTour.artist_name }} — {{ toursStore.activeTour.name }}
                  </p>
                  <div class="flex flex-wrap items-center gap-1.5 mt-1">
                    <StatusBadge
                      :status="tourBadge(toursStore.activeTour.status)"
                      :label="statusLabel(toursStore.activeTour.status)"
                      size="sm"
                    />
                    <StatusBadge
                      v-if="toursStore.activeTour.enable_notifications === false"
                      status="pending"
                      :label="t('notifPause.paused')"
                      size="sm"
                      data-testid="tour-menu-paused-badge"
                    />
                  </div>
                </div>
                <button
                  class="flex-shrink-0 flex items-center gap-1 text-[12px] font-medium text-ink-2 hover:text-acid transition-colors px-2 py-1 rounded-md hover:bg-glass-hover cursor-pointer border border-line bg-transparent"
                  @click="goToTourHub"
                >
                  {{ t('tours.viewTour') }}
                  <svg
                    width="9"
                    height="9"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2.5"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  ><polyline points="9 18 15 12 9 6" /></svg>
                </button>
              </div>
              <p
                v-else
                class="text-[14px] text-ink-3"
              >
                {{ t('tours.noTourSelected') }}
              </p>
            </div>

            <!-- Tour list -->
            <div class="flex-1 overflow-y-auto py-1">
              <!-- All tours -->
              <button
                class="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl mx-1.5 transition-colors hover:bg-glass-hover cursor-pointer border-none"
                :class="!toursStore.activeTourId ? 'bg-glass-active text-ink' : 'text-ink-2 bg-transparent'"
                style="width: calc(100% - 12px)"
                @click="selectTour(null)"
              >
                <div
                  class="w-2 h-2 rounded-full flex-shrink-0 border transition-colors"
                  :class="!toursStore.activeTourId ? 'bg-acid border-acid' : 'border-line-2'"
                />
                <span class="text-[14px] font-medium flex-1 text-left">{{ t('tours.allTours') }}</span>
                <svg
                  v-if="!toursStore.activeTourId"
                  width="11"
                  height="11"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  stroke-width="2.5"
                  stroke-linecap="round"
                  stroke-linejoin="round"
                >
                  <polyline points="20 6 9 17 4 12" />
                </svg>
              </button>

              <div class="h-px bg-line mx-3 my-0.5" />

              <!-- Tour rows -->
              <div
                v-for="tour in toursStore.activeTours"
                :key="tour.uuid"
              >
                <!-- Delete confirm -->
                <div
                  v-if="deletingUuid === tour.uuid"
                  class="px-3.5 py-3 bg-glass-hover"
                >
                  <p class="text-[13px] font-medium text-ink-2 mb-1">
                    {{ t('tours.deleteConfirm') }}
                  </p>
                  <p class="text-[12px] text-ink-3 mb-2 truncate">
                    {{ tour.artist_name }} — {{ tour.name }}
                  </p>
                  <p
                    v-if="deleteError"
                    class="text-[12px] text-failed-fg mb-2"
                  >
                    {{ deleteError }}
                  </p>
                  <div class="flex gap-1.5">
                    <button
                      class="flex-1 py-1.5 rounded text-[13px] font-medium transition-colors cursor-pointer border-none"
                      style="background: rgba(239,68,68,0.2); color: #f87171"
                      :class="deleting ? 'opacity-50' : ''"
                      :disabled="deleting"
                      @click="confirmDelete(tour.uuid)"
                    >
                      {{ deleting ? '…' : t('tours.deleteYes') }}
                    </button>
                    <button
                      class="flex-1 py-1.5 rounded text-[13px] font-medium bg-glass text-ink-2 hover:bg-glass-hover transition-colors cursor-pointer border border-line"
                      @click="deletingUuid = null; deleteError = ''"
                    >
                      {{ t('common.cancel') }}
                    </button>
                  </div>
                </div>

                <!-- Normal row -->
                <div
                  v-else
                  class="group/row"
                >
                  <button
                    class="flex items-center gap-2.5 px-3.5 py-2.5 mx-1.5 rounded-xl transition-colors hover:bg-glass-hover cursor-pointer border-none text-left"
                    style="width: calc(100% - 12px)"
                    :class="toursStore.activeTourId === tour.id ? 'bg-glass-active' : 'bg-transparent'"
                    @click="selectTour(tour.id)"
                  >
                    <div
                      class="w-2 h-2 rounded-full flex-shrink-0 mt-0.5"
                      :style="{ background: tour.color }"
                    />
                    <div class="flex-1 min-w-0">
                      <p class="text-[14px] font-medium text-ink truncate leading-snug">
                        {{ tour.artist_name }} — {{ tour.name }}
                      </p>
                      <div class="flex items-center gap-1.5 mt-1">
                        <StatusBadge
                          :status="tourBadge(tour.status)"
                          :label="statusLabel(tour.status)"
                          size="sm"
                        />
                        <span
                          v-if="tour.members_count"
                          class="text-[12px] text-ink-4"
                        >
                          · {{ t('tours.membersCount', { n: tour.members_count }, tour.members_count) }}
                        </span>
                      </div>
                    </div>
                    <svg
                      v-if="toursStore.activeTourId === tour.id"
                      class="flex-shrink-0"
                      width="11"
                      height="11"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="2.5"
                      stroke-linecap="round"
                      stroke-linejoin="round"
                    >
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  </button>
                  <!-- Hover actions -->
                  <div class="hidden group-hover/row:flex items-center gap-0.5 px-3.5 pb-2 -mt-1">
                    <button
                      class="flex items-center gap-1 text-[12px] text-ink-3 hover:text-ink-2 transition-colors px-1.5 py-1 rounded hover:bg-glass cursor-pointer border-none bg-transparent"
                      @click.stop="openEdit(tour)"
                    >
                      <svg
                        width="9"
                        height="9"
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
                      {{ t('tours.edit') }}
                    </button>
                    <button
                      class="flex items-center gap-1 text-[12px] transition-colors px-1.5 py-1 rounded hover:bg-glass cursor-pointer border-none bg-transparent"
                      :class="tour.default_calendar_id ? 'text-acid hover:text-acid' : 'text-ink-3 hover:text-ink-2'"
                      @click.stop="assignCalTour = tour"
                    >
                      <svg
                        width="9"
                        height="9"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      >
                        <rect
                          x="3"
                          y="4"
                          width="18"
                          height="18"
                          rx="2"
                        />
                        <line
                          x1="3"
                          y1="10"
                          x2="21"
                          y2="10"
                        />
                        <line
                          x1="8"
                          y1="2"
                          x2="8"
                          y2="6"
                        /><line
                          x1="16"
                          y1="2"
                          x2="16"
                          y2="6"
                        />
                      </svg>
                      {{ tour.default_calendar_id ? 'Cal ●' : 'Cal' }}
                    </button>
                    <button
                      class="flex items-center gap-1 text-[12px] text-ink-3 hover:text-[#FCA5A5] transition-colors px-1.5 py-1 rounded hover:bg-glass cursor-pointer border-none bg-transparent"
                      @click.stop="deletingUuid = tour.uuid; deleteError = ''"
                    >
                      <svg
                        width="9"
                        height="9"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke="currentColor"
                        stroke-width="2"
                        stroke-linecap="round"
                        stroke-linejoin="round"
                      >
                        <polyline points="3 6 5 6 21 6" /><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6" />
                        <path d="M10 11v6" /><path d="M14 11v6" />
                        <path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2" />
                      </svg>
                      {{ t('tours.delete') }}
                    </button>
                  </div>
                </div>
              </div>

              <!-- Empty state -->
              <div
                v-if="!toursStore.activeTours.length && !toursStore.loading"
                class="px-3.5 py-8 text-center"
              >
                <p class="text-[13px] text-ink-3">
                  {{ t('tours.noTours') }}
                </p>
              </div>

              <!-- API error -->
              <div
                v-if="toursStore.error"
                class="px-3.5 py-2 text-center"
              >
                <p class="text-[12px] text-failed-fg">
                  {{ toursStore.error }}
                </p>
                <button
                  class="mt-1 text-[12px] text-ink-3 hover:text-ink cursor-pointer border-none bg-transparent underline"
                  @click="toursStore.loadTours()"
                >
                  {{ t('tours.retry') }}
                </button>
              </div>
            </div>
          </template>
        </template>

        <!-- ══════════════════════════ CREATE / EDIT FORM ══════════════════════════ -->
        <template v-else>
          <!-- Form header -->
          <div class="flex items-center gap-2 px-3.5 py-3.5 border-b border-line flex-shrink-0">
            <button
              class="flex items-center justify-center w-11 h-11 lg:w-[22px] lg:h-[22px] rounded-md text-ink-3 hover:text-ink hover:bg-glass-hover transition-colors cursor-pointer border-none bg-transparent flex-shrink-0"
              data-testid="tour-menu-back"
              :aria-label="t('common.back')"
              @click="backToList"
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
                <polyline points="15 18 9 12 15 6" />
              </svg>
            </button>
            <span class="text-[14px] font-bold text-ink flex-1 truncate">
              {{ mode === 'create' ? t('tours.newTour') : t('tours.editTitle') }}
            </span>
            <div
              class="w-[10px] h-[10px] rounded-full flex-shrink-0"
              :style="{ background: formColor }"
            />
          </div>

          <!-- Loading full detail -->
          <div
            v-if="mode === 'edit' && loadingEdit"
            class="flex-1 flex items-center justify-center py-8"
          >
            <svg
              class="animate-spin text-ink-4"
              width="16"
              height="16"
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
            v-else-if="mode === 'edit' && editLoadFailed"
            class="flex-1 px-3.5 py-6 text-center"
          >
            <p class="text-[13px] text-ink-2">
              {{ t('tourHub.details.loadError') }}
            </p>
            <button
              type="button"
              class="mt-2 min-h-[44px] lg:min-h-0 text-[13px] text-ink underline bg-transparent border-none cursor-pointer"
              @click="editTarget && openEdit(editTarget)"
            >
              {{ t('tourHub.details.retry') }}
            </button>
          </div>
          <TourForm
            v-else-if="mode === 'edit' && editDetail"
            mode="edit"
            layout="compact"
            :tour="editDetail"
            @saved="backToList"
            @cancel="backToList"
          />
          <TourForm
            v-else-if="mode === 'create'"
            mode="create"
            layout="compact"
            @saved="onCreated"
            @cancel="backToList"
          />
        </template>
      </div>
    </Transition>
  </Teleport>

  <!-- Assign Calendar Modal -->
  <AssignCalendarModal
    :show="assignCalTour !== null"
    :tour="assignCalTour"
    @close="assignCalTour = null"
    @subscribe-ical="openIcal"
  />
  <IcalSubscribeModal
    :show="icalTour !== null"
    :tour-uuid="icalTour?.uuid ?? null"
    @close="icalTour = null"
  />
</template>

<style scoped>
.tp-fade-enter-active,
.tp-fade-leave-active {
  transition: opacity 0.15s ease;
}
.tp-fade-enter-from,
.tp-fade-leave-to {
  opacity: 0;
}

.tp-slide-enter-active,
.tp-slide-leave-active {
  transition: transform 0.2s ease, opacity 0.2s ease;
}
.tp-slide-enter-from,
.tp-slide-leave-to {
  transform: translateY(-6px) scale(0.98);
  opacity: 0;
}

/* mobile bottom-sheet variant — applied via inline style when mobile=true */
.tp-slide-up-enter-active,
.tp-slide-up-leave-active {
  transition: transform 0.22s ease, opacity 0.22s ease;
}
.tp-slide-up-enter-from,
.tp-slide-up-leave-to {
  transform: translateY(12px);
  opacity: 0;
}
</style>
