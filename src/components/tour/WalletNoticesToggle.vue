<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useTours } from '@/composables/useTours'
import { ApiError } from '@/utils/apiClient'

/**
 * Interruptor «Avisos en Wallet» de la gira (spec W5 §4.3 a). PATCH optimista de
 * `wallet_notices_enabled`: si falla, revierte; si al volver ya es otra gira, descarta la
 * respuesta. Con el flag global apagado (400 `wallet_passes_disabled`) emite `unavailable`.
 */
const props = defineProps<{ tourUuid: string; enabled: boolean; available: boolean }>()
const emit = defineEmits<{ 'update:enabled': [value: boolean]; unavailable: [] }>()

const { t } = useI18n()
const toursApi = useTours()

const value = ref(props.enabled)
const saving = ref(false)
const error = ref('')

watch(
  () => props.enabled,
  (v) => (value.value = v)
)
watch(
  () => props.tourUuid,
  () => {
    value.value = props.enabled
    saving.value = false
    error.value = ''
  }
)

function isUnavailable(e: unknown): boolean {
  if (!(e instanceof ApiError) || e.status !== 400 || !e.fieldErrors) return false
  const field = (e.fieldErrors as Record<string, unknown>).wallet_notices_enabled
  const list = Array.isArray(field) ? field : [field]
  return list.includes('wallet_passes_disabled')
}

async function toggle() {
  if (saving.value) return
  const tourUuid = props.tourUuid
  const prev = value.value
  const next = !prev
  value.value = next
  saving.value = true
  error.value = ''
  try {
    const updated = await toursApi.updateTour(tourUuid, { wallet_notices_enabled: next })
    if (tourUuid !== props.tourUuid) return
    const saved = updated.wallet_notices_enabled === true
    value.value = saved
    emit('update:enabled', saved)
  } catch (e) {
    if (tourUuid !== props.tourUuid) return
    value.value = prev
    if (isUnavailable(e)) {
      error.value = t('tourHub.crew.wallet.errors.unavailable')
      emit('unavailable')
    } else {
      error.value = t('tourHub.crew.wallet.errors.save')
    }
  } finally {
    if (tourUuid === props.tourUuid) saving.value = false
  }
}
</script>

<template>
  <div
    data-testid="wallet-notices"
    class="bg-bg-3 border border-line rounded-lg shadow-[0_1px_3px_var(--shadow-sm)] p-5 mb-4"
  >
    <p class="text-[11px] font-bold text-ink-2 tracking-[1px] uppercase mb-3">
      {{ t('tourHub.crew.wallet.title') }}
    </p>
    <button
      type="button"
      role="switch"
      data-testid="wallet-notices-toggle"
      :aria-checked="value"
      :disabled="saving || !available"
      class="flex items-center gap-2.5 bg-transparent border-none p-0 cursor-pointer text-left min-h-[44px] lg:min-h-0 disabled:opacity-60"
      @click="toggle"
    >
      <span
        class="relative w-7 h-4 rounded-full flex-shrink-0 border transition-colors"
        :class="value ? 'bg-acid border-line-acid' : 'bg-glass-2 border-line'"
      >
        <span
          class="absolute top-[1px] w-3 h-3 rounded-full transition-all"
          :class="value ? 'left-[13px] bg-bg' : 'left-[1px] bg-ink-3'"
        />
      </span>
      <span class="text-[14px] text-ink-2">{{ t('tourHub.crew.wallet.toggle') }}</span>
    </button>
    <p class="text-[12px] text-ink-2 leading-relaxed mt-3">
      {{ t('tourHub.crew.wallet.help') }}
    </p>
    <p class="text-[12px] text-ink-2 leading-relaxed mt-1">
      {{ t('tourHub.crew.wallet.androidNote') }}
    </p>
    <p
      v-if="error"
      data-testid="wallet-notices-error"
      class="text-[12px] text-failed-fg mt-2"
    >
      {{ error }}
    </p>
  </div>
</template>
