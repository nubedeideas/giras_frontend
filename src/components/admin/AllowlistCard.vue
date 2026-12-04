<script setup lang="ts">
import StatusBadge from '@/components/ui/StatusBadge.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import { BTN_DANGER_CLASS, BTN_DANGER_GHOST_CLASS } from '@/components/ui/btnClasses'
import type { BadgeStatus } from '@/utils/statusBadge'
import { useI18n } from 'vue-i18n'
import { DateTime } from 'luxon'
import { ref } from 'vue'
import { useAdminAllowlist, type AllowedEmail, type AllowlistStatus } from '@/composables/useAdminAllowlist'

const { t, locale } = useI18n()
const props = defineProps<{ item: AllowedEmail }>()
const emit = defineEmits<{ refresh: [] }>()

const api = useAdminAllowlist()
const expanded = ref(false)
const loading = ref(false)
const error = ref('')
const showRevokeConfirm = ref(false)
const detailsId = `allowlist-${props.item.uuid}`

const STATUS_BADGE: Record<AllowlistStatus, BadgeStatus> = {
  pending: 'pending',
  approved: 'sent',
  revoked: 'failed',
}

function formatDate(iso: string | null) {
  if (!iso) return '—'
  return DateTime.fromISO(iso)
    .setLocale(locale.value)
    .toLocaleString({ day: '2-digit', month: 'short', year: 'numeric' })
}

async function revoke() {
  loading.value = true
  error.value = ''
  try {
    await api.revoke(props.item.uuid)
    showRevokeConfirm.value = false
    emit('refresh')
  } catch (e) {
    error.value = e instanceof Error ? e.message : t('admin.allowlist.revokeError')
  } finally {
    loading.value = false
  }
}

async function approve() {
  loading.value = true
  error.value = ''
  try {
    await api.approve(props.item.uuid)
    emit('refresh')
  } catch (e) {
    error.value = e instanceof Error ? e.message : t('admin.allowlist.approveError')
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <div class="bg-bg-3 border border-line rounded overflow-hidden">
    <button
      type="button"
      class="w-full flex items-center gap-3 px-3 py-2.5 min-h-[44px] text-left border-none bg-transparent cursor-pointer hover:bg-glass-hover transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-olive"
      :aria-expanded="expanded"
      :aria-controls="detailsId"
      @click="expanded = !expanded"
    >
      <div class="flex-1 min-w-0">
        <p class="text-[14px] font-medium text-ink truncate">
          {{ item.email }}
        </p>
        <p class="text-[12px] text-ink-2">
          {{ t('admin.allowlist.invitedByPrefix', { email: item.invited_by_email ?? '—' }) }}
          · <span class="font-time tnum">{{ formatDate(item.created_at) }}</span>
        </p>
      </div>
      <StatusBadge
        class="flex-shrink-0"
        :status="STATUS_BADGE[item.status]"
        :label="t(`admin.allowlistStatus.${item.status}`)"
        size="sm"
      />
      <svg
        class="flex-shrink-0 text-ink-2 transition-transform"
        :class="expanded ? 'rotate-180' : 'rotate-0'"
        width="12"
        height="12"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        stroke-linejoin="round"
        aria-hidden="true"
      >
        <polyline points="6 9 12 15 18 9" />
      </svg>
    </button>

    <div
      v-if="expanded"
      :id="detailsId"
      class="border-t border-line px-3 py-2.5 space-y-2"
    >
      <p
        v-if="item.notes"
        class="text-[13px] text-ink-2"
      >
        {{ item.notes }}
      </p>
      <p
        v-if="item.approved_at"
        class="text-[12px] text-ink-2"
      >
        {{ t('admin.allowlist.approvedOnPrefix') }}
        <span class="font-time tnum">{{ formatDate(item.approved_at) }}</span>
      </p>
      <p
        v-if="error"
        class="text-[13px] text-failed-fg"
        role="alert"
      >
        {{ error }}
      </p>

      <div class="flex flex-wrap gap-1.5">
        <BtnSecondary
          v-if="item.status !== 'approved'"
          small
          type="button"
          class="disabled:opacity-50 disabled:cursor-not-allowed"
          :disabled="loading"
          @click="approve"
        >
          {{ t('admin.allowlist.approve') }}
        </BtnSecondary>

        <template v-if="item.status === 'approved'">
          <BtnSecondary
            v-if="!showRevokeConfirm"
            small
            type="button"
            :class="BTN_DANGER_GHOST_CLASS"
            @click="showRevokeConfirm = true"
          >
            {{ t('admin.allowlist.revoke') }}
          </BtnSecondary>
          <div
            v-else
            class="flex gap-1.5"
          >
            <button
              type="button"
              :class="BTN_DANGER_CLASS"
              :disabled="loading"
              @click="revoke"
            >
              {{ loading ? '…' : t('admin.common.confirm') }}
            </button>
            <BtnSecondary
              small
              type="button"
              @click="showRevokeConfirm = false"
            >
              {{ t('admin.common.cancel') }}
            </BtnSecondary>
          </div>
        </template>
      </div>
    </div>
  </div>
</template>
