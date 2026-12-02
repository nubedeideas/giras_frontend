<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ProviderSecretState } from '@/composables/useAdminPaymentProviders'

/**
 * Secreto de un procesador, de solo escritura: nunca recibe ni muestra el valor guardado, solo
 * `is_set`, `last4` y `source`. Emite `update:value` con lo escrito (o `null` para borrarlo) y
 * `reset` al cancelar o deshacer (el padre deja el secreto sin cambios: no se envía).
 */
const props = defineProps<{
  id: string
  label: string
  help?: string
  state: ProviderSecretState
  /** Borrador del padre: `undefined` sin cambios, `null` se borrará al guardar. */
  value?: string | null
}>()
const emit = defineEmits<{ 'update:value': [string | null]; reset: [] }>()

const { t } = useI18n()
const editing = ref(false)
const typed = ref('')

const statusText = computed(() => {
  if (!props.state.is_set) return t('admin.providers.secret.notSet')
  return props.state.last4
    ? t('admin.providers.secret.setLast4', { last4: props.state.last4 })
    : t('admin.providers.secret.set')
})

function close() {
  editing.value = false
  typed.value = ''
}

// Tras guardar (o con una vista nueva) llega un estado nuevo: se cierra el campo de edición.
watch(() => props.state, close)
// El padre descartó el borrador (`value` vuelve a `undefined`): lo escrito ya no se enviará.
watch(
  () => props.value,
  (next, prev) => {
    if (next === undefined && typeof prev === 'string') close()
  }
)

function startEditing() {
  editing.value = true
  typed.value = ''
}

function onInput(e: Event) {
  typed.value = (e.target as HTMLInputElement).value
  emit('update:value', typed.value)
}

function cancel() {
  editing.value = false
  typed.value = ''
  emit('reset')
}
</script>

<template>
  <div
    class="space-y-1.5"
    data-test="secret-field"
  >
    <label
      :for="id"
      class="block text-[13px] font-semibold text-ink"
    >{{ label }}</label>

    <div
      v-if="editing"
      class="flex flex-wrap items-center gap-2"
    >
      <input
        :id="id"
        type="password"
        autocomplete="new-password"
        spellcheck="false"
        :value="typed"
        class="flex-1 min-w-[200px] bg-bg-3 border border-line rounded-sm px-3 py-2 text-[14px] text-ink min-h-[44px] lg:min-h-0 outline-none focus-visible:ring-2 focus-visible:ring-olive"
        data-test="secret-input"
        @input="onInput"
      >
      <button
        type="button"
        class="px-3 py-2 min-h-[44px] lg:min-h-0 rounded-sm border border-line bg-glass text-[13px] text-ink-2 hover:bg-glass-hover cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
        data-test="secret-cancel"
        @click="cancel"
      >
        {{ t('admin.providers.secret.cancel') }}
      </button>
    </div>

    <div
      v-else-if="value === null"
      class="flex flex-wrap items-center gap-2"
    >
      <span
        class="text-[13px] text-failed-fg"
        data-test="secret-status"
      >{{ t('admin.providers.secret.willRemove') }}</span>
      <button
        type="button"
        class="px-3 py-2 min-h-[44px] lg:min-h-0 rounded-sm border border-line bg-glass text-[13px] text-ink-2 hover:bg-glass-hover cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
        data-test="secret-undo"
        @click="emit('reset')"
      >
        {{ t('admin.providers.secret.undo') }}
      </button>
    </div>

    <div
      v-else
      class="flex flex-wrap items-center gap-2"
    >
      <span
        :id="id"
        class="text-[14px] font-time tnum"
        :class="state.is_set ? 'text-ink' : 'text-ink-2'"
        data-test="secret-status"
      >{{ statusText }}</span>
      <span
        v-if="state.source === 'env'"
        class="text-[12px] text-ink-2 bg-glass border border-line rounded-full px-2 py-[2px]"
        data-test="secret-env"
      >{{ t('admin.providers.secret.fromEnv') }}</span>
      <button
        type="button"
        class="px-3 py-2 min-h-[44px] lg:min-h-0 rounded-sm border border-line bg-glass text-[13px] text-ink hover:bg-glass-hover cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
        data-test="secret-change"
        @click="startEditing"
      >
        {{ t('admin.providers.secret.change') }}
      </button>
      <button
        v-if="state.is_set && state.source === 'db'"
        type="button"
        class="px-3 py-2 min-h-[44px] lg:min-h-0 rounded-sm border border-line bg-glass text-[13px] text-ink-2 hover:text-failed-fg hover:bg-glass-hover cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
        data-test="secret-remove"
        @click="emit('update:value', null)"
      >
        {{ t('admin.providers.secret.remove') }}
      </button>
    </div>

    <p
      v-if="help"
      class="text-[12px] text-ink-2"
    >
      {{ help }}
    </p>
  </div>
</template>
