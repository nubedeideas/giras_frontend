<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import ArtistAvatar from '@/components/admin/ArtistAvatar.vue'
import Pill from '@/components/ui/Pill.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import type { AdminTourListItem } from '@/composables/useAdminTours'
import { adminTourBadge } from '@/utils/statusBadge'
import { formatTourDay } from '@/utils/adminTours'

/** Fila de Giras activas (como `ContactCard`): foto, gira, fin, plan, cupo y WhatsApp por salir. */
const props = withDefaults(
  defineProps<{ tour: AdminTourListItem; selected?: boolean; showOwner?: boolean }>(),
  { selected: false, showOwner: false }
)
const emit = defineEmits<{ select: [uuid: string] }>()

const { t, te, locale } = useI18n()

const endLabel = computed(() => {
  const day = formatTourDay(props.tour.end_date, locale.value)
  return day ? t('admin.tours.endsOn', { date: day }) : t('admin.tours.noEndDate')
})

const quotaLabel = computed(() => {
  const q = props.tour.quota
  // Ilimitado solo con `remaining: null`: un Custom sin cupo llega con limit 0 y remaining 0.
  return q.remaining === null
    ? t('admin.tours.quotaUnlimited', { used: q.used })
    : t('admin.tours.quota', { used: q.used, limit: q.limit })
})

const planLabel = computed(() => {
  const plan = props.tour.plan
  if (!plan) return t('admin.tours.noPlan')
  const key = `admin.plan.${plan.code}`
  return te(key) ? t(key) : plan.name
})

const scheduledLabel = computed(() => {
  const n = props.tour.whatsapp_scheduled
  return t('admin.tours.scheduled', { n }, n)
})

const stateLabel = computed(() => t(`admin.tours.state.${props.tour.admin_state}`))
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
    data-testid="admin-tour-row"
    :data-uuid="tour.uuid"
    @click="emit('select', tour.uuid)"
  >
    <span
      v-if="selected"
      class="absolute left-0 top-1/2 -translate-y-1/2 w-[3px] h-5 bg-olive rounded-r"
      aria-hidden="true"
    />
    <ArtistAvatar
      :image-url="tour.artist_image_url"
      :name="tour.artist_name || tour.name"
      :size="36"
    />
    <span class="flex-1 min-w-0">
      <span class="flex items-start gap-2">
        <span class="flex-1 min-w-0">
          <span class="block text-[14px] font-semibold text-ink truncate">{{ tour.name }}</span>
          <span class="block text-[13px] text-ink-2 truncate">
            {{ tour.artist_name }}<template v-if="showOwner"> · {{ tour.owner.email }}</template>
          </span>
        </span>
        <StatusBadge
          :status="adminTourBadge(tour.admin_state)"
          :label="stateLabel"
          size="sm"
          data-testid="admin-tour-state"
        />
      </span>
      <span class="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[12px] text-ink-2">
        <span
          class="font-time tnum"
          data-testid="admin-tour-end"
        >{{ endLabel }}</span>
        <Pill
          variant="n"
          data-testid="admin-tour-plan"
        >{{ planLabel }}</Pill>
        <span
          class="font-time tnum"
          data-testid="admin-tour-quota"
        >{{ quotaLabel }}</span>
        <span
          class="font-time tnum"
          data-testid="admin-tour-scheduled"
        >{{ scheduledLabel }}</span>
        <StatusBadge
          v-if="tour.quota.blocked"
          status="failed"
          :label="t('admin.tours.blocked')"
          size="sm"
          data-testid="admin-tour-blocked"
        />
        <StatusBadge
          v-else-if="tour.exceeds_quota"
          status="pending"
          :label="t('admin.tours.exceeds')"
          size="sm"
          data-testid="admin-tour-exceeds"
        />
        <StatusBadge
          v-if="tour.notifications.paused_by_admin"
          status="off"
          :label="t('admin.tours.pausedByAdmin')"
          size="sm"
          data-testid="admin-tour-paused-by-admin"
        />
      </span>
    </span>
  </button>
</template>
