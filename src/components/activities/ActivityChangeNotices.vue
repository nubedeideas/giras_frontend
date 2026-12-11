<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useNotices, type Notice, type NoticeDetail } from '@/composables/useNotices'
import { useNoticesStore } from '@/stores/notices'
import {
  isChangeOrigin,
  isGroupedNotice,
  noticeConcernsActivity,
  noticeErrorMessage,
  noticeSummary,
} from '@/utils/notices'
import NoticeChangeDetails from '@/components/tour/notices/NoticeChangeDetails.vue'
import NoticeSheet from '@/components/tour/notices/NoticeSheet.vue'

/**
 * Banner de la ficha de una actividad con los borradores pendientes de cambio o cancelación que
 * la afectan (plantillas v2, §4.4): los sueltos de esta actividad y los agrupados por día que la
 * incluyen en `params.items[]`. «Revisar y enviar» abre la hoja del aviso; «Ahora no» descarta
 * el borrador (solo en los sueltos: descartar un agrupado afectaría a otras actividades, y ese
 * se descarta desde su hoja). Lee `useNoticesStore` y solo lo carga si aún no tiene esta gira.
 */
const props = defineProps<{ activityUuid: string; tourUuid: string }>()

const { t } = useI18n()
const store = useNoticesStore()
const api = useNotices()

const openUuid = ref<string | null>(null)
const drafts = ref(new Map<string, Record<string, string>>())
const busyUuid = ref<string | null>(null)
const errorMessage = ref('')

const notices = computed<Notice[]>(() =>
  store.tourUuid === props.tourUuid
    ? store.pending.filter(
        (n) => isChangeOrigin(n.origin) && noticeConcernsActivity(n, props.activityUuid)
      )
    : []
)

function bannerText(n: Notice): string {
  if (isGroupedNotice(n)) return t('activities.changeBanner.grouped')
  return n.origin === 'activity_cancelled'
    ? t('activities.changeBanner.cancelled')
    : t('activities.changeBanner.changed')
}

watch(
  () => props.tourUuid,
  (uuid) => {
    errorMessage.value = ''
    if (!uuid || store.isLoadingOrLoaded(uuid)) return
    // Sin permiso (403) o sin red: la ficha sigue sin banner, no es un error de la actividad.
    void store.load(uuid, { quiet: true }).catch(() => undefined)
  },
  { immediate: true }
)

watch(
  () => props.activityUuid,
  () => {
    errorMessage.value = ''
    openUuid.value = null
  }
)

async function dismiss(n: Notice) {
  if (busyUuid.value) return
  busyUuid.value = n.uuid
  errorMessage.value = ''
  try {
    const d = await api.discard(n.uuid)
    onChanged(d)
  } catch (e) {
    errorMessage.value = noticeErrorMessage(e, t, 'notices.errors.action')
    void store.load(props.tourUuid, { quiet: true }).catch(() => undefined)
  } finally {
    busyUuid.value = null
  }
}

function onChanged(d: NoticeDetail) {
  const before = store.items.find((n) => n.uuid === d.uuid)?.status
  store.setDetail(d)
  if (d.status !== 'pending') drafts.value.delete(d.uuid)
  if (before !== undefined && before !== d.status && !store.loading) {
    void store.load(props.tourUuid, { quiet: true }).catch(() => undefined)
  }
}

const openDrafts = computed(() => (openUuid.value ? drafts.value.get(openUuid.value) ?? {} : {}))

function onDrafts(uuid: string, next: Record<string, string>) {
  if (Object.keys(next).length) drafts.value.set(uuid, next)
  else drafts.value.delete(uuid)
}
</script>

<template>
  <div>
    <div
      v-if="notices.length || errorMessage"
      class="space-y-2 mb-4"
      data-test="activity-change-notices"
    >
      <div
        v-for="n in notices"
        :key="n.uuid"
        class="bg-pending-bg text-pending-fg rounded-lg p-3"
        role="status"
        data-test="activity-change-banner"
        :data-origin="n.origin"
      >
        <p class="text-[15px] font-semibold">
          {{ bannerText(n) }}
        </p>
        <p class="text-[14px] mt-0.5 break-words">
          {{ noticeSummary(n, t) }}
        </p>
        <NoticeChangeDetails
          :notice="n"
          compact
        />
        <div class="flex flex-wrap gap-2 mt-2.5">
          <button
            type="button"
            class="min-h-[44px] lg:min-h-[36px] px-3.5 rounded-sm bg-acid text-ink text-[14px] font-bold border-none cursor-pointer hover:bg-acid-light focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
            data-test="activity-change-review"
            @click="openUuid = n.uuid"
          >
            {{ t('activities.changeBanner.review') }}
          </button>
          <button
            v-if="!isGroupedNotice(n)"
            type="button"
            class="min-h-[44px] lg:min-h-[36px] px-3.5 rounded-sm bg-bg-3 border border-line text-ink-2 text-[14px] font-medium cursor-pointer hover:text-ink disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
            :disabled="busyUuid === n.uuid"
            data-test="activity-change-dismiss"
            @click="dismiss(n)"
          >
            {{ t('activities.changeBanner.dismiss') }}
          </button>
        </div>
      </div>
      <p
        v-if="errorMessage"
        class="text-[13px] text-failed-fg"
        role="alert"
        data-test="activity-change-error"
      >
        {{ errorMessage }}
      </p>
    </div>

    <NoticeSheet
      :show="!!openUuid"
      :notice-uuid="openUuid"
      :tour-uuid="tourUuid"
      :drafts="openDrafts"
      @close="openUuid = null"
      @changed="onChanged"
      @update:drafts="onDrafts"
    />
  </div>
</template>
