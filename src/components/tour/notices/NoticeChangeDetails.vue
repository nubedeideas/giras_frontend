<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { Notice } from '@/composables/useNotices'
import { changedFieldLabels, groupedItemLine, groupedItems, isGroupedNotice } from '@/utils/notices'

/**
 * Detalle de un aviso de cambio o cancelación de actividad (plantillas v2, F4): en un borrador
 * agrupado por día, una fila por actividad (`params.items[]`; las canceladas, tachadas); en uno
 * suelto de cambio, qué campos han cambiado (`params.changed_fields`). Nada para otros orígenes.
 */
const props = defineProps<{
  notice: Pick<Notice, 'origin' | 'params'>
  /** Tarjeta del listado: texto más pequeño. */
  compact?: boolean
}>()

const { t } = useI18n()

const grouped = computed(() => isGroupedNotice(props.notice))
const items = computed(() => groupedItems(props.notice))
const fields = computed(() =>
  !grouped.value && props.notice.origin === 'activity_changed'
    ? changedFieldLabels(props.notice.params?.changed_fields, t)
    : []
)
</script>

<template>
  <ul
    v-if="grouped && items.length"
    class="list-none m-0 p-0 space-y-1.5"
    :class="compact ? 'mt-1' : 'mt-2'"
    data-test="notice-grouped-items"
  >
    <li
      v-for="item in items"
      :key="item.activity_uuid"
      class="break-words"
      :class="compact ? 'text-[13px]' : 'text-[14px]'"
      :data-kind="item.kind"
      data-test="notice-grouped-item"
    >
      <span
        class="font-semibold"
        :class="item.kind === 'cancelled' ? 'line-through text-ink-2' : 'text-ink'"
      >{{ item.activity_title }}</span>
      <span class="text-ink-2"> · {{ groupedItemLine(item, t) }}</span>
    </li>
  </ul>
  <p
    v-else-if="fields.length"
    class="text-ink-2 mt-1 break-words"
    :class="compact ? 'text-[13px]' : 'text-[14px]'"
    data-test="notice-changed-fields"
  >
    {{ t('notices.changedFields.label', { fields: fields.join(', ') }) }}
  </p>
</template>
