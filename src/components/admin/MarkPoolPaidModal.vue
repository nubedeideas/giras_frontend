<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppModal from '@/components/ui/AppModal.vue'
import { useAdminCustomPools, type CustomPool } from '@/composables/useAdminCustomPools'
import { customPoolErrorMessage } from '@/utils/customPoolErrors'

/**
 * Activar un periodo Custom cobrado fuera de la plataforma (transferencia, P4): nota obligatoria,
 * sin factura de Giras. El periodo empieza ahora (o al acabar el vigente) y dura 12 meses.
 */
const props = defineProps<{ show: boolean; pool: CustomPool | null }>()
const emit = defineEmits<{ close: []; activated: [pool: CustomPool] }>()

const { t } = useI18n()
const api = useAdminCustomPools()

const note = ref('')
const saving = ref(false)
const error = ref('')

watch(
  () => props.show,
  (show) => {
    if (!show) return
    note.value = ''
    error.value = ''
  },
  { immediate: true }
)

const canSubmit = computed(() => !saving.value && note.value.trim().length > 0)

async function submit() {
  if (!props.pool || !canSubmit.value) return
  saving.value = true
  error.value = ''
  try {
    const pool = await api.activate(props.pool.uuid, note.value.trim())
    emit('activated', pool)
    emit('close')
  } catch (e) {
    error.value = customPoolErrorMessage(e, t, t('admin.common.saveError'), { fieldMessage: true })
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
    <p class="text-base font-bold text-ink tracking-[-0.2px] mb-1">
      {{ t('admin.pools.markPaid.title') }}
    </p>
    <p class="text-[13px] text-ink-2 mb-4">
      {{ pool?.user_email }}
    </p>
    <div class="space-y-3">
      <p class="text-[14px] text-ink-2">
        {{ t('admin.pools.markPaid.help') }}
      </p>
      <div>
        <label
          for="mark-paid-note"
          class="block text-[12px] font-semibold text-ink-2 tracking-[0.5px] uppercase mb-1"
        >{{ t('admin.pools.markPaid.note') }}</label>
        <input
          id="mark-paid-note"
          v-model="note"
          maxlength="255"
          class="w-full bg-bg-3 border border-line rounded-lg px-3 py-2 min-h-[44px] lg:min-h-0 text-[14px] text-ink outline-none focus:border-olive"
          data-test="mark-paid-note"
        >
      </div>
      <p
        v-if="error"
        class="text-[13px] text-failed-fg"
        data-test="mark-paid-error"
      >
        {{ error }}
      </p>
      <div class="flex justify-end gap-2 pt-1">
        <button
          type="button"
          class="px-3.5 py-[7px] min-h-[44px] lg:min-h-0 rounded-sm text-[13px] font-medium bg-glass border border-line text-ink-2 hover:bg-glass-hover cursor-pointer"
          @click="emit('close')"
        >
          {{ t('admin.common.cancel') }}
        </button>
        <button
          type="button"
          class="px-3.5 py-[7px] min-h-[44px] lg:min-h-0 rounded-sm text-[13px] font-bold bg-acid text-ink cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
          :disabled="!canSubmit"
          data-test="mark-paid-submit"
          @click="submit"
        >
          {{ saving ? t('admin.common.saving') : t('admin.pools.actions.markPaid') }}
        </button>
      </div>
    </div>
  </AppModal>
</template>
