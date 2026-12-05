<script setup lang="ts">
import { computed } from 'vue'
import { Translation as I18nT, useI18n } from 'vue-i18n'
import { DateTime } from 'luxon'

/** «Registro desde el 5 dic 2026» con la fecha (UTC) en `font-time tnum`. */
const props = defineProps<{ keypath: string; date: string }>()

const { locale } = useI18n()

const formatted = computed(() => {
  const d = DateTime.fromISO(props.date, { zone: 'utc' })
  return d.isValid ? d.setLocale(locale.value).toFormat('d LLL yyyy') : props.date
})
</script>

<template>
  <I18nT
    :keypath="keypath"
    tag="p"
    class="text-[12px] text-ink-3"
    data-testid="tracking-since"
  >
    <template #date>
      <span class="font-time tnum">{{ formatted }}</span>
    </template>
  </I18nT>
</template>
