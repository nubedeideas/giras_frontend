<script setup lang="ts">
import { onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTours } from '@/composables/useTours'
import { useToursStore } from '@/stores/tours'
import { ApiError, errorLines } from '@/utils/apiClient'
import { POSTER_ACCEPT, posterProblem } from '@/utils/poster'

/**
 * Cartel de la gira (cabecera del WhatsApp de bienvenida). Solo JPEG/PNG y 5 MB (`utils/poster`).
 *
 * - Con `tourUuid` (edición): se sube o se quita en el momento con un PATCH aparte, fuera del
 *   «Guardar» del formulario (D7); emite `changed` con la URL.
 * - Sin `tourUuid` (alta): la gira aún no existe, así que el archivo se queda en local con una
 *   vista previa y se emite `fileSelected`; quien crea la gira lo sube después.
 */
const props = withDefaults(defineProps<{ tourUuid?: string | null; posterUrl?: string | null }>(), {
  tourUuid: null,
  posterUrl: null,
})
const emit = defineEmits<{ changed: [url: string | null]; fileSelected: [file: File | null] }>()

const { t } = useI18n()
const toursApi = useTours()
const toursStore = useToursStore()

const url = ref<string | null>(props.posterUrl)
watch(
  () => props.posterUrl,
  (v) => {
    url.value = v
  }
)

const busy = ref(false)
const error = ref('')
const input = ref<HTMLInputElement | null>(null)

// Vista previa local (alta): URL de objeto que hay que liberar.
let objectUrl: string | null = null
function setLocalPreview(file: File | null) {
  if (objectUrl && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(objectUrl)
  objectUrl =
    file && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(file) : null
  url.value = objectUrl
}
onBeforeUnmount(() => setLocalPreview(null))

function pick() {
  input.value?.click()
}

async function onFile(e: Event) {
  const target = e.target as HTMLInputElement
  const file = target.files?.[0]
  target.value = ''
  if (!file) return
  error.value = ''
  const problem = posterProblem(file)
  if (problem) {
    error.value = t(problem === 'tooLarge' ? 'tourForm.posterTooLarge' : 'tourForm.posterInvalidType')
    return
  }
  if (!props.tourUuid) {
    setLocalPreview(file)
    emit('fileSelected', file)
    return
  }
  busy.value = true
  try {
    const res = await toursApi.updateTourPoster(props.tourUuid, file)
    toursStore.applyTourResponse(res)
    url.value = res.poster_image ?? null
    emit('changed', url.value)
  } catch (err) {
    error.value =
      err instanceof ApiError && err.status !== 400 ? err.message : t('tourForm.posterError')
  } finally {
    busy.value = false
  }
}

async function remove() {
  error.value = ''
  if (!props.tourUuid) {
    setLocalPreview(null)
    emit('fileSelected', null)
    return
  }
  busy.value = true
  try {
    const res = await toursApi.removeTourPoster(props.tourUuid)
    toursStore.applyTourResponse(res)
    url.value = null
    emit('changed', null)
  } catch (err) {
    error.value =
      err instanceof ApiError && errorLines(err.data).length
        ? err.message
        : t('tourForm.posterRemoveError')
  } finally {
    busy.value = false
  }
}
</script>

<template>
  <div data-testid="tour-poster-field">
    <p class="text-[11px] font-bold text-ink-2 tracking-[0.5px] uppercase mb-1.5">
      {{ t('tourForm.poster') }}<template v-if="!tourUuid">
        ({{ t('tourForm.optional') }})
      </template>
    </p>
    <div class="flex items-start gap-3">
      <div
        class="w-20 h-20 flex-shrink-0 rounded-sm border border-line bg-glass overflow-hidden flex items-center justify-center"
      >
        <img
          v-if="url"
          :src="url"
          :alt="t('tourForm.poster')"
          class="w-full h-full object-cover"
          data-testid="tour-poster-img"
        >
        <span
          v-else
          class="text-[12px] text-ink-2 text-center px-1"
        >{{ t('tourForm.posterNone') }}</span>
      </div>
      <div class="flex-1 min-w-0 space-y-1.5">
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            class="inline-flex items-center min-h-[44px] lg:min-h-0 px-3 py-1.5 rounded-sm border border-line-2 bg-glass text-ink text-[13px] font-medium hover:bg-glass-hover cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
            :disabled="busy"
            data-testid="tour-poster-upload"
            @click="pick"
          >
            {{ busy ? t('tourForm.posterUploading') : t('tourForm.posterUpload') }}
          </button>
          <button
            v-if="url"
            type="button"
            class="inline-flex items-center min-h-[44px] lg:min-h-0 px-2 py-1.5 rounded-sm text-[13px] text-ink-2 hover:text-failed-fg bg-transparent border-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
            :disabled="busy"
            data-testid="tour-poster-remove"
            @click="remove"
          >
            {{ t('tourForm.posterRemove') }}
          </button>
        </div>
        <input
          ref="input"
          type="file"
          :accept="POSTER_ACCEPT"
          class="hidden"
          data-testid="tour-poster-input"
          @change="onFile"
        >
        <p
          class="text-[12px] text-ink-2 leading-snug"
          data-testid="tour-poster-recommended"
        >
          {{ t('tourForm.posterRecommended') }}
        </p>
        <p
          v-if="error"
          class="text-[12px] text-failed-fg"
          role="alert"
        >
          {{ error }}
        </p>
      </div>
    </div>
  </div>
</template>
