<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { DateTime } from 'luxon'
import AppModal from '@/components/ui/AppModal.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import type {
  ActivityProposal,
  ActivityProposalAcceptBody,
  ActivityProposalAcceptResult,
} from '@/composables/useActivityProposals'
import { useActivityProposalsStore } from '@/stores/activityProposals'
import { ApiError } from '@/utils/apiClient'
import {
  isProposalConflict,
  PROPOSAL_ERROR_FIELD,
  proposalErrorCode,
} from '@/utils/activityProposals'

/**
 * «Revisar propuesta» (fase 2b §4.2.4): fecha, inicio y (traslados) fin en la zona de la
 * propuesta, título, y origen y destino (traslados) u hotel (check-in, obligatorio). «Crear
 * actividad» acepta la propuesta mandando solo lo que cambió. Los 400 se pintan bajo su campo; un
 * 409 cierra el modal (el bloque enseña «ya no estaba al día» y recarga).
 */
const props = defineProps<{
  show: boolean
  proposal: ActivityProposal | null
  zoneFallback?: string
}>()
const emit = defineEmits<{ close: []; created: [result: ActivityProposalAcceptResult] }>()

const { t } = useI18n()
const store = useActivityProposalsStore()

type FieldKey = 'scheduled_at' | 'end_at' | 'hotel_name' | 'general'

const form = ref({
  date: '',
  start: '',
  end: '',
  title: '',
  location_name: '',
  destination_name: '',
  hotel_name: '',
})
const errors = ref<Partial<Record<FieldKey, string>>>({})
const saving = ref(false)

const zone = computed(() => props.proposal?.timezone || props.zoneFallback || 'UTC')
const isTransport = computed(() => props.proposal?.activity_type_code === 'transport')
const isCheckin = computed(() => props.proposal?.activity_type_code === 'hotel_checkin')
const zoneCity = computed(() => (zone.value.split('/').pop() ?? zone.value).replace(/_/g, ' '))

function local(iso: string | null | undefined): DateTime | null {
  if (!iso) return null
  const dt = DateTime.fromISO(iso, { zone: 'utc' }).setZone(zone.value)
  return dt.isValid ? dt : null
}

/** Días entre el inicio y el fin originales (un traslado que cruza la medianoche). */
const endDayOffset = computed(() => {
  const s = local(props.proposal?.scheduled_at)
  const e = local(props.proposal?.end_at)
  if (!s || !e) return 0
  return Math.round(e.startOf('day').diff(s.startOf('day'), 'days').days)
})

function reset() {
  const p = props.proposal
  errors.value = {}
  saving.value = false
  if (!p) return
  const s = local(p.scheduled_at)
  const e = local(p.end_at)
  form.value = {
    date: s?.toISODate() ?? '',
    start: s?.toFormat('HH:mm') ?? '',
    end: e?.toFormat('HH:mm') ?? '',
    title: p.title,
    location_name: p.location_name,
    destination_name: p.destination_name,
    hotel_name: p.hotel_name,
  }
}

watch(
  () => [props.show, props.proposal?.uuid] as const,
  ([show]) => {
    if (show) reset()
  },
  { immediate: true }
)

function toInstant(date: string, time: string, dayOffset = 0): DateTime | null {
  if (!date || !time) return null
  const dt = DateTime.fromISO(`${date}T${time}`, { zone: zone.value }).plus({ days: dayOffset })
  return dt.isValid ? dt : null
}

function sameInstant(a: DateTime | null, iso: string | null | undefined): boolean {
  const b = local(iso)
  if (!a || !b) return !a && !b
  return a.toMillis() === b.toMillis()
}

/** Cuerpo con solo lo que cambió, o `null` si la validación en cliente falla. */
function buildBody(p: ActivityProposal): ActivityProposalAcceptBody | null {
  const next: Partial<Record<FieldKey, string>> = {}
  const body: ActivityProposalAcceptBody = {}

  const start = toInstant(form.value.date, form.value.start)
  if (!start) next.scheduled_at = t('activityForm.invalidTime')
  else if (!sameInstant(start, p.scheduled_at)) body.scheduled_at = start.toUTC().toISO()!

  if (isTransport.value) {
    const end = form.value.end
      ? toInstant(form.value.date, form.value.end, endDayOffset.value)
      : null
    if (form.value.end && !end) next.end_at = t('activityForm.invalidTime')
    else if (start && end && end.toMillis() <= start.toMillis()) {
      next.end_at = t('activityProposals.errors.invalid_end')
    } else if (!sameInstant(end, p.end_at)) {
      body.end_at = end ? end.toUTC().toISO()! : null
    }
    const from = form.value.location_name.trim()
    const to = form.value.destination_name.trim()
    if (from !== p.location_name) body.location_name = from
    if (to !== p.destination_name) body.destination_name = to
  }

  if (isCheckin.value) {
    const hotel = form.value.hotel_name.trim()
    if (!hotel) next.hotel_name = t('activityProposals.errors.hotel_name_required')
    else if (hotel !== p.hotel_name) body.hotel_name = hotel
  }

  const title = form.value.title.trim()
  if (title && title !== p.title) body.title = title

  errors.value = next
  return Object.keys(next).length ? null : body
}

async function submit() {
  const p = props.proposal
  if (!p || saving.value) return
  const body = buildBody(p)
  if (!body) return
  saving.value = true
  try {
    const result = await store.accept(
      p.uuid,
      Object.keys(body).length ? body : undefined,
      { inlineErrors: true }
    )
    emit('created', result)
    emit('close')
  } catch (e) {
    if (isProposalConflict(e)) {
      emit('close')
      return
    }
    const code = proposalErrorCode(e)
    if (code) {
      const field = (PROPOSAL_ERROR_FIELD[code] ?? 'general') as FieldKey
      errors.value = { [field]: t(`activityProposals.errors.${code}`) }
    } else if (e instanceof ApiError && e.status === 400) {
      errors.value = { general: t('activityProposals.actionError') }
    } else {
      // El store ya ha dejado el texto (sin códigos crudos).
      errors.value = { general: store.actionError || t('activityProposals.actionError') }
    }
  } finally {
    saving.value = false
  }
}

const inputClass =
  'w-full min-h-[44px] lg:min-h-0 bg-bg-2 border border-line rounded-lg px-3 py-2 text-[15px] text-ink outline-none focus-visible:ring-2 focus-visible:ring-olive'
const labelClass = 'block mb-1 text-[13px] font-semibold text-ink-2'
</script>

<template>
  <AppModal
    :show="show && !!proposal"
    @close="emit('close')"
  >
    <form
      v-if="proposal"
      data-test="activity-proposal-edit-modal"
      novalidate
      @submit.prevent="submit"
    >
      <h3 class="text-[17px] font-bold text-ink mb-1">
        {{ t('activityProposals.edit.title') }}
      </h3>
      <p class="text-[13px] text-ink-2 mb-4">
        {{ t('activityProposals.edit.zoneHint', { zone: zoneCity }) }}
      </p>

      <div class="flex flex-col gap-3">
        <div class="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div class="sm:col-span-1">
            <label
              :class="labelClass"
              for="proposal-date"
            >{{ t('activityProposals.edit.date') }}</label>
            <input
              id="proposal-date"
              v-model="form.date"
              type="date"
              :class="[inputClass, 'font-time tnum']"
              data-test="proposal-edit-date"
            >
          </div>
          <div>
            <label
              :class="labelClass"
              for="proposal-start"
            >{{ t('activityProposals.edit.start') }}</label>
            <input
              id="proposal-start"
              v-model="form.start"
              type="time"
              :class="[inputClass, 'font-time tnum']"
              data-test="proposal-edit-start"
            >
          </div>
          <div v-if="isTransport">
            <label
              :class="labelClass"
              for="proposal-end"
            >{{ t('activityProposals.edit.end') }}</label>
            <input
              id="proposal-end"
              v-model="form.end"
              type="time"
              :class="[inputClass, 'font-time tnum']"
              data-test="proposal-edit-end"
            >
          </div>
        </div>
        <p
          v-if="errors.scheduled_at"
          class="-mt-1 text-[13px] text-failed-fg"
          role="alert"
          data-test="proposal-error-scheduled_at"
        >
          {{ errors.scheduled_at }}
        </p>
        <p
          v-if="errors.end_at"
          class="-mt-1 text-[13px] text-failed-fg"
          role="alert"
          data-test="proposal-error-end_at"
        >
          {{ errors.end_at }}
        </p>

        <div>
          <label
            :class="labelClass"
            for="proposal-title"
          >{{ t('activityProposals.edit.name') }}</label>
          <input
            id="proposal-title"
            v-model="form.title"
            type="text"
            maxlength="200"
            :class="inputClass"
            data-test="proposal-edit-title"
          >
        </div>

        <template v-if="isTransport">
          <div>
            <label
              :class="labelClass"
              for="proposal-origin"
            >{{ t('activityProposals.edit.origin') }}</label>
            <input
              id="proposal-origin"
              v-model="form.location_name"
              type="text"
              maxlength="200"
              :class="inputClass"
              data-test="proposal-edit-origin"
            >
          </div>
          <div>
            <label
              :class="labelClass"
              for="proposal-destination"
            >{{ t('activityProposals.edit.destination') }}</label>
            <input
              id="proposal-destination"
              v-model="form.destination_name"
              type="text"
              maxlength="200"
              :class="inputClass"
              data-test="proposal-edit-destination"
            >
          </div>
        </template>

        <div v-if="isCheckin">
          <label
            :class="labelClass"
            for="proposal-hotel"
          >{{ t('activityProposals.edit.hotel') }} *</label>
          <input
            id="proposal-hotel"
            v-model="form.hotel_name"
            type="text"
            maxlength="200"
            required
            :placeholder="t('activityProposals.edit.hotelPlaceholder')"
            :class="inputClass"
            data-test="proposal-edit-hotel"
          >
          <p
            v-if="errors.hotel_name"
            class="mt-1 text-[13px] text-failed-fg"
            role="alert"
            data-test="proposal-error-hotel_name"
          >
            {{ errors.hotel_name }}
          </p>
        </div>

        <p
          v-if="errors.general"
          class="rounded-sm bg-failed-bg px-3 py-2 text-[14px] text-failed-fg"
          role="alert"
          data-test="proposal-error-general"
        >
          {{ errors.general }}
        </p>
      </div>

      <div class="mt-5 flex flex-col-reverse sm:flex-row sm:justify-end gap-2">
        <BtnSecondary
          type="button"
          :disabled="saving"
          class="justify-center disabled:opacity-50 disabled:cursor-default"
          data-test="proposal-edit-cancel"
          @click="emit('close')"
        >
          {{ t('activityProposals.edit.cancel') }}
        </BtnSecondary>
        <BtnPrimary
          type="submit"
          :disabled="saving"
          :aria-busy="saving"
          class="justify-center disabled:opacity-50 disabled:cursor-default"
          data-test="proposal-edit-submit"
        >
          {{ saving ? t('activityProposals.saving') : t('activityProposals.edit.submit') }}
        </BtnPrimary>
      </div>
    </form>
  </AppModal>
</template>
