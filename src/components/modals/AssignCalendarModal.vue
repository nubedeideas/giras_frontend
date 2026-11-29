<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppModal from '@/components/ui/AppModal.vue'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import GoogleCalendarLinkForm from '@/components/ical/GoogleCalendarLinkForm.vue'
import {
  deleteIcalSubscription,
  listIcalSubscriptions,
  type IcalSubscription,
} from '@/composables/useIcalSubscriptions'
import { googleCalendarReturnTo } from '@/composables/useImportReturn'
import { useToursStore } from '@/stores/tours'
import { useAuthStore } from '@/stores/auth'
import { ApiError } from '@/utils/apiClient'
import { icalProblemText, icalReviewBadge, icalStatusBadge } from '@/utils/icalSubscriptions'
import type { Tour } from '@/types'

/**
 * "Google Calendar de la gira" (F5b-1 §4.2; Mi Gira › Cal del selector y Mi Gira › Datos): lista
 * las vinculaciones de Google de la gira con su estado, "Quitar" con confirmación (DELETE de la
 * vinculación) y "Vincular otro calendario" (`GoogleCalendarLinkForm` dentro del modal). Mantiene
 * "Suscribir iCal (URL)" (`subscribeIcal`, F3 A10). Tras vincular o quitar recarga la gira del
 * store (D-F5b-5: `default_calendar` puede cambiar) y emite `changed` para que el detalle de Mi
 * Gira se refresque. Sin cierre al pulsar fuera: X y Cancelar (C8).
 */
const props = defineProps<{ show: boolean; tour: Tour | null }>()
// `subscribeIcal` (F3, A10): el padre cierra este modal y abre `IcalSubscribeModal` con la gira.
const emit = defineEmits<{ close: []; subscribeIcal: [tour: Tour]; changed: [] }>()

const { t } = useI18n()
const authStore = useAuthStore()
const toursStore = useToursStore()

/** Vincular, quitar y suscribir iCal: solo admins de la gira y fuera de la demo. */
const canManage = computed(
  () => props.tour?.current_user_is_admin === true && !authStore.isDemoMode
)

type Mode = 'list' | 'link'
const mode = ref<Mode>('list')
const links = ref<IcalSubscription[]>([])
const loading = ref(false)
const loadFailed = ref(false)
const confirmUuid = ref<string | null>(null)
const removing = ref(false)
/** Mensaje ya traducido. */
const removeError = ref('')

/** Vuelta de "Conectar Google Calendar": Mi Gira reabre el modal Importar en Google. */
const returnTo = computed(() => (props.tour ? googleCalendarReturnTo('/tour', props.tour.uuid) : '/tour'))

let request = 0
async function load() {
  const tour = props.tour
  if (!tour) return
  const req = ++request
  loading.value = true
  loadFailed.value = false
  try {
    const list = await listIcalSubscriptions(tour.uuid, 'google')
    if (req !== request) return
    links.value = list
  } catch {
    if (req !== request) return
    loadFailed.value = true
  } finally {
    if (req === request) loading.value = false
  }
}

watch(
  () => [props.show, props.tour?.uuid] as const,
  ([open]) => {
    mode.value = 'list'
    confirmUuid.value = null
    removeError.value = ''
    if (open) {
      links.value = []
      void load()
    } else {
      request++
    }
  },
  { immediate: true }
)

function linkName(link: IcalSubscription): string {
  return link.google_calendar?.name || link.name || t('ical.card.unnamed')
}

/** Motivo traducido (Google: acceso perdido, calendario quitado, dueño que ya no es admin). */
function errorText(link: IcalSubscription): string {
  const p = icalProblemText(link)
  if (!p) return ''
  return p.named ? t(p.key, p.named) : t(p.key)
}

/** La gira cambió en el backend (`default_calendar`): store, detalle de Mi Gira y lista. */
function afterChange() {
  const tour = props.tour
  if (tour) void toursStore.refreshTour(tour.uuid).catch(() => {})
  emit('changed')
}

async function remove(link: IcalSubscription) {
  if (removing.value) return
  removing.value = true
  removeError.value = ''
  try {
    await deleteIcalSubscription(link.uuid)
  } catch (e) {
    // Ya no existía: el resultado es el mismo que quitarla.
    if (!(e instanceof ApiError && e.status === 404)) {
      removeError.value = t('settings.calendars.tourGoogle.removeError')
      return
    }
  } finally {
    removing.value = false
  }
  confirmUuid.value = null
  links.value = links.value.filter((l) => l.uuid !== link.uuid)
  afterChange()
  void load()
}

/** El formulario ya recarga la gira del store; aquí solo se avisa al detalle de Mi Gira. */
function onLinked() {
  emit('changed')
}

function backToList() {
  mode.value = 'list'
  void load()
}

function close() {
  emit('close')
}
</script>

<template>
  <AppModal
    :show="show"
    @close="close"
  >
    <button
      type="button"
      class="absolute top-3 right-3 flex items-center justify-center w-[44px] h-[44px] lg:w-8 lg:h-8 rounded-sm border border-line bg-bg-2 text-ink-2 cursor-pointer hover:bg-glass-hover hover:text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
      :aria-label="t('common.close')"
      data-test="assign-cal-close"
      @click="close"
    >
      <svg
        width="11"
        height="11"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
        aria-hidden="true"
      >
        <line
          x1="18"
          y1="6"
          x2="6"
          y2="18"
        /><line
          x1="6"
          y1="6"
          x2="18"
          y2="18"
        />
      </svg>
    </button>

    <!-- Cabecera: la gira solo con su punto de color -->
    <div class="pr-12 mb-4">
      <p class="text-[17px] font-bold text-ink">
        {{ mode === 'link' ? t('googleLink.title') : t('settings.calendars.tourGoogle.title') }}
      </p>
      <p class="mt-0.5 flex items-center gap-1.5 text-[14px] text-ink-2 min-w-0">
        <span
          v-if="tour?.color"
          class="w-2.5 h-2.5 rounded-full flex-shrink-0"
          :style="{ background: tour.color }"
          aria-hidden="true"
        />
        <span class="truncate">{{ tour?.artist_name }} — {{ tour?.name }}</span>
      </p>
    </div>

    <GoogleCalendarLinkForm
      v-if="mode === 'link' && tour"
      :tour-uuid="tour.uuid"
      :return-to="returnTo"
      compact
      @created="onLinked"
      @cancel="backToList"
      @review="close"
    />

    <template v-else>
      <!-- Cargando -->
      <div
        v-if="loading && links.length === 0"
        class="flex flex-col gap-2"
        role="status"
        :aria-label="t('settings.calendars.tourGoogle.loading')"
        data-test="assign-cal-loading"
      >
        <div
          v-for="n in 2"
          :key="n"
          class="h-14 rounded-sm bg-bg-2 animate-pulse"
        />
      </div>

      <!-- Error de lista -->
      <div
        v-else-if="loadFailed"
        class="flex flex-col items-start gap-3"
      >
        <p
          class="text-[14px] text-failed-fg rounded-sm bg-failed-bg px-3 py-2 w-full"
          role="alert"
          data-test="assign-cal-load-error"
        >
          {{ t('settings.calendars.tourGoogle.loadError') }}
        </p>
        <BtnSecondary
          type="button"
          data-test="assign-cal-retry"
          @click="load"
        >
          {{ t('settings.calendars.tourGoogle.retry') }}
        </BtnSecondary>
      </div>

      <template v-else>
        <p
          v-if="links.length === 0"
          class="text-[14px] text-ink-2"
          data-test="assign-cal-empty"
        >
          {{ t('settings.calendars.tourGoogle.empty') }}
        </p>

        <ul
          v-else
          class="flex flex-col gap-2"
        >
          <li
            v-for="link in links"
            :key="link.uuid"
            class="rounded-sm border border-line bg-bg-2 px-3 py-2.5 flex flex-col gap-2"
            data-test="assign-cal-link"
          >
            <div class="flex flex-wrap items-center gap-2">
              <svg
                viewBox="0 0 24 24"
                width="16"
                height="16"
                class="flex-shrink-0"
                aria-hidden="true"
              >
                <path
                  fill="#4285F4"
                  d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                />
                <path
                  fill="#EA4335"
                  d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                />
              </svg>
              <span
                class="flex-1 min-w-0 text-[15px] font-semibold text-ink break-words"
                data-test="assign-cal-link-name"
              >{{ linkName(link) }}</span>
              <StatusBadge
                :status="icalStatusBadge(link).status"
                :label="t(icalStatusBadge(link).labelKey)"
                size="sm"
                data-test="assign-cal-link-status"
              />
              <StatusBadge
                v-if="icalReviewBadge(link)"
                :status="icalReviewBadge(link)!.status"
                :label="t(icalReviewBadge(link)!.labelKey)"
                size="sm"
              />
            </div>
            <p
              v-if="errorText(link)"
              class="text-[13px] text-failed-fg"
              data-test="assign-cal-link-error"
            >
              {{ errorText(link) }}
            </p>

            <!-- Confirmación de "Quitar" en línea (sin otro modal encima) -->
            <div
              v-if="confirmUuid === link.uuid"
              class="flex flex-col gap-2 rounded-sm bg-bg-3 border border-line px-3 py-2.5"
              data-test="assign-cal-remove-confirm"
            >
              <p class="text-[14px] text-ink-2">
                {{ t('settings.calendars.tourGoogle.removeConfirm') }}
              </p>
              <p
                v-if="removeError"
                class="text-[13px] text-failed-fg"
                role="alert"
                data-test="assign-cal-remove-error"
              >
                {{ removeError }}
              </p>
              <div class="flex flex-wrap gap-2">
                <BtnPrimary
                  type="button"
                  small
                  :disabled="removing"
                  data-test="assign-cal-remove-yes"
                  @click="remove(link)"
                >
                  {{
                    removing
                      ? t('settings.calendars.tourGoogle.removing')
                      : t('settings.calendars.tourGoogle.remove')
                  }}
                </BtnPrimary>
                <BtnSecondary
                  type="button"
                  small
                  data-test="assign-cal-remove-no"
                  @click="confirmUuid = null; removeError = ''"
                >
                  {{ t('common.cancel') }}
                </BtnSecondary>
              </div>
            </div>
            <div
              v-else-if="canManage"
              class="flex"
            >
              <button
                type="button"
                class="inline-flex items-center min-h-[44px] lg:min-h-0 p-0 text-[14px] font-medium text-ink-2 hover:text-failed-fg bg-transparent border-none cursor-pointer rounded-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
                data-test="assign-cal-remove"
                @click="confirmUuid = link.uuid; removeError = ''"
              >
                {{ t('settings.calendars.tourGoogle.remove') }}
              </button>
            </div>
          </li>
        </ul>

        <div
          v-if="canManage"
          class="mt-3"
        >
          <BtnSecondary
            type="button"
            data-test="assign-cal-add"
            @click="mode = 'link'"
          >
            {{
              links.length === 0
                ? t('settings.calendars.tourGoogle.addFirst')
                : t('settings.calendars.tourGoogle.add')
            }}
          </BtnSecondary>
        </div>
      </template>

      <!-- F3 (A10): suscripción iCal para quien no usa Google Calendar. -->
      <div
        v-if="canManage && tour"
        class="mt-4 pt-3 border-t border-line flex flex-wrap items-center gap-x-2 gap-y-1"
        data-test="assign-cal-ical"
      >
        <span class="text-[14px] text-ink-2">{{ t('ical.a10.hint') }}</span>
        <button
          type="button"
          class="inline-flex items-center min-h-[44px] lg:min-h-0 text-[14px] font-medium text-olive hover:text-olive-strong bg-transparent border-none cursor-pointer p-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive rounded-sm"
          data-test="assign-cal-ical-open"
          @click="emit('subscribeIcal', tour)"
        >
          {{ t('ical.subscribe') }}
        </button>
      </div>

      <div class="mt-4">
        <BtnSecondary
          type="button"
          data-test="assign-cal-cancel"
          @click="close"
        >
          {{ t('common.cancel') }}
        </BtnSecondary>
      </div>
    </template>
  </AppModal>
</template>
