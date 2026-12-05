<script setup lang="ts">
import { computed, nextTick, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppModal from '@/components/ui/AppModal.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import {
  useAdminTours,
  type AdminTourPauseResponse,
  type AdminTourResumeResponse,
} from '@/composables/useAdminTours'

/**
 * Pausa o reanudación de una gira por el Super Admin (spec §4.4). Pausar explica los efectos y
 * pide un motivo opcional (≤ 255); reanudar avisa de que lo vencido hace más de 15 min se cancela.
 * La llamada va aquí: el botón se deshabilita mientras va y el error se queda en línea. `started`
 * entrega la promesa en cuanto sale la petición, para que la pestaña recargue la lista aunque el
 * detalle se desmonte antes de la respuesta (cambio de fila con la acción en vuelo).
 */
const REASON_MAX = 255

const props = defineProps<{
  show: boolean
  mode: 'pause' | 'resume'
  tourUuid: string
  tourName: string
}>()
const emit = defineEmits<{
  close: []
  started: [request: Promise<AdminTourPauseResponse | AdminTourResumeResponse>]
  paused: [res: AdminTourPauseResponse]
  resumed: [res: AdminTourResumeResponse]
}>()

const { t } = useI18n()
const api = useAdminTours()

const reason = ref('')
const saving = ref(false)
const error = ref('')
const root = ref<HTMLElement | null>(null)

watch(
  () => props.show,
  async (show) => {
    if (!show) return
    reason.value = ''
    error.value = ''
    saving.value = false
    // Foco inicial: el motivo al pausar, el botón de confirmar al reanudar.
    await nextTick()
    root.value
      ?.querySelector<HTMLElement>(
        '[data-testid="pause-tour-reason"], [data-testid="pause-tour-confirm"]'
      )
      ?.focus()
  }
)

const isPause = computed(() => props.mode === 'pause')

async function submit() {
  if (saving.value) return
  saving.value = true
  error.value = ''
  try {
    if (isPause.value) {
      const request = api.pause(props.tourUuid, reason.value.slice(0, REASON_MAX))
      emit('started', request)
      emit('paused', await request)
    } else {
      const request = api.resume(props.tourUuid)
      emit('started', request)
      emit('resumed', await request)
    }
  } catch (e) {
    error.value =
      e instanceof Error && e.message
        ? e.message
        : t(isPause.value ? 'admin.tours.pause.error' : 'admin.tours.resume.error')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <AppModal
    :show="show"
    @close="emit('close')"
  >
    <div
      ref="root"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-tour-title"
      :data-testid="isPause ? 'pause-tour-modal' : 'resume-tour-modal'"
    >
      <p
        id="pause-tour-title"
        class="text-[17px] font-bold text-ink mb-1"
      >
        {{ isPause ? t('admin.tours.pause.title') : t('admin.tours.resume.title') }}
      </p>
      <p class="text-[14px] text-ink-2 mb-3 truncate">
        {{ tourName }}
      </p>
      <p class="text-[15px] text-ink-2 leading-relaxed mb-4">
        {{ isPause ? t('admin.tours.pause.effects') : t('admin.tours.resume.warning') }}
      </p>

      <div
        v-if="isPause"
        class="mb-4"
      >
        <label
          for="admin-pause-reason"
          class="block text-[13px] font-semibold text-ink-2 mb-1.5"
        >{{ t('admin.tours.pause.reason') }}</label>
        <textarea
          id="admin-pause-reason"
          v-model="reason"
          rows="3"
          :maxlength="REASON_MAX"
          data-testid="pause-tour-reason"
          class="w-full bg-bg-3 border border-line rounded-sm px-3 py-2 text-[14px] text-ink outline-none resize-y focus-visible:border-olive focus-visible:ring-2 focus-visible:ring-olive"
        />
        <p class="mt-1 text-[12px] text-ink-3 text-right font-time tnum">
          {{ reason.length }}/{{ REASON_MAX }}
        </p>
      </div>

      <p
        v-if="error"
        role="alert"
        class="text-[13px] text-failed-fg mb-3 whitespace-pre-line"
        data-testid="pause-tour-error"
      >
        {{ error }}
      </p>

      <div class="flex flex-wrap justify-end gap-2">
        <BtnSecondary
          type="button"
          :disabled="saving"
          class="disabled:opacity-50 disabled:cursor-not-allowed"
          @click="emit('close')"
        >
          {{ t('admin.common.cancel') }}
        </BtnSecondary>
        <BtnPrimary
          type="button"
          :disabled="saving"
          :aria-busy="saving"
          class="disabled:opacity-50 disabled:cursor-not-allowed"
          data-testid="pause-tour-confirm"
          @click="submit"
        >
          {{
            saving
              ? t('admin.common.saving')
              : isPause
                ? t('admin.tours.pause.confirm')
                : t('admin.tours.resume.confirm')
          }}
        </BtnPrimary>
      </div>
    </div>
  </AppModal>
</template>
