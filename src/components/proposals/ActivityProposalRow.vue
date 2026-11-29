<script setup lang="ts">
import { computed } from 'vue'
import { I18nT, useI18n } from 'vue-i18n'
import { DateTime } from 'luxon'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import type { ActivityProposal } from '@/composables/useActivityProposals'
import { importProposalBadge } from '@/utils/statusBadge'
import { proposalReasonKey } from '@/utils/proposalReason'

/**
 * Una propuesta de actividad (fase 2b §4.2.4): insignia «Propuesta», título, fecha y hora en la
 * zona de la propuesta, motivo, ruta (traslados) y Aceptar · Editar · Descartar. Un check-in sin
 * hotel no se puede aceptar tal cual: «Editar» pasa a ser la acción principal.
 */
const props = withDefaults(
  defineProps<{ proposal: ActivityProposal; busy?: boolean; zoneFallback?: string }>(),
  { busy: false, zoneFallback: 'UTC' }
)
const emit = defineEmits<{ accept: []; edit: []; reject: [] }>()

const { t, locale } = useI18n()

const zone = computed(() => props.proposal.timezone || props.zoneFallback)
const luxonLocale = computed(() => (locale.value === 'es' ? 'es-ES' : 'en-GB'))

function local(iso: string | null): DateTime | null {
  if (!iso) return null
  const dt = DateTime.fromISO(iso, { zone: 'utc' }).setZone(zone.value).setLocale(luxonLocale.value)
  return dt.isValid ? dt : null
}

const start = computed(() => local(props.proposal.scheduled_at))
const end = computed(() => local(props.proposal.end_at))

const dateLabel = computed(() => start.value?.toFormat('ccc d LLL') ?? '')
const timeLabel = computed(() => {
  if (!start.value) return ''
  const from = start.value.toFormat('HH:mm')
  return end.value ? `${from}–${end.value.toFormat('HH:mm')}` : from
})
const zoneLabel = computed(() => start.value?.toFormat('ZZZZ') ?? '')

const reason = computed(() =>
  proposalReasonKey(props.proposal.reason_code, props.proposal.reason_params)
)

const route = computed(() => {
  if (props.proposal.activity_type_code !== 'transport') return ''
  const from = props.proposal.location_name.trim()
  const to = props.proposal.destination_name.trim()
  if (!from && !to) return ''
  return [from, to].filter(Boolean).join(' → ')
})

const needsHotel = computed(() => props.proposal.needs_hotel_name)
</script>

<template>
  <li
    data-test="activity-proposal-row"
    :data-uuid="proposal.uuid"
    :aria-busy="busy"
    class="py-3 flex flex-col gap-2"
  >
    <div class="flex items-start gap-3">
      <div class="min-w-0 flex-1">
        <p class="text-[15px] text-ink font-medium break-words">
          {{ proposal.title }}
        </p>
        <p
          class="mt-0.5 font-time tnum text-[13px] text-ink-2"
          data-test="activity-proposal-when"
          :title="zone"
        >
          <span class="first-letter:uppercase inline-block">{{ dateLabel }}</span>
          · {{ timeLabel }}
          <span class="text-ink-3">({{ zoneLabel }})</span>
        </p>
        <p
          v-if="route"
          class="mt-0.5 text-[13px] text-ink-2 break-words"
          data-test="activity-proposal-route"
        >
          {{ route }}
        </p>
        <p
          v-if="reason"
          class="mt-0.5 text-[13px] text-ink-2"
          data-test="activity-proposal-reason"
        >
          <I18nT
            :keypath="reason.key"
            tag="span"
            scope="global"
          >
            <template #time>
              <span class="font-time tnum">{{ reason.params.time }}</span>
            </template>
            <template #airport>
              {{ reason.params.airport }}
            </template>
            <template #title>
              {{ reason.params.title }}
            </template>
          </I18nT>
        </p>
        <p
          v-if="needsHotel"
          class="mt-1 text-[13px] text-pending-fg"
          data-test="activity-proposal-needs-hotel"
        >
          {{ t('activityProposals.needsHotel') }}
        </p>
      </div>
      <StatusBadge
        size="sm"
        class="flex-shrink-0"
        :status="importProposalBadge()"
        :label="t('importer.proposals.badge')"
        data-test="activity-proposal-badge"
      />
    </div>

    <div class="flex flex-wrap items-center gap-2">
      <BtnPrimary
        v-if="!needsHotel"
        small
        type="button"
        :disabled="busy"
        class="disabled:opacity-50 disabled:cursor-default"
        data-test="activity-proposal-accept"
        @click="emit('accept')"
      >
        {{ t('activityProposals.accept') }}
      </BtnPrimary>
      <BtnPrimary
        v-if="needsHotel"
        small
        type="button"
        :disabled="busy"
        class="disabled:opacity-50 disabled:cursor-default"
        data-test="activity-proposal-edit"
        @click="emit('edit')"
      >
        {{ t('activityProposals.editAction') }}
      </BtnPrimary>
      <BtnSecondary
        v-else
        small
        type="button"
        :disabled="busy"
        class="disabled:opacity-50 disabled:cursor-default"
        data-test="activity-proposal-edit"
        @click="emit('edit')"
      >
        {{ t('activityProposals.editAction') }}
      </BtnSecondary>
      <button
        type="button"
        :disabled="busy"
        class="inline-flex items-center min-h-[44px] lg:min-h-0 px-2 py-1 bg-transparent border-none text-[14px] font-medium text-olive hover:text-olive-strong underline-offset-2 hover:underline cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive disabled:opacity-50 disabled:cursor-default"
        data-test="activity-proposal-reject"
        @click="emit('reject')"
      >
        {{ t('activityProposals.discard') }}
      </button>
      <span
        v-if="busy"
        class="inline-flex items-center gap-1.5 text-[13px] text-ink-2"
        role="status"
        data-test="activity-proposal-busy"
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          stroke-width="2.5"
          stroke-linecap="round"
          class="animate-spin motion-reduce:animate-none"
          aria-hidden="true"
        >
          <path d="M21 12a9 9 0 1 1-6.22-8.56" />
        </svg>
        {{ t('activityProposals.saving') }}
      </span>
    </div>
  </li>
</template>
