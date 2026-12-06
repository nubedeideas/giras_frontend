<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ArtistAvatar from '@/components/admin/ArtistAvatar.vue'
import Pill from '@/components/ui/Pill.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import type { AdminUserListItem } from '@/composables/useAdminUsers'
import { formatMoney } from '@/utils/money'

/**
 * Fila de la pestaña Usuarios (como `ContactCard`): inicial, nombre y email, marcas (Super Admin,
 * otra moneda), planes de sus giras y, a la derecha, pagado en EUR, giras y costes en USD.
 */
const props = withDefaults(defineProps<{ user: AdminUserListItem; selected?: boolean }>(), {
  selected: false,
})
const emit = defineEmits<{ select: [uuid: string] }>()

const { t, te, locale } = useI18n()

const displayName = computed(() => props.user.full_name || props.user.email)

function planLabel(code: string): string {
  const key = `admin.plan.${code}`
  return te(key) ? t(key) : code
}

const paid = computed(() => formatMoney(props.user.billing?.net_eur, 'EUR', locale.value))
const costs = computed(() => formatMoney(props.user.costs?.total_usd, 'USD', locale.value))
const toursLabel = computed(() => {
  const total = props.user.tours?.total ?? 0
  const active = props.user.tours?.active ?? 0
  return `${t('admin.tours.groupCount', { n: total }, total)} · ${t(
    'admin.users.toursActive',
    { n: active },
    active
  )}`
})
</script>

<template>
  <button
    type="button"
    class="relative w-full flex items-start gap-2.5 px-2.5 py-2.5 min-h-[44px] rounded border text-left cursor-pointer transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
    :class="
      selected
        ? 'bg-glass-active border-line-acid'
        : 'bg-bg-3 border-line hover:bg-glass-2 hover:border-line-2'
    "
    :aria-current="selected ? 'true' : undefined"
    data-testid="admin-user-row"
    :data-uuid="user.uuid"
    @click="emit('select', user.uuid)"
  >
    <span
      v-if="selected"
      class="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 bg-olive rounded-r"
      aria-hidden="true"
    />
    <ArtistAvatar
      :name="displayName"
      :size="36"
    />
    <span class="flex-1 min-w-0">
      <span
        v-if="user.full_name"
        class="block text-[14px] font-semibold text-ink truncate"
      >{{ user.full_name }}</span>
      <span
        class="block text-[13px] text-ink-2 truncate"
        :class="user.full_name ? 'font-normal' : 'font-semibold'"
      >{{ user.email }}</span>
      <span class="mt-1.5 flex flex-wrap items-center gap-1.5">
        <StatusBadge
          v-if="user.is_superuser"
          status="off"
          :label="t('admin.users.superAdmin')"
          size="sm"
          data-testid="admin-user-superadmin"
        />
        <StatusBadge
          v-if="user.billing?.has_other_currency"
          status="pending"
          :label="t('admin.users.otherCurrency')"
          size="sm"
          data-testid="admin-user-other-currency"
        />
        <Pill
          v-for="code in user.plans ?? []"
          :key="code"
          variant="n"
          data-testid="admin-user-plan"
        >{{ planLabel(code) }}</Pill>
      </span>
    </span>
    <span class="flex-shrink-0 flex flex-col items-end gap-0.5 text-[12px] text-ink-2 text-right">
      <span
        class="font-time tnum text-ink"
        data-testid="admin-user-paid"
      >{{ t('admin.users.paid') }} {{ paid }}</span>
      <span
        class="font-time tnum"
        data-testid="admin-user-tours"
      >{{ toursLabel }}</span>
      <span
        class="font-time tnum"
        data-testid="admin-user-costs"
      >{{ t('admin.users.costs') }} {{ costs }}</span>
    </span>
  </button>
</template>
