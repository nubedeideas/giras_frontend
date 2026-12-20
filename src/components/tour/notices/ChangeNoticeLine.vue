<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ChangeNotice } from '@/composables/useChangeNotices'
import { changeNoticeLine } from '@/utils/changeNotices'

/** «Antes: … · Ahora: …» o «Cancelada. Estaba prevista: …» de un aviso de cambio. */
const props = defineProps<{ notice: Pick<ChangeNotice, 'kind' | 'before_line' | 'after_line'> }>()

const { t } = useI18n()
const line = computed(() => changeNoticeLine(props.notice, t))
</script>

<template>
  <p
    v-if="line"
    class="break-words"
    data-test="change-notice-line"
  >
    {{ line }}
  </p>
</template>
