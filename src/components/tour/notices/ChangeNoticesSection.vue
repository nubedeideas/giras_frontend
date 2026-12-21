<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useOnlineStatus } from '@/composables/useOnlineStatus'
import { useChangeNotices, type ChangeNotice } from '@/composables/useChangeNotices'
import { useChangeNoticesStore } from '@/stores/changeNotices'
import {
  changeNoticeErrorMessage,
  channelCountsLabel,
  changeStatusLabel,
  historyLabel,
  isStaleChangeNotice,
  zonedDateClock,
} from '@/utils/changeNotices'
import { changeNoticeBadge } from '@/utils/statusBadge'
import ChangeNoticeLine from './ChangeNoticeLine.vue'
import ChangeNoticeSheet from './ChangeNoticeSheet.vue'
import ChangeNoticeConfirm from './ChangeNoticeConfirm.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'

/**
 * Sección «Avisos de cambios» de la pestaña Avisos (spec 2026-12-19, §5.14): «Por enviar» (los
 * `held` del modo manual, con «Enviar» y «Descartar») y el historial (enviado automáticamente o
 * por ti, estado, «antes → ahora», recuentos por canal y hora). Cada fila abre
 * `ChangeNoticeSheet`. Sin importes. Los borradores de Cirium y los urgentes siguen en su sección.
 */
const props = defineProps<{ tourUuid: string }>()

const { t, locale } = useI18n()
// Sin red no se envía (spec PWA §4.3): el botón se desactiva y dice por qué.
const { online } = useOnlineStatus()
const api = useChangeNotices()
const store = useChangeNoticesStore()

const busyUuid = ref<string | null>(null)
const actionError = ref('')
const confirmUuid = ref<string | null>(null)
const sheetUuid = ref<string | null>(null)

const mine = computed(() => store.tourUuid === props.tourUuid)
const loaded = computed(() => mine.value && store.loaded)
const loading = computed(() => mine.value && store.loading)
const held = computed(() => (mine.value ? store.held : []))
const history = computed(() => (mine.value ? store.history : []))
const loadError = computed(() =>
  mine.value && store.error && !store.loaded
    ? changeNoticeErrorMessage(store.error, t, 'notices.changes.errors.load')
    : ''
)

function load() {
  actionError.value = ''
  void store.load(props.tourUuid).catch(() => undefined)
}

watch(() => props.tourUuid, load, { immediate: true })

/** «sáb 12 dic · 18:04H» del cambio (o de la salida prevista si espera), en la zona de la actividad. */
function rowWhen(n: ChangeNotice): string {
  return zonedDateClock(n.status === 'pending' ? n.due_at : n.created_at, n.activity?.timezone, locale.value)
}

async function send(n: ChangeNotice) {
  if (busyUuid.value) return
  busyUuid.value = n.uuid
  actionError.value = ''
  try {
    store.setDetail(await api.send(n.uuid))
    store.refreshAfterChange(props.tourUuid, n.activity?.uuid)
  } catch (e) {
    actionError.value = changeNoticeErrorMessage(e, t, 'notices.changes.errors.action')
    if (isStaleChangeNotice(e)) void store.load(props.tourUuid, { quiet: true }).catch(() => undefined)
  } finally {
    busyUuid.value = null
  }
}

async function discard() {
  const uuid = confirmUuid.value
  if (!uuid || busyUuid.value) return
  const n = store.heldItems.find((x) => x.uuid === uuid)
  busyUuid.value = uuid
  actionError.value = ''
  try {
    store.setDetail(await api.cancel(uuid))
    store.refreshAfterChange(props.tourUuid, n?.activity?.uuid)
  } catch (e) {
    actionError.value = changeNoticeErrorMessage(e, t, 'notices.changes.errors.action')
    if (isStaleChangeNotice(e)) void store.load(props.tourUuid, { quiet: true }).catch(() => undefined)
  } finally {
    busyUuid.value = null
    confirmUuid.value = null
  }
}

async function loadMore() {
  actionError.value = ''
  try {
    await store.loadMoreHistory()
  } catch (e) {
    actionError.value = changeNoticeErrorMessage(e, t, 'notices.changes.errors.load')
  }
}

function onSheetChanged() {
  store.refreshAfterChange(props.tourUuid, null)
}

let releasePolling: (() => void) | null = null
onMounted(() => {
  releasePolling = store.subscribePolling()
})
onBeforeUnmount(() => releasePolling?.())
</script>

<template>
  <section
    class="mb-6"
    data-test="change-notices-section"
  >
    <h3 class="text-[15px] font-bold text-ink mb-2">
      {{ t('notices.changes.title') }}
    </h3>

    <div
      v-if="loading && !loaded"
      class="space-y-2"
      data-test="change-notices-loading"
    >
      <div class="h-16 bg-bg-4 rounded-sm animate-pulse" />
      <div class="h-16 bg-bg-4 rounded-sm animate-pulse" />
    </div>

    <div
      v-else-if="loadError"
      class="bg-bg-3 border border-line rounded-lg p-4 text-center"
      data-test="change-notices-error"
    >
      <p class="text-[14px] text-failed-fg">
        {{ loadError }}
      </p>
      <button
        type="button"
        class="min-h-[44px] mt-1 text-[14px] font-semibold text-olive hover:text-olive-strong bg-transparent border-none cursor-pointer"
        data-test="change-notices-retry"
        @click="load"
      >
        {{ t('notices.retry') }}
      </button>
    </div>

    <template v-else-if="loaded">
      <p
        v-if="held.length === 0 && history.length === 0"
        class="text-[14px] text-ink-2 bg-bg-3 border border-line rounded-lg p-4"
        data-test="change-notices-empty"
      >
        {{ t('notices.changes.empty') }}
      </p>

      <p
        v-if="actionError"
        class="text-[13px] text-failed-fg mb-2"
        role="alert"
        data-test="change-notices-action-error"
      >
        {{ actionError }}
      </p>

      <!-- Por enviar (manual) -->
      <div
        v-if="held.length"
        class="mb-4"
      >
        <p class="text-[12px] font-bold text-ink-2 tracking-[1px] uppercase mb-2">
          {{ t('notices.changes.toSend') }}
          <span class="ml-1 text-olive">({{ held.length }})</span>
        </p>
        <ul class="space-y-2">
          <li
            v-for="n in held"
            :key="n.uuid"
            class="bg-bg-3 border border-line rounded-lg p-3.5"
            data-test="change-held-card"
          >
            <div class="flex flex-wrap items-center gap-2">
              <p class="text-[15px] font-semibold text-ink min-w-0 break-words">
                {{ n.activity.title }}
              </p>
              <StatusBadge
                :status="changeNoticeBadge(n.status)"
                :label="changeStatusLabel(n.status, t)"
                size="sm"
              />
            </div>
            <ChangeNoticeLine
              :notice="n"
              class="text-[14px] text-ink-2 mt-0.5"
            />
            <p
              v-if="channelCountsLabel(n.channels, t)"
              class="text-[13px] text-ink-2 mt-0.5"
            >
              {{ channelCountsLabel(n.channels, t) }}
            </p>
            <div class="flex flex-wrap gap-2 mt-2.5">
              <BtnPrimary
                type="button"
                small
                class="min-h-[44px] lg:min-h-0 disabled:opacity-50 disabled:cursor-not-allowed"
                :disabled="busyUuid === n.uuid || !online"
                :title="online ? undefined : t('pwa.offline.sendDisabled')"
                data-test="change-held-send"
                @click="send(n)"
              >
                {{
                  busyUuid === n.uuid
                    ? t('activities.changeBanner.sending')
                    : t('activities.changeBanner.send')
                }}
              </BtnPrimary>
              <BtnSecondary
                type="button"
                small
                class="min-h-[44px] lg:min-h-0 disabled:opacity-50 disabled:cursor-not-allowed"
                :disabled="busyUuid === n.uuid"
                data-test="change-held-discard"
                @click="confirmUuid = n.uuid"
              >
                {{ t('activities.changeBanner.discard') }}
              </BtnSecondary>
              <button
                type="button"
                class="min-h-[44px] lg:min-h-0 px-1 text-[14px] font-semibold text-olive hover:text-olive-strong bg-transparent border-none cursor-pointer"
                data-test="change-held-detail"
                @click="sheetUuid = n.uuid"
              >
                {{ t('notices.changes.recipients.edit') }}
              </button>
            </div>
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
            v-for="n in history"
            :key="n.uuid"
          >
            <button
              type="button"
              class="w-full text-left bg-bg-2 hover:bg-bg-4 border border-line rounded-sm px-3 py-2.5 cursor-pointer min-h-[44px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
              data-test="change-history-row"
              @click="sheetUuid = n.uuid"
            >
              <div class="flex flex-wrap items-center gap-2">
                <span class="text-[14px] text-ink font-semibold truncate min-w-0 flex-1">{{ n.activity.title }}</span>
                <StatusBadge
                  :status="changeNoticeBadge(n.status)"
                  :label="historyLabel(n, t)"
                  size="sm"
                />
              </div>
              <ChangeNoticeLine
                :notice="n"
                class="text-[13px] text-ink-2 mt-0.5"
              />
              <p class="text-[13px] text-ink-2 mt-0.5">
                <span
                  class="font-time tnum"
                  data-test="change-history-time"
                >{{ rowWhen(n) }}</span>
                <template v-if="channelCountsLabel(n.channels, t)">
                  · {{ channelCountsLabel(n.channels, t) }}
                </template>
              </p>
            </button>
          </li>
        </ul>
        <button
          v-if="store.hasMoreHistory && mine"
          type="button"
          class="mt-2 min-h-[44px] lg:min-h-0 text-[14px] font-semibold text-olive hover:text-olive-strong bg-transparent border-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          :disabled="store.loadingMore"
          data-test="change-history-more"
          @click="loadMore"
        >
          {{ t('notices.changes.more') }}
        </button>
      </div>
    </template>

    <ChangeNoticeConfirm
      :show="!!confirmUuid"
      :busy="!!busyUuid"
      :message="t('activities.changeBanner.discardConfirm')"
      :confirm-label="t('activities.changeBanner.discard')"
      @confirm="discard"
      @close="confirmUuid = null"
    />

    <ChangeNoticeSheet
      :show="!!sheetUuid"
      :change-uuid="sheetUuid"
      :tour-uuid="tourUuid"
      @close="sheetUuid = null"
      @changed="onSheetChanged"
    />
  </section>
</template>
