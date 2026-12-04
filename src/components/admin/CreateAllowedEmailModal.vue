<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ref, watch } from 'vue'
import AppModal from '@/components/ui/AppModal.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import { useAdminAllowlist } from '@/composables/useAdminAllowlist'

const { t } = useI18n()
const props = defineProps<{ show: boolean }>()
const emit = defineEmits<{ close: []; created: [] }>()

const api = useAdminAllowlist()
const email = ref('')
const notes = ref('')
const saving = ref(false)
const error = ref('')

watch(
  () => props.show,
  (v) => {
    if (v) {
      email.value = ''
      notes.value = ''
      error.value = ''
    }
  },
)

async function submit() {
  if (!email.value.trim()) return
  saving.value = true
  error.value = ''
  try {
    await api.create({ email: email.value.trim(), notes: notes.value.trim() || undefined })
    emit('created')
    emit('close')
  } catch (e) {
    error.value = e instanceof Error ? e.message : t('admin.invite.error')
  } finally {
    saving.value = false
  }
}

const inputClass =
  'w-full bg-bg-3 border border-line rounded-sm px-3 py-2 min-h-[44px] lg:min-h-0 text-[14px] text-ink outline-none transition-colors focus-visible:border-olive focus-visible:ring-2 focus-visible:ring-olive'
const labelClass = 'block text-[12px] font-semibold text-ink-2 tracking-[0.5px] uppercase mb-1'
</script>

<template>
  <AppModal
    :show="show"
    @close="emit('close')"
  >
    <p class="text-base font-bold text-ink tracking-[-0.2px] mb-4">
      {{ t('admin.invite.title') }}
    </p>

    <div class="space-y-3">
      <div>
        <label :class="labelClass">{{ t('admin.invite.email') }} *</label>
        <input
          v-model="email"
          type="email"
          :class="inputClass"
          :placeholder="t('admin.invite.emailPlaceholder')"
        >
      </div>
      <div>
        <label :class="labelClass">{{ t('admin.invite.notes') }}</label>
        <textarea
          v-model="notes"
          class="resize-y"
          :class="inputClass"
          rows="2"
          :placeholder="t('admin.invite.notesPlaceholder')"
        />
      </div>

      <p
        v-if="error"
        class="text-[13px] text-failed-fg"
      >
        {{ error }}
      </p>

      <div class="flex justify-end gap-2 pt-1">
        <BtnSecondary
          small
          type="button"
          @click="emit('close')"
        >
          {{ t('admin.common.cancel') }}
        </BtnSecondary>
        <BtnPrimary
          small
          type="button"
          class="disabled:opacity-50 disabled:cursor-not-allowed"
          :disabled="saving || !email.trim()"
          @click="submit"
        >
          {{ saving ? t('admin.invite.inviting') : t('admin.invite.submit') }}
        </BtnPrimary>
      </div>
    </div>
  </AppModal>
</template>
