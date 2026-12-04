<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'

/**
 * Estados de carga (esqueleto), error (con «Reintentar») y vacío de las pestañas del admin, con la
 * misma forma que `DashboardBlock`. Sin ninguno de los tres, pinta el slot.
 */
withDefaults(
  defineProps<{
    loading?: boolean
    /** Mensaje de error ya traducido; vacío = sin error. */
    error?: string
    empty?: boolean
    emptyText?: string
    skeletonRows?: number
  }>(),
  { loading: false, error: '', empty: false, emptyText: '', skeletonRows: 3 }
)
const emit = defineEmits<{ retry: [] }>()

const { t } = useI18n()
</script>

<template>
  <div
    v-if="loading"
    data-testid="admin-state-loading"
    class="flex flex-col gap-2"
    aria-busy="true"
  >
    <span class="sr-only">{{ t('common.loading') }}</span>
    <div
      v-for="i in skeletonRows"
      :key="i"
      class="h-[52px] rounded bg-bg-4 animate-pulse motion-reduce:animate-none"
    />
  </div>

  <div
    v-else-if="error"
    data-testid="admin-state-error"
    role="alert"
    class="bg-bg-3 border border-line rounded-lg p-5 flex flex-col items-center gap-3 text-center"
  >
    <p class="text-[14px] text-failed-fg whitespace-pre-line">
      {{ error }}
    </p>
    <BtnSecondary
      small
      type="button"
      data-testid="admin-state-retry"
      @click="emit('retry')"
    >
      {{ t('admin.common.retry') }}
    </BtnSecondary>
  </div>

  <p
    v-else-if="empty"
    data-testid="admin-state-empty"
    class="text-center py-8 text-ink-2 text-[14px]"
  >
    {{ emptyText || t('admin.common.noResults') }}
  </p>

  <slot v-else />
</template>
