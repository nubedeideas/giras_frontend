<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { DateTime } from 'luxon'
import {
  WALLET_MODES,
  WALLET_PASS_UNAVAILABLE,
  useAdminWalletLink,
  type WalletLinkSetting,
} from '@/composables/useAdminWalletLink'
import type { WalletMode } from '@/composables/useCrewPortal'
import { apiErrorCodes } from '@/utils/notificationErrors'
import AdminState from '@/components/admin/AdminState.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'

/**
 * Tarjeta «Enlace de Wallet» del Panel Super Admin (plantillas v2, §4.5): qué abre `/w/<token>`.
 * `pass` va deshabilitado mientras el backend no tenga pases (`pass_available=false`).
 */
const { t, locale } = useI18n()
const api = useAdminWalletLink()

const setting = ref<WalletLinkSetting | null>(null)
const selected = ref<WalletMode>('agenda')
const loading = ref(false)
const loadError = ref('')
const saving = ref(false)
const saveError = ref('')
const saved = ref(false)

let request = 0

async function load() {
  const req = ++request
  loading.value = true
  loadError.value = ''
  try {
    const data = await api.get()
    if (req !== request) return
    apply(data)
  } catch {
    if (req !== request) return
    loadError.value = t('admin.walletLink.loadError')
  } finally {
    if (req === request) loading.value = false
  }
}

function apply(data: WalletLinkSetting) {
  setting.value = data
  selected.value = data.mode
}

function isDisabled(mode: WalletMode): boolean {
  return mode === 'pass' && !setting.value?.pass_available
}

const dirty = computed(() => !!setting.value && selected.value !== setting.value.mode)

async function save() {
  if (!dirty.value || saving.value) return
  saving.value = true
  saveError.value = ''
  saved.value = false
  request++
  try {
    apply(await api.update(selected.value))
    saved.value = true
  } catch (e) {
    // Nunca el código crudo ni el inglés de DRF: textos propios.
    saveError.value = apiErrorCodes(e).includes(WALLET_PASS_UNAVAILABLE)
      ? t('admin.walletLink.passUnavailable')
      : t('admin.walletLink.error')
  } finally {
    saving.value = false
  }
}

function select(mode: WalletMode) {
  if (isDisabled(mode) || saving.value) return
  selected.value = mode
  saved.value = false
  saveError.value = ''
}

const updatedLabel = computed(() => {
  const iso = setting.value?.updated_at
  if (!iso) return ''
  const dt = DateTime.fromISO(iso)
  if (!dt.isValid) return ''
  return t('admin.walletLink.updatedAt', {
    date: dt.setLocale(locale.value === 'en' ? 'en-GB' : 'es-ES').toFormat('d LLL yyyy · HH:mm'),
  })
})

onMounted(load)
</script>

<template>
  <section
    class="bg-bg-3 border border-line rounded-lg p-4"
    data-testid="wallet-link-card"
  >
    <h2 class="text-[16px] font-bold text-ink">
      {{ t('admin.walletLink.title') }}
    </h2>
    <p class="text-[14px] text-ink-2 mt-0.5 mb-3">
      {{ t('admin.walletLink.subtitle') }}
    </p>

    <AdminState
      :loading="loading && !setting"
      :error="setting ? '' : loadError"
      :skeleton-rows="2"
      @retry="load"
    >
      <template v-if="setting">
        <fieldset
          class="border-none p-0 m-0 space-y-1.5"
          :disabled="saving"
        >
          <legend class="sr-only">
            {{ t('admin.walletLink.title') }}
          </legend>
          <label
            v-for="mode in WALLET_MODES"
            :key="mode"
            class="flex items-start gap-2.5 min-h-[44px] px-3 py-2.5 rounded-sm border"
            :class="[
              selected === mode ? 'bg-glass-active border-line-acid' : 'bg-bg-2 border-line',
              isDisabled(mode) ? 'cursor-not-allowed' : 'cursor-pointer',
            ]"
            :data-testid="`wallet-mode-${mode}`"
          >
            <input
              type="radio"
              name="wallet-link-mode"
              class="mt-1 accent-[var(--olive)]"
              :value="mode"
              :checked="selected === mode"
              :disabled="isDisabled(mode)"
              @change="select(mode)"
            >
            <span class="min-w-0">
              <span
                class="block text-[15px]"
                :class="isDisabled(mode) ? 'text-ink-2' : 'text-ink'"
              >{{ t(`admin.walletLink.${mode}`) }}</span>
              <span
                v-if="isDisabled(mode)"
                class="block text-[13px] text-ink-2"
                data-testid="wallet-pass-unavailable"
              >{{ t('admin.walletLink.passUnavailable') }}</span>
            </span>
          </label>
        </fieldset>

        <div class="flex flex-wrap items-center gap-3 mt-3">
          <BtnPrimary
            type="button"
            :disabled="!dirty || saving"
            class="disabled:opacity-50 disabled:cursor-not-allowed"
            data-testid="wallet-link-save"
            @click="save"
          >
            {{ saving ? t('admin.walletLink.saving') : t('admin.walletLink.save') }}
          </BtnPrimary>
          <span
            v-if="saved"
            class="text-[14px] text-olive font-semibold"
            role="status"
            data-testid="wallet-link-saved"
          >{{ t('admin.walletLink.saved') }}</span>
          <span
            v-else-if="updatedLabel"
            class="text-[13px] text-ink-2"
          >{{ updatedLabel }}</span>
        </div>
        <p
          v-if="saveError"
          class="mt-2 text-[14px] text-failed-fg"
          role="alert"
          data-testid="wallet-link-error"
        >
          {{ saveError }}
        </p>
      </template>
    </AdminState>
  </section>
</template>
