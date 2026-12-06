<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { GooglePhone } from '@/composables/useGoogleContactsImport'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import { phoneStatusBadge } from '@/utils/statusBadge'

/**
 * Elige el teléfono que recibe los avisos de un contacto de Google con varios teléfonos
 * (spec 2026-12-06, §4.2). Lo usan `ImportContactsModal` y `OnbCrewStep`.
 */
defineProps<{ phones: GooglePhone[]; modelValue: string; name: string }>()
const emit = defineEmits<{ 'update:modelValue': [string] }>()
const { t } = useI18n()

const PHONE_LABEL_KEYS: Record<string, string> = {
  mobile: 'contacts.phones.labels.mobile',
  work: 'contacts.phones.labels.work',
  home: 'contacts.phones.labels.home',
  fax: 'contacts.phones.labels.fax',
  other: 'contacts.phones.labels.other',
}
</script>

<template>
  <fieldset
    class="border-none p-0 m-0"
    data-test="google-phone-picker"
  >
    <legend class="text-[12px] font-semibold text-ink-2 mb-1">
      {{ t('contacts.googleImport.pickPrimary') }}
    </legend>
    <label
      v-for="p in phones"
      :key="p.phone"
      class="flex items-center gap-2 min-h-[44px] lg:min-h-[32px] px-1.5 rounded-sm cursor-pointer hover:bg-glass"
      data-test="google-phone-option"
    >
      <input
        type="radio"
        class="accent-olive w-4 h-4 flex-shrink-0 cursor-pointer"
        :name="name"
        :value="p.phone"
        :checked="p.phone === modelValue"
        @change="emit('update:modelValue', p.phone)"
      >
      <span class="text-[13px] text-ink truncate">{{ p.phone }}</span>
      <span
        v-if="PHONE_LABEL_KEYS[p.label]"
        class="text-[12px] text-ink-2 flex-shrink-0"
      >{{ t(PHONE_LABEL_KEYS[p.label]) }}</span>
      <StatusBadge
        class="ml-auto flex-shrink-0"
        size="sm"
        :status="phoneStatusBadge(p.status)"
        :label="t(`contacts.phones.status.${p.status}`)"
      />
    </label>
  </fieldset>
</template>
