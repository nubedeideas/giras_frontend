<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { DateTime } from 'luxon'
import AppModal from '@/components/ui/AppModal.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import {
  CONTACT_NOT_IN_TOUR,
  useWhatsAppPreview,
  type WhatsAppPreview,
} from '@/composables/useWhatsAppPreview'
import { ApiError } from '@/utils/apiClient'
import { apiErrorCodes, hasApiErrorCode } from '@/utils/notificationErrors'
import { clockLabel } from '@/utils/clock'
import { isTimeVariable, parseWhatsApp, variableLabelKey } from '@/utils/whatsappFormat'

/**
 * «Simular WhatsApp» (fase C, E13-E16): el recordatorio de WhatsApp de la actividad tal como lo
 * montaría el motor, sin enviar nada ni gastar cupo. El body se pinta por nodos desde
 * `parseWhatsApp`, nunca con `v-html`. Sin importes.
 */
const props = defineProps<{
  show: boolean
  activityUuid: string
  /** Contacto de la gira para ver su nombre en vez de «[Nombre]» (sin selector en la UI). */
  contactUuid?: string
}>()
const emit = defineEmits<{ close: [] }>()

const { t } = useI18n()
const api = useWhatsAppPreview()

const preview = ref<WhatsAppPreview | null>(null)
const loading = ref(false)
const errorMessage = ref('')
const forbidden = ref(false)
const closeBtn = ref<HTMLButtonElement | null>(null)
const titleId = `wa-preview-title-${Math.random().toString(36).slice(2, 8)}`

// Guardia de respuesta obsoleta: si cambia la actividad con el modal abierto (o se cierra),
// la respuesta anterior no se pinta.
let request = 0

function errorText(e: unknown): string {
  if (hasApiErrorCode(e, CONTACT_NOT_IN_TOUR)) return t('waPreview.contactNotInTour')
  // Cualquier otro código del backend no se enseña crudo.
  if (apiErrorCodes(e).length) return t('waPreview.error')
  // Un 400 sin código conocido trae errores de campo de DRF en inglés («Must be a valid
  // UUID.»): mensaje propio. El resto (red, 404, 5xx) ya llega en español desde `ApiError`.
  if (e instanceof ApiError && e.status !== 400 && e.message) return e.message
  return t('waPreview.error')
}

async function load() {
  const req = ++request
  loading.value = true
  errorMessage.value = ''
  forbidden.value = false
  preview.value = null
  try {
    const data = await api.getWhatsAppPreview(props.activityUuid, props.contactUuid)
    if (req !== request) return
    preview.value = data
  } catch (e) {
    if (req !== request) return
    if (e instanceof ApiError && e.status === 403) forbidden.value = true
    else errorMessage.value = errorText(e)
  } finally {
    if (req === request) loading.value = false
  }
}

// A11y: el foco vuelve a quien abrió el modal y Escape cierra mientras está abierto.
let returnFocus: HTMLElement | null = null

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape') close()
}

function teardown() {
  document.removeEventListener('keydown', onKeydown)
  const target = returnFocus
  returnFocus = null
  if (target && document.contains(target)) target.focus()
}

watch(
  () => props.show,
  (show, wasShown) => {
    if (show) {
      const active = document.activeElement
      returnFocus = active instanceof HTMLElement ? active : null
      document.addEventListener('keydown', onKeydown)
      void nextTick(() => closeBtn.value?.focus())
    } else if (wasShown) {
      teardown()
    }
  },
  { immediate: true }
)

onBeforeUnmount(() => {
  request++
  teardown()
})

watch(
  () => [props.show, props.activityUuid, props.contactUuid] as const,
  ([show]) => {
    if (!show) {
      request++
      return
    }
    void load()
  },
  { immediate: true }
)

const tokens = computed(() => parseWhatsApp(preview.value?.body ?? ''))
const isEmail = computed(() => preview.value?.channel === 'email')
const perRecipient = computed(
  () =>
    !preview.value?.recipient_name &&
    !!preview.value?.variables.some((v) => v.source === 'per_recipient')
)
const sentAt = computed(() => {
  // `generated_at` viene en UTC: se pasa a la zona del navegador (hora del móvil que lo recibe).
  const iso = preview.value?.generated_at
  if (!iso) return ''
  const dt = DateTime.fromISO(iso)
  return dt.isValid ? clockLabel(dt.toISO()) : ''
})

function variableLabel(key: string): string {
  const labelKey = variableLabelKey(key)
  return labelKey ? t(labelKey) : key
}

function close() {
  request++
  emit('close')
}
</script>

<template>
  <AppModal
    :show="show"
    @close="close"
  >
    <div
      role="dialog"
      aria-modal="true"
      :aria-labelledby="titleId"
      data-test="wa-preview"
    >
      <div class="flex items-start gap-3 mb-4">
        <h2
          :id="titleId"
          class="flex-1 min-w-0 text-[16px] font-bold text-ink leading-snug"
        >
          {{ t('waPreview.title') }}
        </h2>
        <button
          ref="closeBtn"
          type="button"
          class="flex items-center justify-center w-11 h-11 lg:w-8 lg:h-8 rounded-sm border border-line bg-bg-2 text-ink-2 cursor-pointer hover:bg-bg-4 hover:text-ink flex-shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
          :aria-label="t('common.close')"
          data-test="wa-preview-close"
          @click="close"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            aria-hidden="true"
          >
            <path d="M18 6 6 18M6 6l12 12" />
          </svg>
        </button>
      </div>

      <!-- Cargando: esqueleto de burbuja -->
      <div
        v-if="loading"
        class="rounded-lg border border-line overflow-hidden"
        aria-busy="true"
        data-test="wa-preview-loading"
      >
        <span class="sr-only">{{ t('waPreview.loading') }}</span>
        <div class="h-12 bg-night" />
        <div class="bg-bg-2 p-3">
          <div class="w-[88%] rounded-lg rounded-tl-none bg-bg-3 border border-line p-3 space-y-2">
            <div class="h-3 w-3/4 rounded-sm bg-bg-4 animate-pulse" />
            <div class="h-3 w-full rounded-sm bg-bg-4 animate-pulse" />
            <div class="h-3 w-2/3 rounded-sm bg-bg-4 animate-pulse" />
            <div class="h-3 w-1/2 rounded-sm bg-bg-4 animate-pulse" />
          </div>
        </div>
      </div>

      <!-- 403: miembro no admin -->
      <p
        v-else-if="forbidden"
        class="text-[14px] text-ink-2 py-2"
        role="alert"
        data-test="wa-preview-forbidden"
      >
        {{ t('waPreview.forbidden') }}
      </p>

      <!-- Error con reintento -->
      <div
        v-else-if="errorMessage"
        class="py-2 space-y-3"
        role="alert"
        data-test="wa-preview-error"
      >
        <p class="text-[14px] text-failed-fg">
          {{ errorMessage }}
        </p>
        <BtnSecondary
          small
          type="button"
          data-test="wa-preview-retry"
          @click="load"
        >
          {{ t('waPreview.retry') }}
        </BtnSecondary>
      </div>

      <!-- Sin plantilla de WhatsApp: saldría por email -->
      <p
        v-else-if="preview && isEmail"
        class="text-[14px] text-ink-2 bg-bg-2 border border-line rounded-sm p-3"
        data-test="wa-preview-email"
      >
        {{ t('waPreview.emailFallback') }}
      </p>

      <!-- Simulación -->
      <div
        v-else-if="preview"
        data-test="wa-preview-chat"
      >
        <div class="rounded-lg border border-line overflow-hidden">
          <div class="flex items-center gap-2.5 bg-night text-on-night px-3 py-2.5">
            <span
              class="flex items-center justify-center w-8 h-8 rounded-full bg-night-2 border border-night-line flex-shrink-0"
              aria-hidden="true"
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                stroke-width="2"
                stroke-linecap="round"
                stroke-linejoin="round"
              >
                <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
              </svg>
            </span>
            <span class="text-[14px] font-semibold">{{ t('waPreview.sender') }}</span>
          </div>

          <div class="bg-bg-2 p-3">
            <div class="w-[92%] max-w-full">
              <div
                class="bg-wa-bg text-ink rounded-lg rounded-tl-none px-3 py-2 text-[14px] leading-snug break-words"
                data-test="wa-preview-bubble"
              >
                <template
                  v-for="(tok, i) in tokens"
                  :key="i"
                >
                  <br v-if="tok.kind === 'br'">
                  <span
                    v-else
                    :class="[
                      tok.bold ? 'font-bold' : 'font-normal',
                      tok.italic ? 'italic' : 'not-italic',
                      tok.strike ? 'line-through' : 'no-underline',
                    ]"
                  >{{ tok.text }}</span>
                </template>
                <span
                  v-if="preview.footer"
                  class="block text-[13px] text-ink-2 mt-1.5"
                  data-test="wa-preview-template-footer"
                >{{ preview.footer }}</span>
                <span
                  v-if="sentAt"
                  class="block text-right font-time tnum text-[12px] text-ink-2 mt-1"
                >{{ sentAt }}</span>
              </div>

              <div
                v-if="preview.buttons.length"
                class="mt-1 space-y-1"
              >
                <div
                  v-for="(btn, i) in preview.buttons"
                  :key="i"
                  class="flex items-center justify-center gap-1.5 bg-bg-3 text-wa-fg border border-line rounded-sm px-3 py-2 text-[14px] font-semibold"
                  data-test="wa-preview-button"
                >
                  <svg
                    v-if="btn.type === 'url'"
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <path d="M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6" />
                  </svg>
                  <svg
                    v-else
                    width="13"
                    height="13"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="2"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    aria-hidden="true"
                  >
                    <path d="m9 14-5-5 5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11" />
                  </svg>
                  {{ btn.title }}
                </div>
              </div>
            </div>
          </div>
        </div>

        <p
          v-if="perRecipient"
          class="mt-2 text-[13px] text-ink-2"
          data-test="wa-preview-per-recipient"
        >
          {{ t('waPreview.perRecipient') }}
        </p>

        <div
          v-if="preview.variables.length"
          class="mt-4"
        >
          <p class="text-[11px] font-bold text-ink-2 tracking-[1px] uppercase mb-2">
            {{ t('waPreview.dataUsed') }}
          </p>
          <dl
            class="divide-y divide-line-soft"
            data-test="wa-preview-vars"
          >
            <div
              v-for="v in preview.variables"
              :key="v.position"
              class="flex items-start gap-3 py-1.5"
              :data-source="v.source"
              data-test="wa-preview-var"
            >
              <dt class="w-[40%] flex-shrink-0 text-[13px] text-ink-2">
                {{ variableLabel(v.key) }}
              </dt>
              <dd class="flex-1 min-w-0 flex flex-wrap items-center gap-1.5 text-[13px] text-ink break-words">
                <span :class="isTimeVariable(v.key) ? 'font-time tnum' : 'font-sans'">{{ v.value }}</span>
                <StatusBadge
                  v-if="v.source === 'fallback'"
                  status="pending"
                  size="sm"
                  :label="t('waPreview.fallback')"
                />
              </dd>
            </div>
          </dl>
        </div>
      </div>

      <p
        v-if="preview"
        class="mt-4 text-[13px] text-ink-2"
        data-test="wa-preview-current-data"
      >
        {{ t('waPreview.currentData') }}
      </p>

      <!-- Pie fijo -->
      <p
        class="sticky -bottom-[22px] -mx-[22px] -mb-[22px] mt-4 px-[22px] py-3 bg-bg-3 border-t border-line text-[13px] text-ink-2"
        data-test="wa-preview-footer"
      >
        {{ t('waPreview.footer') }}
      </p>
    </div>
  </AppModal>
</template>
