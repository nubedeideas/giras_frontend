<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue'
import { Translation as I18nT, useI18n } from 'vue-i18n'
import { DateTime } from 'luxon'
import AppModal from '@/components/ui/AppModal.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import SecretField from '@/components/admin/SecretField.vue'
import {
  useAdminPaymentProviders,
  type ProviderList,
  type ProviderMode,
  type ProviderUpdate,
  type ProviderView,
} from '@/composables/useAdminPaymentProviders'
import {
  PROVIDER_FIELDS,
  providerFieldLabel,
  providerTestMessage,
} from '@/utils/paymentProviders'
import { providerErrorMessage } from '@/utils/paymentProviderErrors'
import { copyText } from '@/utils/clipboard'

/**
 * Tarjeta de un procesador de pago (spec 2026-12-02 pagos, §4.2): activación exclusiva con
 * confirmación, modo prueba/real, parámetros (los secretos de solo escritura), prueba de conexión
 * y URLs a registrar en la pasarela. Emite `changed` con la lista completa (tras activar) o con la
 * vista del procesador (tras guardar o probar).
 */
const props = defineProps<{ provider: ProviderView }>()
const emit = defineEmits<{ changed: [ProviderList | ProviderView] }>()

const { t, locale } = useI18n()
const api = useAdminPaymentProviders()

const code = computed(() => props.provider.provider)
const fields = computed(() => PROVIDER_FIELDS[code.value])
/** Cobry no tiene modo prueba: el selector no se muestra (el modo es solo informativo). */
const hasModes = computed(() => code.value !== 'cobry')

// ── Borradores ────────────────────────────────────────────────────────────────
const draftMode = ref<ProviderMode>(props.provider.mode)
const draftSettings = ref<Record<string, string>>({})
/** Solo los secretos tocados: `null` = borrar; los ausentes no se envían. */
const draftSecrets = ref<Record<string, string | null>>({})

function originalSetting(view: ProviderView, name: string): string {
  return view.settings[name] ?? ''
}

function resetDrafts() {
  draftMode.value = props.provider.mode
  draftSettings.value = Object.fromEntries(
    fields.value.settings.map((name) => [name, originalSetting(props.provider, name)])
  )
  draftSecrets.value = {}
}
resetDrafts()

// Una vista nueva (tras probar o activar otro) no pisa los parámetros que el admin está
// editando. Los secretos a medio escribir sí se descartan: `SecretField` cierra la edición con el
// estado nuevo y un secreto que ya no se ve no puede enviarse en el siguiente «Guardar».
watch(
  () => props.provider,
  (next, prev) => {
    draftSecrets.value = {}
    if (draftMode.value === prev.mode) draftMode.value = next.mode
    for (const name of fields.value.settings) {
      if (draftSettings.value[name] === originalSetting(prev, name)) {
        draftSettings.value[name] = originalSetting(next, name)
      }
    }
  }
)

const body = computed<ProviderUpdate>(() => {
  const b: ProviderUpdate = {}
  if (hasModes.value && draftMode.value !== props.provider.mode) b.mode = draftMode.value
  const settings: Record<string, string | null> = {}
  for (const name of fields.value.settings) {
    const value = (draftSettings.value[name] ?? '').trim()
    if (value === originalSetting(props.provider, name).trim()) continue
    settings[name] = value === '' ? null : value
  }
  if (Object.keys(settings).length) b.settings = settings
  const secrets: Record<string, string | null> = {}
  for (const [name, value] of Object.entries(draftSecrets.value)) {
    if (value === null) secrets[name] = null
    else if (value.trim() !== '') secrets[name] = value
  }
  if (Object.keys(secrets).length) b.secrets = secrets
  return b
})
const dirty = computed(() => Object.keys(body.value).length > 0)

function setSecret(name: string, value: string | null) {
  draftSecrets.value = { ...draftSecrets.value, [name]: value }
}

function resetSecret(name: string) {
  const next = { ...draftSecrets.value }
  delete next[name]
  draftSecrets.value = next
}

// ── Guardar ───────────────────────────────────────────────────────────────────
const saving = ref(false)
const saveError = ref('')
const saved = ref(false)

async function save() {
  if (!dirty.value || saving.value) return
  saving.value = true
  saveError.value = ''
  saved.value = false
  try {
    const view = await api.update(code.value, body.value)
    emit('changed', view)
    // El padre sustituye la vista; los borradores se recalculan desde la nueva.
    draftSecrets.value = {}
    draftMode.value = view.mode
    draftSettings.value = Object.fromEntries(
      fields.value.settings.map((name) => [name, originalSetting(view, name)])
    )
    saved.value = true
  } catch (e) {
    saveError.value = providerErrorMessage(e, t, code.value, t('admin.common.saveError'))
  } finally {
    saving.value = false
  }
}

// ── Probar conexión ───────────────────────────────────────────────────────────
const testing = ref(false)
const testError = ref('')

async function runTest() {
  if (testing.value) return
  testing.value = true
  testError.value = ''
  try {
    const result = await api.test(code.value)
    emit('changed', result.provider)
  } catch (e) {
    testError.value = providerErrorMessage(e, t, code.value, t('admin.providers.testFailed'))
  } finally {
    testing.value = false
  }
}

const testBadge = computed(() => {
  const ok = props.provider.last_test_ok
  if (ok === true) return { status: 'sent' as const, label: t('admin.providers.testOk') }
  if (ok === false) return { status: 'failed' as const, label: t('admin.providers.testFailed') }
  return { status: 'off' as const, label: t('admin.providers.notTested') }
})

/**
 * `last_test_message` solo si es uno de los textos conocidos del backend (traducido); cualquier
 * otro (mensajes de la pasarela, sin traducir) se sustituye por el resultado genérico.
 */
const testMessage = computed(() => {
  const p = props.provider
  if (!p.last_test_message || p.last_test_ok === null) return ''
  return (
    providerTestMessage(p.last_test_message, t) ??
    (p.last_test_ok ? t('admin.providers.testOk') : t('admin.providers.testFailed'))
  )
})

function formatDateTime(iso: string | null): string {
  if (!iso) return ''
  return DateTime.fromISO(iso).setLocale(locale.value).toLocaleString(DateTime.DATETIME_MED)
}

// ── Activar y confirmaciones ──────────────────────────────────────────────────
const confirming = ref<'activate' | 'mode' | null>(null)
const activating = ref(false)
const activateError = ref('')

function askActivate() {
  if (props.provider.is_active) return
  activateError.value = ''
  confirming.value = 'activate'
}

function askSave() {
  if (!dirty.value) return
  if (props.provider.is_active && body.value.mode) confirming.value = 'mode'
  else void save()
}

async function confirm() {
  const kind = confirming.value
  confirming.value = null
  if (kind === 'mode') return save()
  if (kind !== 'activate') return
  activating.value = true
  activateError.value = ''
  try {
    const list = await api.activate(code.value)
    emit('changed', list)
  } catch (e) {
    activateError.value = providerErrorMessage(e, t, code.value, t('admin.providers.activateError'))
  } finally {
    activating.value = false
  }
}

const modeLabel = (mode: ProviderMode) =>
  mode === 'test' && code.value === 'viva_wallet'
    ? t('admin.providers.mode.testViva')
    : t(`admin.providers.mode.${mode}`)

// ── Copiar URLs ───────────────────────────────────────────────────────────────
const copied = ref<string | null>(null)
const copyError = ref(false)
let copyTimer: ReturnType<typeof setTimeout> | null = null

async function copy(key: string, url: string) {
  copyError.value = false
  try {
    await copyText(url)
    copied.value = key
    if (copyTimer) clearTimeout(copyTimer)
    copyTimer = setTimeout(() => {
      copied.value = null
    }, 2000)
  } catch {
    copyError.value = true
  }
}

onUnmounted(() => {
  if (copyTimer) clearTimeout(copyTimer)
})

const urls = computed(() => {
  const list = [{ key: 'webhook', label: t('admin.providers.webhook.url'), url: props.provider.webhook_url }]
  const ret = props.provider.return_urls
  if (ret) {
    list.push({ key: 'success', label: t('admin.providers.returnUrls.success'), url: ret.success })
    list.push({ key: 'failure', label: t('admin.providers.returnUrls.failure'), url: ret.failure })
  }
  return list
})

const missingText = computed(() =>
  props.provider.missing.map((name) => providerFieldLabel(name, t, code.value)).join(', ')
)
</script>

<template>
  <section
    class="bg-bg-3 border border-line rounded-lg p-4 space-y-4"
    :data-test="`provider-card-${provider.provider}`"
  >
    <!-- Cabecera -->
    <div class="flex flex-wrap items-center gap-2">
      <h3 class="text-[16px] font-bold text-ink mr-auto">
        {{ provider.label }}
      </h3>
      <StatusBadge
        :status="provider.is_active ? 'sent' : 'off'"
        :label="provider.is_active ? t('admin.providers.active') : t('admin.providers.inactive')"
        size="sm"
        data-test="provider-active-badge"
      />
      <StatusBadge
        v-if="provider.mode === 'test'"
        status="pending"
        :label="t('admin.providers.testBadge')"
        size="sm"
        data-test="provider-test-badge"
      />
    </div>

    <!-- Activo -->
    <div class="flex flex-wrap items-center gap-3">
      <button
        type="button"
        role="switch"
        :aria-checked="provider.is_active"
        :aria-label="t('admin.providers.activeSwitch')"
        :title="provider.is_active ? t('admin.providers.activeSwitchHint') : undefined"
        :disabled="provider.is_active || activating"
        class="relative inline-flex items-center min-h-[44px] lg:min-h-0 px-1 cursor-pointer disabled:cursor-not-allowed border-none bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive rounded-full"
        data-test="provider-activate"
        @click="askActivate"
      >
        <span
          class="w-10 h-6 rounded-full border transition-colors flex items-center px-0.5"
          :class="provider.is_active ? 'bg-acid border-olive justify-end' : 'bg-bg-4 border-line-2 justify-start'"
        >
          <span class="w-4 h-4 rounded-full bg-bg-3 border border-line-2" />
        </span>
      </button>
      <span class="text-[14px] text-ink">{{ t('admin.providers.activeSwitch') }}</span>
      <span
        v-if="provider.is_active"
        class="text-[12px] text-ink-2"
      >{{ t('admin.providers.activeSwitchHint') }}</span>
    </div>
    <p
      v-if="activateError"
      class="text-[13px] text-failed-fg"
      role="alert"
      data-test="provider-activate-error"
    >
      {{ activateError }}
    </p>

    <p
      v-if="provider.secrets_unreadable"
      class="bg-failed-bg text-failed-fg rounded-sm px-3 py-2 text-[13px]"
      role="alert"
      data-test="provider-secrets-unreadable"
    >
      {{ t('admin.providers.secretsUnreadable') }}
    </p>

    <div class="text-[13px] text-ink-2 space-y-0.5">
      <p
        v-if="!provider.configured"
        data-test="provider-missing"
      >
        {{ t('admin.providers.missing', { fields: missingText }) }}
      </p>
      <p>
        {{
          provider.supported_currencies
            ? t('admin.providers.currencies', { list: provider.supported_currencies.join(', ') })
            : t('admin.providers.currenciesAny')
        }}
      </p>
    </div>

    <!-- Modo -->
    <div
      v-if="hasModes"
      class="space-y-1.5"
    >
      <p class="text-[13px] font-semibold text-ink">
        {{ t('admin.providers.mode.label') }}
      </p>
      <div
        class="inline-flex gap-1"
        role="group"
        :aria-label="t('admin.providers.mode.label')"
      >
        <button
          v-for="m in (['test', 'live'] as const)"
          :key="m"
          type="button"
          class="px-3 py-2 min-h-[44px] lg:min-h-0 rounded-sm border text-[13px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
          :class="draftMode === m ? 'bg-glass-active border-olive text-ink font-semibold' : 'bg-glass border-line text-ink-2 font-medium hover:bg-glass-hover'"
          :aria-pressed="draftMode === m"
          :data-test="`provider-mode-${m}`"
          @click="draftMode = m"
        >
          {{ modeLabel(m) }}
        </button>
      </div>
    </div>

    <!-- Parámetros -->
    <form
      class="space-y-3"
      autocomplete="off"
      @submit.prevent="askSave"
    >
      <div
        v-for="name in fields.settings"
        :key="name"
        class="space-y-1.5"
      >
        <label
          :for="`${provider.provider}-${name}`"
          class="block text-[13px] font-semibold text-ink"
        >{{ t(`admin.providers.fields.${provider.provider}.${name}`) }}</label>
        <input
          :id="`${provider.provider}-${name}`"
          v-model="draftSettings[name]"
          type="text"
          spellcheck="false"
          class="w-full bg-bg-3 border border-line rounded-sm px-3 py-2 text-[14px] text-ink min-h-[44px] lg:min-h-0 outline-none focus-visible:ring-2 focus-visible:ring-olive"
          :data-test="`setting-${name}`"
        >
        <p class="text-[12px] text-ink-2">
          {{ t(`admin.providers.help.${provider.provider}.${name}`) }}
          <span v-if="provider.settings_source[name] === 'env'">· {{ t('admin.providers.secret.fromEnv') }}</span>
        </p>
      </div>

      <SecretField
        v-for="name in fields.secrets"
        :id="`${provider.provider}-${name}`"
        :key="name"
        :label="t(`admin.providers.fields.${provider.provider}.${name}`)"
        :help="t(`admin.providers.help.${provider.provider}.${name}`)"
        :state="provider.secrets[name] ?? { is_set: false, last4: null, source: 'none' }"
        :value="draftSecrets[name]"
        :data-test="`secret-${name}`"
        @update:value="setSecret(name, $event)"
        @reset="resetSecret(name)"
      />

      <div class="flex flex-wrap items-center gap-3">
        <BtnPrimary
          type="submit"
          small
          :disabled="!dirty || saving"
          class="disabled:opacity-50 disabled:cursor-not-allowed"
          data-test="provider-save"
        >
          {{ saving ? t('admin.providers.saving') : t('admin.providers.save') }}
        </BtnPrimary>
        <span
          v-if="saved && !dirty"
          class="text-[13px] text-ink-2"
          role="status"
        >{{ t('admin.providers.saved') }}</span>
      </div>
      <p
        v-if="saveError"
        class="text-[13px] text-failed-fg"
        role="alert"
        data-test="provider-save-error"
      >
        {{ saveError }}
      </p>
    </form>

    <!-- Prueba de conexión -->
    <div class="border-t border-line pt-3 space-y-2">
      <template v-if="provider.supports_connection_test">
        <div class="flex flex-wrap items-center gap-2">
          <BtnSecondary
            type="button"
            small
            :disabled="testing || dirty"
            class="disabled:opacity-50 disabled:cursor-not-allowed"
            data-test="provider-test"
            @click="runTest"
          >
            {{ testing ? t('admin.providers.testing') : t('admin.providers.test') }}
          </BtnSecondary>
          <StatusBadge
            :status="testBadge.status"
            :label="testBadge.label"
            size="sm"
            data-test="provider-test-result"
          />
          <I18nT
            v-if="provider.last_tested_at"
            keypath="admin.providers.lastTest"
            tag="span"
            class="text-[12px] text-ink-2"
          >
            <template #date>
              <span class="font-time tnum">{{ formatDateTime(provider.last_tested_at) }}</span>
            </template>
          </I18nT>
        </div>
        <p
          v-if="dirty"
          class="text-[12px] text-ink-2"
        >
          {{ t('admin.providers.saveBeforeTest') }}
        </p>
        <p
          v-if="testMessage"
          class="text-[13px] text-ink-2"
          data-test="provider-test-message"
        >
          {{ testMessage }}
        </p>
        <p
          v-if="testError"
          class="text-[13px] text-failed-fg"
          role="alert"
          data-test="provider-test-error"
        >
          {{ testError }}
        </p>
      </template>
      <p
        v-else
        class="text-[13px] text-ink-2"
        data-test="provider-test-unavailable"
      >
        {{ t('admin.providers.testUnavailable') }}
      </p>
    </div>

    <!-- Webhook y URLs -->
    <div class="border-t border-line pt-3 space-y-2">
      <p class="text-[11px] font-bold text-ink-2 tracking-[1px] uppercase">
        {{ t('admin.providers.webhook.title') }}
      </p>
      <div
        v-for="u in urls"
        :key="u.key"
        class="space-y-1"
      >
        <p class="text-[13px] font-semibold text-ink">
          {{ u.label }}
        </p>
        <div class="flex items-center gap-2">
          <code
            class="flex-1 min-w-0 truncate bg-glass border border-line rounded-sm px-2.5 py-2 text-[13px] text-ink"
            :data-test="`url-${u.key}`"
          >{{ u.url }}</code>
          <button
            type="button"
            class="flex-shrink-0 px-3 py-2 min-h-[44px] lg:min-h-0 rounded-sm border border-line bg-glass text-[13px] text-ink hover:bg-glass-hover cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
            :data-test="`copy-${u.key}`"
            @click="copy(u.key, u.url)"
          >
            {{ copied === u.key ? t('admin.providers.webhook.copied') : t('admin.providers.webhook.copy') }}
          </button>
        </div>
      </div>
      <p
        v-if="copyError"
        class="text-[13px] text-failed-fg"
        role="alert"
      >
        {{ t('admin.providers.webhook.copyError') }}
      </p>
      <p
        v-if="provider.return_urls"
        class="text-[12px] text-ink-2"
      >
        {{ t('admin.providers.returnUrls.help', { code: provider.settings.source_code || '—' }) }}
      </p>

      <template v-if="provider.webhook_events.length">
        <p class="text-[13px] font-semibold text-ink pt-1">
          {{ t('admin.providers.webhook.events') }}
        </p>
        <ul class="list-disc pl-5 text-[13px] text-ink-2 space-y-0.5">
          <li
            v-for="ev in provider.webhook_events"
            :key="ev"
            class="font-time"
          >
            {{ ev }}
          </li>
        </ul>
      </template>
      <p
        v-if="provider.provider === 'stripe'"
        class="text-[12px] text-ink-2"
      >
        {{ t('admin.providers.webhook.stripeHelp') }}
      </p>
      <template v-else-if="provider.provider === 'viva_wallet'">
        <p class="text-[12px] text-ink-2">
          {{ t('admin.providers.webhook.vivaHelp') }}
        </p>
        <p class="text-[12px] text-ink-2">
          {{ t('admin.providers.webhook.vivaVerify') }}
        </p>
      </template>
      <p
        v-else
        class="text-[12px] text-ink-2"
      >
        {{ t('admin.providers.webhook.cobryHelp') }}
      </p>
    </div>

    <AppModal
      :show="confirming !== null"
      @close="confirming = null"
    >
      <p class="text-base font-bold text-ink tracking-[-0.2px] mb-2">
        {{ confirming === 'mode' ? t('admin.providers.confirmModeTitle') : t('admin.providers.confirmActivate.title') }}
      </p>
      <template v-if="confirming === 'activate'">
        <p class="text-[14px] text-ink-2 mb-2">
          {{ t('admin.providers.confirmActivate.body', { provider: provider.label }) }}
        </p>
        <p
          v-if="provider.mode === 'live'"
          class="text-[14px] font-semibold text-ink mb-2"
          data-test="confirm-live"
        >
          {{ t('admin.providers.confirmActivate.bodyLive', { provider: provider.label }) }}
        </p>
        <p
          v-else
          class="text-[14px] text-ink-2 mb-2"
          data-test="confirm-test"
        >
          {{ t('admin.providers.confirmActivate.bodyTest') }}
        </p>
      </template>
      <p
        v-else
        class="text-[14px] text-ink-2 mb-2"
      >
        {{ t('admin.providers.confirmMode', { mode: modeLabel(draftMode) }) }}
      </p>
      <div class="flex justify-end gap-2 pt-2">
        <BtnSecondary
          type="button"
          small
          @click="confirming = null"
        >
          {{ t('admin.common.cancel') }}
        </BtnSecondary>
        <BtnPrimary
          type="button"
          small
          data-test="confirm-ok"
          @click="confirm"
        >
          {{ t('admin.common.confirm') }}
        </BtnPrimary>
      </div>
    </AppModal>
  </section>
</template>
