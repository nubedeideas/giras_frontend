<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { TmAction } from '@/composables/useTmActions'
import { useTmActionsStore } from '@/stores/tmActions'
import { zonedDateClock } from '@/utils/changeNotices'
import { tmActionBadge } from '@/utils/statusBadge'
import { actionZone } from '@/utils/tmActionLink'
import {
  actionHeadline,
  closeReasonKey,
  tmActionBadgeLabel,
  tmActionCountdown,
  tmActionErrorMessage,
  tmActionViaLabel,
} from '@/utils/tmActions'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import TmActionSheet from './TmActionSheet.vue'

/**
 * Sección «Acciones por WhatsApp» de la pestaña Avisos (spec 2026-12-19-conector §7.3, fase C3),
 * encima de «Avisos de cambios». Solo se ve si la gira tiene acciones o está en modo aprobación:
 * la pendiente arriba (abre la hoja del lote) y el historial paginado con titular, estado, vía y
 * hora. `initialApproval` (enlace profundo `?approval=<uuid>`) abre la hoja aunque la lista aún no
 * haya cargado. Sondeo de 30 s solo mientras haya una pendiente visible (lo lleva la store).
 */
const props = defineProps<{
  tourUuid: string
  /** La gira está en modo `whatsapp_approval`: enseña la sección aunque no haya acciones. */
  approvalMode?: boolean
  initialApproval?: string | null
}>()
const emit = defineEmits<{ 'initial-consumed': [] }>()

const { t, locale } = useI18n()
const store = useTmActionsStore()

const sheetUuid = ref<string | null>(null)
const moreError = ref('')

const mine = computed(() => store.tourUuid === props.tourUuid)
const loaded = computed(() => mine.value && store.loaded)
const loading = computed(() => mine.value && store.loading)
const pending = computed(() => (mine.value ? store.pending : []))
const history = computed(() => (mine.value ? store.history : []))
const hasActions = computed(() => pending.value.length > 0 || history.value.length > 0)
const loadError = computed(() =>
  mine.value && store.error && !store.loaded
    ? tmActionErrorMessage(store.error, t, 'tmActions.errors.load')
    : ''
)
/** 403/404 en una gira que no es tuya o sin permiso: la sección no se enseña. */
const denied = computed(() => {
  const e = store.error as { status?: number } | null
  return mine.value && !store.loaded && (e?.status === 403 || e?.status === 404)
})
const visible = computed(
  () => !denied.value && (hasActions.value || !!props.approvalMode || !!loadError.value)
)

function load() {
  moreError.value = ''
  void store.load(props.tourUuid).catch(() => undefined)
}

watch(
  () => props.tourUuid,
  (_uuid, old) => {
    // Otra gira: la hoja de la anterior se cierra.
    if (old !== undefined) sheetUuid.value = null
    load()
  },
  { immediate: true }
)

watch(
  () => props.initialApproval,
  (uuid) => {
    if (!uuid) return
    sheetUuid.value = uuid
    emit('initial-consumed')
  },
  { immediate: true }
)

function when(a: TmAction): string {
  return zonedDateClock(a.resolved_at ?? a.created_at, actionZone(a), locale.value)
}

/** Motivo del cierre si lo hay (sin TM al que pedirlo, aprobador perdido…); si no, la vía. */
function rowMeta(a: TmAction): string {
  const reason = closeReasonKey(a.type, a.close_reason)
  return reason ? t(reason) : tmActionViaLabel(a.resolved_via, t)
}

function pendingLine(a: TmAction): { key: string; time: string } | null {
  return tmActionCountdown(a)
}

async function loadMore() {
  moreError.value = ''
  try {
    await store.loadMore()
  } catch (e) {
    moreError.value = tmActionErrorMessage(e, t, 'tmActions.errors.load')
  }
}

let releasePolling: (() => void) | null = null
onMounted(() => {
  releasePolling = store.subscribePolling()
})
onBeforeUnmount(() => releasePolling?.())
</script>

<template>
  <section
    v-if="visible || (loading && !loaded && approvalMode)"
    class="mb-6"
    data-test="tm-actions-section"
  >
    <h3 class="text-[15px] font-bold text-ink mb-2">
      {{ t('tmActions.title') }}
    </h3>

    <div
      v-if="loading && !loaded"
      class="space-y-2"
      data-test="tm-actions-loading"
    >
      <div class="h-16 bg-bg-4 rounded-sm animate-pulse" />
    </div>

    <div
      v-else-if="loadError"
      class="bg-bg-3 border border-line rounded-lg p-4 text-center"
      data-test="tm-actions-error"
    >
      <p class="text-[14px] text-failed-fg">
        {{ loadError }}
      </p>
      <button
        type="button"
        class="min-h-[44px] mt-1 text-[14px] font-semibold text-olive hover:text-olive-strong bg-transparent border-none cursor-pointer"
        data-test="tm-actions-retry"
        @click="load"
      >
        {{ t('notices.retry') }}
      </button>
    </div>

    <template v-else-if="loaded">
      <p
        v-if="!hasActions"
        class="text-[14px] text-ink-2 bg-bg-3 border border-line rounded-lg p-4"
        data-test="tm-actions-empty"
      >
        {{ t('tmActions.empty') }}
      </p>

      <!-- Pendiente -->
      <div
        v-if="pending.length"
        class="mb-4"
      >
        <p class="text-[12px] font-bold text-ink-2 tracking-[1px] uppercase mb-2">
          {{ t('tmActions.pending') }}
        </p>
        <ul class="space-y-2">
          <li
            v-for="a in pending"
            :key="a.uuid"
          >
            <button
              type="button"
              class="w-full text-left bg-bg-3 border border-line hover:border-line-2 rounded-lg p-3.5 cursor-pointer transition-colors min-h-[64px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
              data-test="tm-action-pending"
              @click="sheetUuid = a.uuid"
            >
              <div class="flex items-start gap-2.5">
                <div class="flex-1 min-w-0">
                  <div class="flex flex-wrap items-center gap-2">
                    <StatusBadge
                      :status="tmActionBadge(a.status)"
                      :label="tmActionBadgeLabel(a.status, t)"
                      size="sm"
                    />
                    <span class="text-[15px] font-semibold text-ink break-words min-w-0">
                      {{ actionHeadline(a, t) || t('tmActions.untitled') }}
                    </span>
                  </div>
                  <p
                    v-if="pendingLine(a)"
                    class="text-[13px] text-ink-2 mt-1"
                    data-test="tm-action-pending-countdown"
                  >
                    <i18n-t
                      :keypath="pendingLine(a)!.key"
                      tag="span"
                    >
                      <template #time>
                        <span class="font-time tnum">{{ pendingLine(a)!.time }}</span>
                      </template>
                    </i18n-t>
                  </p>
                </div>
                <span class="flex-shrink-0 self-center text-[14px] font-bold text-olive">
                  <span class="hidden sm:inline">{{ t('tmActions.review') }} </span>→
                </span>
              </div>
            </button>
          </li>
        </ul>
      </div>

      <!-- Historial -->
      <div v-if="history.length">
        <p class="text-[12px] font-bold text-ink-2 tracking-[1px] uppercase mb-2">
          {{ t('notices.changes.history') }}
        </p>
        <ul class="space-y-1.5">
          <li
            v-for="a in history"
            :key="a.uuid"
          >
            <button
              type="button"
              class="w-full text-left bg-bg-2 hover:bg-bg-4 border border-line rounded-sm px-3 py-2.5 cursor-pointer min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
              data-test="tm-action-row"
              @click="sheetUuid = a.uuid"
            >
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-[14px] text-ink font-semibold truncate min-w-0 flex-1">{{
                  actionHeadline(a, t) || t('tmActions.untitled')
                }}</span>
                <StatusBadge
                  :status="tmActionBadge(a.status)"
                  :label="tmActionBadgeLabel(a.status, t)"
                  size="sm"
                />
              </div>
              <p class="text-[13px] text-ink-2 mt-0.5">
                <template v-if="rowMeta(a)">
                  {{ rowMeta(a) }} ·
                </template>
                <span
                  class="font-time tnum"
                  data-test="tm-action-row-time"
                >{{ when(a) }}</span>
              </p>
            </button>
          </li>
        </ul>
        <button
          v-if="store.hasMore && mine"
          type="button"
          class="mt-2 min-h-[44px] lg:min-h-0 text-[14px] font-semibold text-olive hover:text-olive-strong bg-transparent border-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          :disabled="store.loadingMore"
          data-test="tm-actions-more"
          @click="loadMore"
        >
          {{ t('notices.changes.more') }}
        </button>
        <p
          v-if="moreError"
          class="text-[13px] text-failed-fg mt-1"
          role="alert"
        >
          {{ moreError }}
        </p>
      </div>
    </template>
  </section>

  <!-- La hoja se monta siempre: el enlace profundo la abre aunque la sección no se vea. -->
  <TmActionSheet
    :show="!!sheetUuid"
    :action-uuid="sheetUuid"
    :tour-uuid="tourUuid"
    @close="sheetUuid = null"
  />
</template>
