<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { DayContact } from '@/composables/useDaySheet'

defineProps<{ contacts: DayContact[]; emptyText?: string }>()
const { t } = useI18n()
</script>

<template>
  <div>
    <p
      v-if="!contacts.length"
      data-testid="day-contacts-empty"
      class="text-[15px] text-ink-2 bg-bg-3 border border-line rounded p-4"
    >
      {{ emptyText || t('daySheet.contacts.empty') }}
    </p>
    <ul
      v-else
      class="space-y-2 list-none m-0 p-0"
    >
      <li
        v-for="(c, i) in contacts"
        :key="`${c.display_name}-${i}`"
        data-testid="day-contact"
        class="bg-bg-3 border border-line rounded p-3 flex items-center gap-3"
      >
        <div class="flex-1 min-w-0">
          <p class="text-[15px] font-semibold text-ink break-words">
            {{ c.display_name }}
          </p>
          <p
            v-if="c.role_label"
            class="text-[13px] text-ink-2 break-words"
          >
            {{ c.role_label }}
          </p>
          <p
            v-if="c.activity_titles.length"
            class="text-[13px] text-ink-2 break-words"
          >
            {{ c.activity_titles.join(' · ') }}
          </p>
          <p class="font-time tnum text-[13px] text-ink-2 mt-0.5 whitespace-nowrap">
            {{ c.phone_display }}
          </p>
        </div>
        <a
          v-if="c.whatsapp_url"
          data-testid="day-contact-whatsapp"
          :href="c.whatsapp_url"
          target="_blank"
          rel="noopener noreferrer"
          :aria-label="t('daySheet.contacts.whatsappAria', { name: c.display_name })"
          class="flex-shrink-0 inline-flex items-center justify-center gap-1.5 min-h-[44px] px-4 rounded-sm bg-wa-green text-on-night text-[14px] font-bold no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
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
            aria-hidden="true"
          ><path d="M21 11.5a8.4 8.4 0 0 1-12.3 7.4L3 21l2.1-5.6A8.4 8.4 0 1 1 21 11.5z" /></svg>
          {{ t('daySheet.contacts.whatsapp') }}
        </a>
        <a
          v-else
          data-testid="day-contact-call"
          :href="c.tel_url"
          :aria-label="t('daySheet.contacts.callAria', { name: c.display_name })"
          class="flex-shrink-0 inline-flex items-center justify-center min-h-[44px] px-4 rounded-sm bg-bg-3 text-ink border border-line-2 text-[14px] font-medium no-underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
        >
          {{ t('daySheet.contacts.call') }}
        </a>
      </li>
    </ul>
  </div>
</template>
