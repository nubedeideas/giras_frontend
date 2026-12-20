<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { DateTime } from 'luxon'
import AppModal from '@/components/ui/AppModal.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import { useAuthStore } from '@/stores/auth'
import { ApiError } from '@/utils/apiClient'
import { tmChannelBadge } from '@/utils/statusBadge'
import {
  ACTIVATION_LIMIT,
  CHANNEL_NOT_ACTIVE,
  CONSENT_REQUIRED,
  PHONE_IN_USE,
  TM_ONLY,
  WHATSAPP_UNAVAILABLE,
  tmChannelErrorCodes,
  useTmChannel,
  type TmChannel,
} from '@/composables/useTmChannel'

/**
 * Configuración › General › «Mensajes de acción por WhatsApp» (spec 2026-12-19, C1 §7.1): el TM
 * da su WhatsApp con consentimiento, recibe una plantilla con «Activar» y la tarjeta sondea el
 * canal hasta que lo pulsa. El número en claro nunca llega de la API: se pinta `phone_masked`.
 * Sin importes: el cupo, solo como cantidad («1 WhatsApp»).
 */

/** Sondeo de `GET channel/` mientras está `pending` (§7.1). */
const POLL_MS = 5000
const POLL_MAX_MINUTES = 10
// Mismo patrón que el teléfono de Configuración (y el backend): E.164 laxo, sin espacios al enviar.
const PHONE_RE = /^\+?[0-9 ]{7,20}$/
const PHONE_MAX_LENGTH = 20

const { t } = useI18n()
const auth = useAuthStore()
const api = useTmChannel()

const channel = ref<TmChannel | null>(null)
const loading = ref(true)
const loadFailed = ref(false)

// Formulario (estados `none`/`revoked` o «Cambiar número»).
const editing = ref(false)
const phone = ref(auth.user?.phone_number ?? '')
const consent = ref(false)
const submitting = ref(false)
const formError = ref('')
const phoneError = ref('')
/** Último número enviado en esta sesión: «Reenviar» lo repite (la API solo da el enmascarado). */
const lastPhone = ref('')
const resent = ref(false)
const expired = ref(false)

const uid = Math.random().toString(36).slice(2, 8)
const phoneId = `tm-channel-phone-${uid}`
const consentId = `tm-channel-consent-${uid}`

const status = computed(() => channel.value?.status ?? 'none')
const showForm = computed(
  () => status.value === 'none' || status.value === 'revoked' || editing.value
)
const maskedPhone = computed(() => channel.value?.phone_masked ?? '')
/** Revocado porque el WhatsApp no se pudo entregar (también si lo detecta el sondeo). */
const deliveryFailed = computed(
  () => status.value === 'revoked' && channel.value?.revoked_reason === 'delivery_failed'
)

// Sin teléfono guardado en el perfil, el campo sigue al perfil cuando este carga.
watch(
  () => auth.user?.phone_number,
  (v) => {
    if (!phone.value) phone.value = v ?? ''
  }
)

// ─── Carga y sondeo ───────────────────────────────────────────────────────────

// Guardia de respuesta obsoleta: una lectura del sondeo que llega tras activar o desactivar no
// pisa el resultado de la mutación.
let request = 0
let pollTimer: ReturnType<typeof setTimeout> | null = null
let pollUntil = 0
let unmounted = false

function stopPolling() {
  if (pollTimer) clearTimeout(pollTimer)
  pollTimer = null
}

/** Hasta `activation_expires_at` o 10 min desde ahora, lo que llegue antes. */
function startPolling() {
  stopPolling()
  expired.value = false
  const max = DateTime.now().plus({ minutes: POLL_MAX_MINUTES })
  const iso = channel.value?.activation_expires_at
  const expires = iso ? DateTime.fromISO(iso) : null
  pollUntil = (expires && expires.isValid && expires < max ? expires : max).toMillis()
  if (DateTime.now().toMillis() >= pollUntil) {
    expired.value = true
    return
  }
  pollTimer = setTimeout(poll, POLL_MS)
}

async function poll() {
  pollTimer = null
  if (unmounted) return
  const req = ++request
  try {
    const data = await api.getChannel()
    if (req !== request || unmounted) return
    channel.value = data
  } catch {
    // Un fallo puntual de red no corta el sondeo: se reintenta en el siguiente ciclo.
    if (req !== request || unmounted) return
  }
  if (channel.value?.status !== 'pending') {
    // Activado desde el móvil (o revocado): fuera el formulario de «Cambiar número».
    editing.value = false
    return
  }
  if (DateTime.now().toMillis() >= pollUntil) {
    expired.value = true
    return
  }
  pollTimer = setTimeout(poll, POLL_MS)
}

function applyChannel(data: TmChannel) {
  channel.value = data
  if (data.status === 'pending') startPolling()
  else stopPolling()
}

async function load() {
  const req = ++request
  loading.value = true
  loadFailed.value = false
  try {
    const data = await api.getChannel()
    if (req !== request || unmounted) return
    applyChannel(data)
  } catch {
    if (req !== request || unmounted) return
    loadFailed.value = true
  } finally {
    if (req === request) loading.value = false
  }
}

onMounted(load)

// ─── Activar ──────────────────────────────────────────────────────────────────

function activationErrorText(e: unknown): string {
  const codes = tmChannelErrorCodes(e)
  if (codes.includes(PHONE_IN_USE)) return t('settings.tmChannel.errors.phoneInUse')
  if (codes.includes(ACTIVATION_LIMIT)) return t('settings.tmChannel.errors.limit')
  if (codes.includes(WHATSAPP_UNAVAILABLE)) return t('settings.tmChannel.errors.unavailable')
  if (codes.includes(CONSENT_REQUIRED)) return t('settings.tmChannel.errors.consent')
  if (codes.includes(TM_ONLY)) return t('settings.tmChannel.errors.tmOnly')
  if (e instanceof ApiError) {
    if (e.status === 429) return t('common.tooManyRequests')
    if (e.status === 503) return t('settings.tmChannel.errors.unavailable')
  }
  // Ni el código crudo ni el inglés de DRF de un 400 sin código conocido.
  return t('settings.tmChannel.errors.generic')
}

async function sendActivation(value: string) {
  submitting.value = true
  formError.value = ''
  phoneError.value = ''
  resent.value = false
  // Una lectura del sondeo en vuelo ya no vale.
  request++
  try {
    const data = await api.activate({ phone: value, consent: true })
    if (unmounted) return
    lastPhone.value = value
    editing.value = false
    consent.value = false
    loading.value = false
    loadFailed.value = false
    applyChannel(data)
    return true
  } catch (e) {
    if (unmounted) return
    if (e instanceof ApiError && e.status === 400 && e.fieldErrors?.phone) {
      phoneError.value = t('settings.phoneInvalid')
    } else {
      formError.value = activationErrorText(e)
    }
    return false
  } finally {
    submitting.value = false
  }
}

async function submit() {
  formError.value = ''
  phoneError.value = ''
  const raw = phone.value.trim()
  const normalized = raw.replace(/ /g, '')
  if (!raw || !PHONE_RE.test(raw) || normalized.length > PHONE_MAX_LENGTH) {
    phoneError.value = t('settings.phoneInvalid')
    return
  }
  if (!consent.value) {
    formError.value = t('settings.tmChannel.errors.consent')
    return
  }
  await sendActivation(normalized)
}

/**
 * «Reenviar»: el mismo número enviado en esta sesión. Tras recargar no se sabe cuál fue (la API
 * solo da el enmascarado): se abre «Cambiar número» con el campo a la vista, nunca un POST
 * silencioso con el teléfono del perfil, que podría cambiar el número sin que el TM lo vea.
 */
async function resend() {
  const value = lastPhone.value
  if (!value) {
    changeNumber()
    return
  }
  const ok = await sendActivation(value)
  if (ok) resent.value = true
}

function changeNumber() {
  formError.value = ''
  phoneError.value = ''
  resent.value = false
  consent.value = false
  editing.value = true
}

function cancelChange() {
  formError.value = ''
  phoneError.value = ''
  editing.value = false
}

// ─── Desactivar ───────────────────────────────────────────────────────────────

const confirmOpen = ref(false)
const deactivating = ref(false)
const deactivateError = ref('')
const cancelBtn = ref<HTMLElement | null>(null)

let returnFocus: HTMLElement | null = null

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Escape' && !deactivating.value) confirmOpen.value = false
}

function teardownModal() {
  document.removeEventListener('keydown', onKeydown)
  const target = returnFocus
  returnFocus = null
  if (target && document.contains(target)) target.focus()
}

watch(confirmOpen, (open, wasOpen) => {
  if (open) {
    const active = document.activeElement
    returnFocus = active instanceof HTMLElement ? active : null
    document.addEventListener('keydown', onKeydown)
    void nextTick(() => {
      const el = cancelBtn.value as unknown as { $el?: HTMLElement } | HTMLElement | null
      const node = el && '$el' in el ? el.$el : (el as HTMLElement | null)
      node?.focus()
    })
  } else if (wasOpen) {
    teardownModal()
  }
})

function askDeactivate() {
  deactivateError.value = ''
  confirmOpen.value = true
}

async function confirmDeactivate() {
  deactivating.value = true
  deactivateError.value = ''
  request++
  try {
    const data = await api.deactivate()
    if (unmounted) return
    applyChannel(data)
    confirmOpen.value = false
  } catch (e) {
    if (unmounted) return
    confirmOpen.value = false
    if (tmChannelErrorCodes(e).includes(CHANNEL_NOT_ACTIVE)) {
      // Ya no estaba activo (otra pestaña, revocado por fallo de entrega): estado real.
      void load()
    } else {
      deactivateError.value = t('settings.tmChannel.errors.deactivate')
    }
  } finally {
    deactivating.value = false
  }
}

onBeforeUnmount(() => {
  unmounted = true
  request++
  stopPolling()
  teardownModal()
})
</script>

<template>
  <section
    class="mb-8"
    data-test="tm-channel-card"
  >
    <h3 class="block text-[12px] font-bold text-ink-2 tracking-[0.6px] uppercase mb-3">
      {{ t('settings.tmChannel.title') }}
    </h3>

    <div class="bg-bg-3 border border-line rounded-xl px-4 py-4 space-y-3">
      <!-- Carga -->
      <div
        v-if="loading"
        class="space-y-2"
        role="status"
        :aria-label="t('settings.tmChannel.loading')"
        data-test="tm-channel-loading"
      >
        <div class="h-3 w-2/3 rounded bg-bg-4 animate-pulse" />
        <div class="h-3 w-1/2 rounded bg-bg-4 animate-pulse" />
        <div class="h-9 w-full rounded-sm bg-bg-4 animate-pulse" />
      </div>

      <!-- Error al cargar -->
      <div
        v-else-if="loadFailed"
        class="flex flex-col items-start gap-3"
        data-test="tm-channel-error"
      >
        <p
          class="text-[14px] text-failed-fg"
          role="alert"
        >
          {{ t('settings.tmChannel.loadError') }}
        </p>
        <BtnSecondary
          type="button"
          small
          data-test="tm-channel-retry"
          @click="load"
        >
          {{ t('settings.tmChannel.retry') }}
        </BtnSecondary>
      </div>

      <template v-else>
        <!-- Activo -->
        <div
          v-if="status === 'active' && !editing"
          class="flex flex-col gap-3"
          data-test="tm-channel-active"
        >
          <div class="flex flex-wrap items-center gap-2">
            <StatusBadge
              :status="tmChannelBadge('active')"
              :label="t('settings.tmChannel.active')"
            />
            <span
              class="text-[15px] text-ink"
              data-test="tm-channel-phone"
            >{{ maskedPhone }}</span>
          </div>
          <p class="text-[13px] text-ink-2 leading-relaxed">
            {{ t('settings.tmChannel.help') }}
          </p>
          <div>
            <BtnSecondary
              type="button"
              class="min-h-[44px] lg:min-h-0"
              data-test="tm-channel-deactivate"
              @click="askDeactivate"
            >
              {{ t('settings.tmChannel.deactivate') }}
            </BtnSecondary>
          </div>
          <p
            v-if="deactivateError"
            class="text-[13px] text-failed-fg"
            role="alert"
            data-test="tm-channel-deactivate-error"
          >
            {{ deactivateError }}
          </p>
        </div>

        <!-- Pendiente de pulsar «Activar» -->
        <div
          v-else-if="status === 'pending' && !editing"
          class="flex flex-col gap-3"
          data-test="tm-channel-pending"
        >
          <div>
            <StatusBadge
              :status="tmChannelBadge('pending')"
              :label="t('settings.tmChannel.awaiting')"
            />
          </div>
          <p
            class="text-[14px] text-ink leading-relaxed"
            aria-live="polite"
          >
            {{ t('settings.tmChannel.pending', { phone: maskedPhone }) }}
          </p>
          <p
            v-if="expired"
            class="text-[13px] text-pending-fg"
            data-test="tm-channel-expired"
          >
            {{ t('settings.tmChannel.expired') }}
          </p>
          <p
            v-else-if="resent"
            class="text-[13px] text-olive"
            data-test="tm-channel-resent"
          >
            {{ t('settings.tmChannel.resent') }}
          </p>
          <div class="flex flex-wrap gap-2">
            <BtnSecondary
              type="button"
              class="min-h-[44px] lg:min-h-0"
              :disabled="submitting"
              data-test="tm-channel-resend"
              @click="resend"
            >
              {{ submitting ? t('settings.tmChannel.sending') : t('settings.tmChannel.resend') }}
            </BtnSecondary>
            <BtnSecondary
              type="button"
              class="min-h-[44px] lg:min-h-0"
              :disabled="submitting"
              data-test="tm-channel-change"
              @click="changeNumber"
            >
              {{ t('settings.tmChannel.changeNumber') }}
            </BtnSecondary>
          </div>
          <p
            v-if="formError"
            class="text-[13px] text-failed-fg"
            role="alert"
            data-test="tm-channel-form-error"
          >
            {{ formError }}
          </p>
        </div>

        <!-- Sin canal, revocado o «Cambiar número» -->
        <form
          v-if="showForm"
          class="flex flex-col gap-3"
          novalidate
          data-test="tm-channel-form"
          @submit.prevent="submit"
        >
          <p
            v-if="deliveryFailed"
            class="text-[14px] text-failed-fg"
            role="alert"
            data-test="tm-channel-delivery-failed"
          >
            {{ t('settings.tmChannel.errors.deliveryFailed') }}
          </p>
          <p class="text-[14px] text-ink-2 leading-relaxed">
            {{ t('settings.tmChannel.help') }}
          </p>
          <div>
            <label
              :for="phoneId"
              class="block text-[13px] font-semibold text-ink mb-1.5"
            >
              {{ t('settings.tmChannel.phoneLabel') }}
            </label>
            <input
              :id="phoneId"
              v-model="phone"
              type="tel"
              inputmode="tel"
              autocomplete="tel"
              :placeholder="t('settings.phonePlaceholder')"
              :aria-invalid="phoneError ? 'true' : 'false'"
              class="w-full h-11 sm:h-9 px-3 rounded-sm bg-bg-2 border border-line text-[15px] text-ink outline-none focus:border-olive"
              data-test="tm-channel-phone-input"
            >
            <p
              v-if="phoneError"
              class="text-[13px] text-failed-fg mt-1.5"
              data-test="tm-channel-phone-error"
            >
              {{ phoneError }}
            </p>
          </div>
          <label
            :for="consentId"
            class="flex items-start gap-2.5 min-h-[44px] lg:min-h-0 cursor-pointer"
          >
            <input
              :id="consentId"
              v-model="consent"
              type="checkbox"
              class="mt-0.5 w-4 h-4 flex-shrink-0 accent-olive cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
              data-test="tm-channel-consent"
            >
            <span class="text-[14px] text-ink leading-snug">{{ t('settings.tmChannel.consent') }}</span>
          </label>
          <p
            v-if="formError"
            class="text-[13px] text-failed-fg"
            role="alert"
            data-test="tm-channel-form-error"
          >
            {{ formError }}
          </p>
          <div class="flex flex-wrap gap-2">
            <BtnPrimary
              type="submit"
              class="min-h-[44px] lg:min-h-0"
              :disabled="submitting"
              data-test="tm-channel-send"
            >
              {{ submitting ? t('settings.tmChannel.sending') : t('settings.tmChannel.send') }}
            </BtnPrimary>
            <BtnSecondary
              v-if="editing"
              type="button"
              class="min-h-[44px] lg:min-h-0"
              :disabled="submitting"
              data-test="tm-channel-cancel-change"
              @click="cancelChange"
            >
              {{ t('common.cancel') }}
            </BtnSecondary>
          </div>
        </form>
      </template>
    </div>

    <AppModal
      :show="confirmOpen"
      @close="confirmOpen = false"
    >
      <div
        role="dialog"
        aria-modal="true"
        :aria-labelledby="`tm-channel-confirm-${uid}`"
      >
        <p
          :id="`tm-channel-confirm-${uid}`"
          class="text-[15px] font-bold text-ink mb-2"
        >
          {{ t('settings.tmChannel.deactivate') }}
        </p>
        <p
          class="text-[14px] text-ink-2 leading-relaxed mb-5"
          data-test="tm-channel-confirm-body"
        >
          {{ t('settings.tmChannel.deactivateConfirm') }}
        </p>
        <div class="flex gap-2 justify-end">
          <BtnSecondary
            ref="cancelBtn"
            type="button"
            :disabled="deactivating"
            data-test="tm-channel-confirm-cancel"
            @click="confirmOpen = false"
          >
            {{ t('common.cancel') }}
          </BtnSecondary>
          <BtnPrimary
            type="button"
            :disabled="deactivating"
            data-test="tm-channel-confirm"
            @click="confirmDeactivate"
          >
            {{ t('settings.tmChannel.deactivate') }}
          </BtnPrimary>
        </div>
      </div>
    </AppModal>
  </section>
</template>
