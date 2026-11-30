<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { DaySectionId } from '@/utils/daySheet'

defineProps<{ active: DaySectionId }>()
const emit = defineEmits<{ go: [section: DaySectionId] }>()
const { t } = useI18n()

const ITEMS: { id: DaySectionId; labelKey: string }[] = [
  { id: 'horario', labelKey: 'daySheet.nav.schedule' },
  { id: 'contactos', labelKey: 'daySheet.nav.contacts' },
]
</script>

<template>
  <nav
    data-testid="day-bottom-bar"
    :aria-label="t('daySheet.nav.label')"
    class="fixed bottom-0 inset-x-0 z-20 bg-bg-3 border-t border-line pb-[env(safe-area-inset-bottom)] pl-[env(safe-area-inset-left)] pr-[env(safe-area-inset-right)]"
  >
    <div class="max-w-md mx-auto grid grid-cols-2">
      <button
        v-for="item in ITEMS"
        :key="item.id"
        type="button"
        :data-testid="`day-nav-${item.id}`"
        :aria-current="active === item.id ? 'true' : undefined"
        class="min-h-[52px] bg-transparent border-x-0 border-t-0 border-b-2 cursor-pointer text-[15px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-olive"
        :class="
          active === item.id
            ? 'text-ink font-semibold border-olive'
            : 'text-ink-2 font-medium border-transparent'
        "
        @click="emit('go', item.id)"
      >
        {{ t(item.labelKey) }}
      </button>
    </div>
  </nav>
</template>
