<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'

const { t } = useI18n()
defineProps<{
  count: number
  next: string | null
  previous: string | null
  pageSize?: number
  /** Carga en curso: los botones no responden (evita pedir la página N del filtro anterior). */
  disabled?: boolean
}>()
const emit = defineEmits<{ prev: []; next: [] }>()
</script>

<template>
  <nav
    v-if="count > (pageSize ?? 20)"
    class="flex items-center justify-between gap-2 px-4 lg:px-6 py-2.5 border-t border-line bg-bg-3 flex-shrink-0"
    :aria-label="t('admin.pagination.label')"
  >
    <p class="text-[13px] text-ink-2 font-time tnum">
      {{ t('admin.pagination.total', { count }) }}
    </p>
    <div class="flex gap-1.5">
      <BtnSecondary
        small
        type="button"
        class="disabled:opacity-50 disabled:cursor-not-allowed"
        :disabled="disabled || !previous"
        data-testid="admin-pagination-prev"
        @click="emit('prev')"
      >
        {{ t('admin.pagination.prev') }}
      </BtnSecondary>
      <BtnSecondary
        small
        type="button"
        class="disabled:opacity-50 disabled:cursor-not-allowed"
        :disabled="disabled || !next"
        data-testid="admin-pagination-next"
        @click="emit('next')"
      >
        {{ t('admin.pagination.next') }}
      </BtnSecondary>
    </div>
  </nav>
</template>
