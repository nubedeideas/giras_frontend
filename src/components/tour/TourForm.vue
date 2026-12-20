<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink } from 'vue-router'
import { useToursStore } from '@/stores/tours'
import { useAuthStore } from '@/stores/auth'
import type {
  ChangeApprovalUser,
  ChangeNoticeMode,
  TourFull,
  UpdateTourPayload,
} from '@/composables/useTours'
import { useTmChannel } from '@/composables/useTmChannel'
import {
  useNotificationGroups,
  type NotificationGroupListItem,
} from '@/composables/useNotificationGroups'
import type { DateOrderSetting } from '@/composables/useImportJobs'
import {
  searchSpotifyArtists,
  formatFollowers,
  type SpotifyArtist,
} from '@/composables/useSpotifySearch'
import { useArtistSelection } from '@/composables/useArtistSelection'
import type { Tour, TourStatus } from '@/types'
import BtnPrimary from '@/components/ui/BtnPrimary.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import TourPosterField from '@/components/tour/TourPosterField.vue'
import { alertTimePatch, alertTimeToInput } from '@/utils/showDayAlert'
import { defaultTourZone, zoneOptions } from '@/utils/timezones'
import { ApiError } from '@/utils/apiClient'
import { accessErrorKey, hasApiErrorCode } from '@/utils/notificationErrors'
import {
  BASE_CITY_MAX_IATAS,
  baseCityAmbiguousChoices,
  type BaseCityChoice,
} from '@/utils/baseCity'

/**
 * Formulario de alta y edición de la gira. `compact` va en el panel del header (dentro de
 * `.sidebar-dark`); `page`, en la pestaña «Datos» de Mi Gira (sobre papel, 2 columnas ≥ 1024 px).
 * Solo usa tokens: se adapta a los dos fondos. En `edit`, `tour` es el detalle ya cargado.
 */
const props = withDefaults(
  defineProps<{
    mode: 'create' | 'edit'
    tour?: TourFull | null
    layout?: 'compact' | 'page' | 'modal'
  }>(),
  { tour: null, layout: 'compact' }
)
/** `posterFailed`: alta con cartel en la que la gira se creó pero el cartel no se pudo subir. */
export interface TourSavedInfo {
  posterFailed: boolean
}

const emit = defineEmits<{
  saved: [tour: Tour, info: TourSavedInfo]
  cancel: []
  posterChanged: [url: string | null]
}>()

const { t, locale } = useI18n()
const toursStore = useToursStore()
const groupsApi = useNotificationGroups()
const selection = useArtistSelection()

// ─── Constantes ───────────────────────────────────────────────────────────────

const COLORS = ['#a8d800', '#1a8fff', '#e85d00', '#9b5de5', '#e91e8c', '#1fad5a']

const STATUS_OPTIONS: { value: TourStatus; labelKey: string }[] = [
  { value: 'draft', labelKey: 'tours.statusDraft' },
  { value: 'active', labelKey: 'tours.statusActive' },
  { value: 'completed', labelKey: 'tours.statusCompleted' },
  { value: 'cancelled', labelKey: 'tours.statusCancelled' },
]

const CURRENCIES = ['EUR', 'USD', 'MXN', 'GBP', 'ARS', 'COP', 'CLP', 'BRL']
const DATE_ORDERS: DateOrderSetting[] = ['auto', 'dmy', 'mdy']

const isEdit = computed(() => props.mode === 'edit' && !!props.tour)
const page = computed(() => props.layout === 'page')

// `modal`: dentro de `AppModal` (que ya pone padding y scroll), una columna.
const LAYOUT_CLASSES = {
  compact: {
    root: 'flex-1 min-h-0 flex flex-col',
    body: 'flex-1 overflow-y-auto px-3.5 py-3 space-y-2.5',
    footer: 'border-t border-line flex-shrink-0 px-3.5 py-3',
  },
  page: {
    root: 'bg-bg-3 border border-line rounded p-4 sm:p-6',
    body: 'grid grid-cols-1 lg:grid-cols-2 gap-x-6 gap-y-3',
    footer: 'justify-end mt-6 pt-4 border-t border-line',
  },
  modal: {
    root: '',
    body: 'space-y-2.5',
    footer: 'justify-end mt-5 pt-4 border-t border-line',
  },
} as const
const layoutClasses = computed(() => LAYOUT_CLASSES[props.layout])

// ─── Estado ───────────────────────────────────────────────────────────────────

function emptyForm() {
  return {
    name: '',
    artist_name: '',
    description: '',
    genre: '',
    start_date: '',
    end_date: '',
    start_city: '',
    end_city: '',
    base_city: '',
    status: 'draft' as TourStatus,
    budget: '',
    currency: 'EUR',
    team_size: '' as number | '',
    notes: '',
    contacts_text: '',
    color: COLORS[0],
    default_notification_group: '',
    spotify_artist_id: '',
    spotify_artist_url: '',
    spotify_image_url: '',
    spotify_followers: null as number | null,
    timezone: defaultTourZone(),
  }
}

const form = reactive(emptyForm())
const timezoneOptions = computed(() => zoneOptions(form.timezone))

// F5a: solo admins y si el detalle trae `date_order`.
const dateOrder = reactive({ loaded: false, value: 'auto' as DateOrderSetting })
const showDateOrder = computed(
  () => isEdit.value && !!props.tour?.current_user_is_admin && dateOrder.loaded
)

const showDayAlert = reactive({
  loaded: false,
  enabled: true,
  time: '',
  /** Hora tal como llegó del backend: si no cambia, no se manda ni se valida. */
  initialTime: '',
  defaultTime: '',
  available: true,
})

/**
 * Avisos de cambios (spec 2026-12-19, §5.14): solo en edición y si el detalle trae el campo. El
 * PATCH solo lo manda si cambia (lo cambia únicamente el TM: 403 `tm_only`).
 */
const changeNotices = reactive({
  loaded: false,
  mode: 'automatic' as ChangeNoticeMode,
  initial: 'automatic' as ChangeNoticeMode,
  /** Quién recibe los mensajes de aprobación (C3, `change_approval_user`). */
  approver: null as ChangeApprovalUser | null,
})
const CHANGE_NOTICE_MODES: ChangeNoticeMode[] = ['automatic', 'manual', 'whatsapp_approval']
const CHANGE_NOTICE_LABELS: Record<ChangeNoticeMode, string> = {
  automatic: 'tourForm.changeNotices.automatic',
  manual: 'tourForm.changeNotices.manual',
  whatsapp_approval: 'tourForm.changeNotices.whatsappApproval',
}

/**
 * Modo «Aprobación por WhatsApp» (spec 2026-12-19-conector §7.2): solo se puede elegir con el
 * WhatsApp del TM activo (`GET /tm-actions/channel/`). `null` mientras no se sabe.
 */
const tmChannelApi = useTmChannel()
const authStore = useAuthStore()
const channelActive = ref<boolean | null>(null)
const becomingApprover = ref(false)
const approverError = ref('')
let channelRequest = 0

async function loadChannel() {
  const req = ++channelRequest
  channelActive.value = null
  try {
    const channel = await tmChannelApi.getChannel()
    if (req === channelRequest) channelActive.value = channel?.status === 'active'
  } catch {
    if (req === channelRequest) channelActive.value = false
  }
}

/** La tercera opción, deshabilitada sin canal activo (salvo que ya sea el modo de la gira). */
function modeDisabled(option: ChangeNoticeMode): boolean {
  return (
    option === 'whatsapp_approval' &&
    channelActive.value !== true &&
    changeNotices.initial !== 'whatsapp_approval'
  )
}

const approverIsMe = computed(
  () => !!changeNotices.approver && changeNotices.approver.uuid === authStore.user?.uuid
)
/** El modo guardado es el de aprobación: se dice quién recibe los mensajes. */
const showApprover = computed(
  () =>
    changeNotices.initial === 'whatsapp_approval' &&
    changeNotices.mode === 'whatsapp_approval' &&
    !!changeNotices.approver
)

/** Códigos de `details.change_notice_mode` (lista) → texto i18n; `null` si no hay ninguno conocido. */
function changeModeErrorKey(e: unknown): string | null {
  if (!(e instanceof ApiError) || e.status !== 400) return null
  const raw = e.fieldErrors?.change_notice_mode
  const codes = Array.isArray(raw) ? raw : raw ? [raw] : []
  if (codes.includes('whatsapp_channel_required')) {
    return 'tourForm.changeNotices.errors.channelRequired'
  }
  if (codes.includes('approval_user_not_tm')) return 'tourForm.changeNotices.errors.notTm'
  // Conector apagado en el servidor (C3).
  if (codes.includes('whatsapp_actions_disabled')) {
    return 'tourForm.changeNotices.errors.actionsDisabled'
  }
  return null
}

/** «Recibirlos yo»: el mismo modo desde otro TM con canal activo cambia el aprobador. */
async function becomeApprover() {
  const tour = props.tour
  if (!tour || becomingApprover.value) return
  becomingApprover.value = true
  approverError.value = ''
  try {
    const updated = await toursStore.updateTour(tour.uuid, {
      change_notice_mode: 'whatsapp_approval',
    })
    // El PATCH devuelve el aprobador (`change_approval_user`): el backend lo fija con el usuario.
    // Con el conector apagado y la gira ya en este modo, el backend guarda sin tocar el aprobador
    // (200): si no he pasado a ser yo, se dice en vez de dar un éxito silencioso.
    changeNotices.approver = updated.change_approval_user ?? null
    if (changeNotices.approver?.uuid !== authStore.user?.uuid) {
      approverError.value = t('tourForm.changeNotices.errors.approverUnchanged')
    }
  } catch (e) {
    const key = changeModeErrorKey(e)
    approverError.value = key ? t(key) : errorMessage(e, 'tourForm.saveError')
  } finally {
    becomingApprover.value = false
  }
}

const posterUrl = ref<string | null>(null)
/** Alta: cartel elegido, en local hasta que exista la gira (la subida necesita el uuid). */
const posterFile = ref<File | null>(null)
const notificationGroups = ref<NotificationGroupListItem[]>([])
let groupsRequest = 0

const formError = ref('')
/** Error del campo «Ciudad base» (400 `base_city_unknown`/`_ambiguous`), pintado bajo el campo. */
const baseCityError = ref('')
/** Países a elegir cuando la ciudad existe en varios (400 `base_city_ambiguous`). */
const baseCityOptions = ref<BaseCityChoice[]>([])
/**
 * Última «Ciudad base» guardada según el servidor: el PATCH solo la manda si cambia respecto a
 * esta. Tras guardar, el backend puede devolverla distinta («Barcelona» → «Barcelona, ES»).
 */
const savedBaseCity = ref('')
const saving = ref(false)

function fillFromTour(tour: TourFull) {
  Object.assign(form, emptyForm(), {
    name: tour.name ?? '',
    artist_name: tour.artist_name ?? '',
    description: tour.description ?? '',
    genre: tour.genre ?? '',
    start_date: tour.start_date ?? '',
    end_date: tour.end_date ?? '',
    start_city: tour.start_city ?? '',
    end_city: tour.end_city ?? '',
    base_city: tour.base_city ?? '',
    status: tour.status,
    budget: tour.budget ?? '',
    currency: tour.currency || 'EUR',
    team_size: tour.team_size ?? '',
    notes: tour.notes ?? '',
    contacts_text: tour.contacts_text ?? '',
    color: (tour.settings?.color as string) || COLORS[0],
    default_notification_group: tour.default_notification_group ?? '',
    spotify_artist_id: tour.spotify_artist_id ?? '',
    spotify_artist_url: tour.spotify_artist_url ?? '',
    spotify_image_url: tour.spotify_image_url ?? '',
    spotify_followers: tour.spotify_followers ?? null,
    timezone: tour.timezone || defaultTourZone(),
  })
  savedBaseCity.value = tour.base_city ?? ''
  const time = alertTimeToInput(tour.show_day_alert_time)
  Object.assign(showDayAlert, {
    loaded: true,
    enabled: tour.show_day_alert_enabled ?? true,
    time,
    initialTime: time,
    defaultTime: tour.show_day_alert_default_time ?? '',
    available: tour.show_day_alert_available ?? true,
  })
  approverError.value = ''
  if (tour.change_notice_mode && CHANGE_NOTICE_MODES.includes(tour.change_notice_mode)) {
    Object.assign(changeNotices, {
      loaded: true,
      mode: tour.change_notice_mode,
      initial: tour.change_notice_mode,
      approver: tour.change_approval_user ?? null,
    })
    void loadChannel()
  } else {
    Object.assign(changeNotices, {
      loaded: false,
      mode: 'automatic',
      initial: 'automatic',
      approver: null,
    })
  }
  if (tour.date_order && DATE_ORDERS.includes(tour.date_order)) {
    Object.assign(dateOrder, { loaded: true, value: tour.date_order })
  } else {
    Object.assign(dateOrder, { loaded: false, value: 'auto' })
  }
  posterUrl.value = tour.poster_image ?? null
  // Artista vinculado: con seguidores > 0 queda «listo»; con 0/null se pide el detalle una
  // vez y el total se guarda con «Guardar» (D6).
  if (tour.spotify_artist_id) {
    selection.select({
      id: tour.spotify_artist_id,
      name: tour.artist_name,
      external_urls: {},
      images: [],
      followers: { total: tour.spotify_followers ?? 0 },
      genres: [],
    })
  } else {
    selection.reset()
  }
  void loadGroups(tour.uuid)
}

async function loadGroups(uuid: string) {
  const req = ++groupsRequest
  notificationGroups.value = []
  try {
    const groups = await groupsApi.listGroups(uuid)
    if (req === groupsRequest) notificationGroups.value = groups
  } catch {
    if (req === groupsRequest) notificationGroups.value = []
  }
}

watch(
  () => (props.mode === 'edit' ? props.tour?.uuid : null),
  () => {
    formError.value = ''
    clearBaseCityError()
    if (props.mode === 'edit' && props.tour) fillFromTour(props.tour)
  },
  { immediate: true }
)

// ─── Búsqueda de artista ─────────────────────────────────────────────────────

const artistResults = ref<SpotifyArtist[]>([])
const artistSearching = ref(false)
const artistSearchError = ref(false)
const showDropdown = ref(false)
let debounceTimer: ReturnType<typeof setTimeout> | null = null
let searchRequest = 0

function unlinkArtist() {
  form.spotify_artist_id = ''
  form.spotify_artist_url = ''
  form.spotify_image_url = ''
  form.spotify_followers = null
  selection.reset()
  artistSearchError.value = false
}

function handleArtistInput() {
  if (form.spotify_artist_id) unlinkArtist()
  if (debounceTimer) clearTimeout(debounceTimer)
  artistSearchError.value = false
  const q = form.artist_name.trim()
  if (q.length < 4) {
    searchRequest++
    artistResults.value = []
    artistSearching.value = false
    showDropdown.value = false
    return
  }
  debounceTimer = setTimeout(async () => {
    const req = ++searchRequest
    artistSearching.value = true
    showDropdown.value = true
    try {
      const results = await searchSpotifyArtists(q)
      if (req === searchRequest) artistResults.value = results
    } catch {
      if (req !== searchRequest) return
      artistResults.value = []
      artistSearchError.value = true
    } finally {
      if (req === searchRequest) artistSearching.value = false
    }
  }, 350)
}

function selectArtist(artist: SpotifyArtist) {
  searchRequest++
  form.artist_name = artist.name
  form.spotify_artist_id = String(artist.id)
  form.spotify_artist_url = artist.external_urls.spotify ?? ''
  form.spotify_image_url = artist.images[0]?.url ?? ''
  form.spotify_followers = null
  selection.select(artist)
  showDropdown.value = false
  artistResults.value = []
  artistSearching.value = false
  if (debounceTimer) {
    clearTimeout(debounceTimer)
    debounceTimer = null
  }
}

function closeDropdown() {
  setTimeout(() => {
    showDropdown.value = false
  }, 200)
}

/** Cifra a guardar: la del detalle si llegó; si no, la que ya tenía la gira. */
const followersToSave = computed(() => selection.followers.value ?? form.spotify_followers)

// ─── Guardado ─────────────────────────────────────────────────────────────────

const isFormValid = computed(
  () => form.name.trim().length > 0 && form.artist_name.trim().length > 0
)

function validateDates(): boolean {
  if (form.start_date && form.end_date && form.end_date < form.start_date) {
    formError.value = t('tourForm.datesInvalid')
    return false
  }
  formError.value = ''
  return true
}

const BASE_CITY_UNKNOWN = 'base_city_unknown'

/**
 * Fase 2a: una ciudad base sin aeropuertos da 400 con `details.base_city` y
 * `code=base_city_unknown`. Se pinta bajo el campo con el texto i18n, nunca el código.
 */
function isBaseCityError(e: unknown): boolean {
  if (!(e instanceof ApiError) || e.status !== 400) return false
  return (
    hasApiErrorCode(e, BASE_CITY_UNKNOWN) || (!!e.fieldErrors && 'base_city' in e.fieldErrors)
  )
}

/**
 * Pinta bajo el campo el error de «Ciudad base», si lo es. Ambigua (varios países): texto i18n y
 * un botón por país que rellena «Ciudad, CC» (o por aeropuerto, con el IATA, si el backend no manda
 * `countries`). Devuelve `false` si el error es de otro campo.
 */
function showBaseCityError(e: unknown): boolean {
  const options = baseCityAmbiguousChoices(e)
  if (options) {
    baseCityError.value = t('tourForm.baseCityAmbiguous')
    baseCityOptions.value = options
    return true
  }
  if (!isBaseCityError(e)) return false
  baseCityError.value = t('tourForm.baseCityUnknown')
  baseCityOptions.value = []
  return true
}

/** «LHR, LGW, STN +3»: los IATA de un país, recortados si son muchos. */
function iatasText(iatas: string[]): string {
  const shown = iatas.slice(0, BASE_CITY_MAX_IATAS).join(', ')
  const rest = iatas.length - BASE_CITY_MAX_IATAS
  return rest > 0 ? `${shown} ${t('tourForm.baseCityMoreAirports', { n: rest })}` : shown
}

function clearBaseCityError() {
  baseCityError.value = ''
  baseCityOptions.value = []
}

function pickBaseCity(option: BaseCityChoice) {
  form.base_city = option.value
  clearBaseCityError()
}

function errorMessage(e: unknown, fallbackKey: string): string {
  // 403 `tm_only` / `crew_only_account`: texto i18n, nunca el del backend ni el código crudo.
  const accessKey = accessErrorKey(e)
  if (accessKey) return t(accessKey)
  if (e instanceof ApiError) return e.message || t(fallbackKey)
  return t(fallbackKey)
}

async function submit() {
  if (!isFormValid.value || saving.value || !validateDates()) return
  if (isEdit.value) await submitEdit()
  else await submitCreate()
}

async function submitCreate() {
  saving.value = true
  formError.value = ''
  clearBaseCityError()
  try {
    const tour = await toursStore.createTour(
      {
        name: form.name.trim(),
        artist_name: form.artist_name.trim(),
        description: form.description.trim() || undefined,
        genre: form.genre.trim() || undefined,
        start_date: form.start_date,
        end_date: form.end_date,
        start_city: form.start_city.trim() || undefined,
        end_city: form.end_city.trim() || undefined,
        base_city: form.base_city.trim() || undefined,
        budget: form.budget || undefined,
        currency: form.currency,
        team_size: form.team_size !== '' ? Number(form.team_size) : undefined,
        notes: form.notes.trim() || undefined,
        spotify_artist_url: form.spotify_artist_url || undefined,
        spotify_artist_id: form.spotify_artist_id || undefined,
        spotify_image_url: form.spotify_image_url || undefined,
        spotify_followers: (form.spotify_artist_id && followersToSave.value) || undefined,
        timezone: form.timezone,
      },
      form.color
    )
    // La gira ya existe: un fallo del cartel no la deshace ni se reintenta el alta (sin
    // duplicados). Se avisa y el cartel se puede subir luego desde Mi Gira.
    let posterFailed = false
    let saved = tour
    if (posterFile.value) {
      try {
        saved = await toursStore.uploadPoster(tour.uuid, posterFile.value)
      } catch {
        posterFailed = true
      }
    }
    emit('saved', saved, { posterFailed })
  } catch (e) {
    if (!showBaseCityError(e)) formError.value = errorMessage(e, 'tourForm.createError')
  } finally {
    saving.value = false
  }
}

async function submitEdit() {
  const tour = props.tour
  if (!tour) return
  const showDayTimePatch = showDayAlert.loaded
    ? alertTimePatch(showDayAlert.time, showDayAlert.initialTime)
    : {}
  if (showDayTimePatch === null) {
    formError.value = t('showDayAlert.invalidTime')
    return
  }
  saving.value = true
  formError.value = ''
  clearBaseCityError()
  const payload: UpdateTourPayload = {
    name: form.name.trim(),
    artist_name: form.artist_name.trim(),
    description: form.description.trim(),
    genre: form.genre.trim(),
    start_date: form.start_date,
    end_date: form.end_date,
    start_city: form.start_city.trim(),
    end_city: form.end_city.trim(),
    // Solo si cambió: una ciudad guardada que hoy no valide (catálogo de aeropuertos distinto,
    // ahora ambigua) no debe bloquear la edición de otros campos.
    ...(form.base_city.trim() !== savedBaseCity.value.trim()
      ? { base_city: form.base_city.trim() || null }
      : {}),
    status: form.status,
    budget: form.budget || null,
    currency: form.currency,
    team_size: form.team_size !== '' ? Number(form.team_size) : null,
    notes: form.notes.trim(),
    contacts_text: form.contacts_text.trim(),
    // `settings` completo: el store lo fusiona con el color (el backend sustituye el JSON).
    settings: { ...(tour.settings ?? {}) },
    spotify_artist_url: form.spotify_artist_url || null,
    spotify_artist_id: form.spotify_artist_id || null,
    spotify_image_url: form.spotify_image_url || null,
    spotify_followers: form.spotify_artist_id ? (followersToSave.value ?? null) : null,
    default_notification_group: form.default_notification_group || null,
    timezone: form.timezone,
    ...(showDayAlert.loaded
      ? { show_day_alert_enabled: showDayAlert.enabled, ...showDayTimePatch }
      : {}),
    ...(showDateOrder.value ? { date_order: dateOrder.value } : {}),
    ...(changeNotices.loaded && changeNotices.mode !== changeNotices.initial
      ? { change_notice_mode: changeNotices.mode }
      : {}),
  }
  try {
    const updated = await toursStore.updateTour(tour.uuid, payload, form.color)
    // El PATCH (TourUpdateSerializer) trae el uuid del grupo, no su nombre: se resuelve con la
    // lista ya cargada para que la UI no enseñe un nombre viejo hasta la próxima recarga.
    const groupName = form.default_notification_group
      ? (notificationGroups.value.find((g) => g.uuid === form.default_notification_group)?.name ??
        null)
      : null
    const inStore = toursStore.tours.find((x) => x.uuid === tour.uuid)
    if (inStore) inStore.default_notification_group_name = groupName
    updated.default_notification_group_name = groupName
    // La ciudad base vuelve normalizada (p. ej. «Barcelona, ES»): el formulario enseña esa.
    if ('base_city' in payload) {
      const serverCity = (inStore ?? updated).base_city ?? ''
      form.base_city = serverCity
      savedBaseCity.value = serverCity
    }
    if (payload.change_notice_mode) {
      changeNotices.initial = payload.change_notice_mode
      // Quien elige el modo pasa a ser el aprobador: lo trae la respuesta del PATCH.
      changeNotices.approver = updated.change_approval_user ?? null
    }
    emit('saved', inStore ?? updated, { posterFailed: false })
  } catch (e) {
    // F5a: un `date_order` rechazado llega como error del campo (`details.date_order`).
    if (showBaseCityError(e)) {
      // Pintado bajo el campo.
    } else if (
      e instanceof ApiError &&
      e.status === 400 &&
      e.fieldErrors &&
      'date_order' in e.fieldErrors
    ) {
      formError.value = t('dateOrderSetting.invalid')
    } else if (
      e instanceof ApiError &&
      e.status === 400 &&
      e.fieldErrors &&
      'change_notice_mode' in e.fieldErrors
    ) {
      formError.value = t(changeModeErrorKey(e) ?? 'tourForm.saveError')
    } else {
      formError.value = errorMessage(e, 'tourForm.saveError')
    }
  } finally {
    saving.value = false
  }
}

function onPosterChanged(url: string | null) {
  posterUrl.value = url
  emit('posterChanged', url)
}

// ─── Clases ───────────────────────────────────────────────────────────────────

const LABEL = 'text-[11px] font-bold text-ink-2 tracking-[0.5px] uppercase block mb-1'
const FIELD =
  'w-full min-h-[44px] lg:min-h-0 bg-glass border border-line rounded-sm px-2.5 py-1.5 text-ink text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-olive transition-colors placeholder:text-ink-4'
const TEXTAREA =
  'w-full bg-glass border border-line rounded-sm px-2.5 py-1.5 text-ink text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-olive transition-colors resize-none placeholder:text-ink-4'
</script>

<template>
  <div
    :class="layoutClasses.root"
    data-testid="tour-form"
    :data-layout="layout"
  >
    <div
      :class="layoutClasses.body"
    >
      <!-- ═════════════ Columna 1: datos generales ═════════════ -->
      <div class="space-y-2.5">
        <div>
          <label
            for="tour-form-name"
            :class="LABEL"
          >{{ t('modal.tourName') }} *</label>
          <input
            id="tour-form-name"
            v-model="form.name"
            :placeholder="t('modal.tourNamePh')"
            :class="FIELD"
          >
        </div>

        <!-- Artista + búsqueda -->
        <div>
          <label
            for="tour-form-artist"
            :class="LABEL"
          >{{ t('modal.artist') }} *</label>
          <div class="relative">
            <input
              id="tour-form-artist"
              v-model="form.artist_name"
              :placeholder="t('modal.artistPh')"
              :class="[FIELD, form.spotify_artist_id || artistSearching ? 'pr-8' : '']"
              autocomplete="off"
              @input="handleArtistInput"
              @blur="closeDropdown"
            >
            <div
              v-if="artistSearching"
              class="absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
            >
              <svg
                class="animate-spin text-ink-4"
                width="12"
                height="12"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  stroke-width="3"
                  stroke-dasharray="31.4 31.4"
                  stroke-linecap="round"
                />
              </svg>
            </div>
            <!-- Resultados -->
            <div
              v-if="showDropdown && !artistSearchError"
              class="absolute left-0 right-0 top-full mt-1 bg-bg-3 border border-line rounded-sm overflow-hidden z-[60]"
              style="box-shadow: 0 8px 24px var(--shadow-md)"
              data-testid="tour-form-artist-results"
            >
              <div
                v-if="artistSearching && !artistResults.length"
                class="px-3 py-3 text-[13px] text-ink-2 text-center"
              >
                {{ t('artist.searching') }}
              </div>
              <template v-else-if="artistResults.length">
                <button
                  v-for="artist in artistResults"
                  :key="artist.id"
                  type="button"
                  class="w-full min-h-[44px] flex items-center gap-2.5 px-2.5 py-2 hover:bg-glass-hover transition-colors cursor-pointer border-none bg-transparent text-left border-b border-line last:border-b-0"
                  @mousedown.prevent="selectArtist(artist)"
                >
                  <div
                    class="w-7 h-7 rounded-full flex-shrink-0 overflow-hidden bg-glass-2 border border-line flex items-center justify-center"
                  >
                    <img
                      v-if="artist.images[0]"
                      :src="artist.images[0].url"
                      :alt="artist.name"
                      class="w-full h-full object-cover"
                    >
                    <svg
                      v-else
                      width="10"
                      height="10"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      stroke-width="1.5"
                      class="text-ink-4"
                      aria-hidden="true"
                    >
                      <path d="M9 18V5l12-2v13" /><circle
                        cx="6"
                        cy="18"
                        r="3"
                      /><circle
                        cx="18"
                        cy="16"
                        r="3"
                      />
                    </svg>
                  </div>
                  <div class="flex-1 min-w-0">
                    <p class="text-[14px] font-medium text-ink truncate leading-snug">
                      {{ artist.name }}
                    </p>
                    <p
                      v-if="(artist.followers.total ?? 0) > 0"
                      class="text-[12px] text-ink-2 leading-tight font-time tnum"
                    >
                      {{
                        t('artist.followersSpotify', {
                          count: formatFollowers(artist.followers.total ?? 0, locale),
                        })
                      }}
                    </p>
                    <p
                      v-else-if="artist.genres.length"
                      class="text-[12px] text-ink-2 leading-tight truncate"
                    >
                      {{ artist.genres.slice(0, 2).join(' · ') }}
                    </p>
                  </div>
                </button>
              </template>
              <div
                v-else
                class="px-3 py-3 text-[13px] text-ink-2 text-center"
              >
                {{ t('artist.noResults') }}
              </div>
            </div>
          </div>
          <template v-if="artistSearchError">
            <p class="text-[12px] text-failed-fg mt-1">
              {{ t('artist.searchError') }}
            </p>
            <p class="text-[12px] text-ink-2 mt-0.5">
              {{ t('artist.searchErrorHint') }}
            </p>
          </template>
          <!-- Artista vinculado -->
          <div
            v-if="form.spotify_artist_id"
            class="flex flex-wrap items-center gap-1.5 mt-1"
            aria-live="polite"
            data-testid="tour-form-artist-linked"
          >
            <svg
              viewBox="0 0 24 24"
              width="12"
              height="12"
              fill="none"
              stroke="currentColor"
              stroke-width="2"
              stroke-linecap="round"
              stroke-linejoin="round"
              class="flex-shrink-0 text-olive"
              role="img"
              :aria-label="t('artist.linked')"
            >
              <title>{{ t('artist.linked') }}</title>
              <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71" />
              <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71" />
            </svg>
            <StatusBadge
              v-if="selection.state.value === 'loading'"
              status="scheduled"
              size="sm"
              :label="t('artist.followersLoading')"
            />
            <span
              v-else-if="selection.state.value === 'ready' && selection.followers.value"
              class="inline-flex items-center gap-1 text-[12px] text-ink"
            >
              <svg
                viewBox="0 0 24 24"
                width="11"
                height="11"
                fill="currentColor"
                class="flex-shrink-0 text-ink-2"
                aria-hidden="true"
              >
                <path
                  d="M12 0C5.4 0 0 5.4 0 12s5.4 12 12 12 12-5.4 12-12S18.66 0 12 0zm5.521 17.34c-.24.359-.66.48-1.021.24-2.82-1.74-6.36-2.101-10.561-1.141-.418.122-.779-.179-.899-.539-.12-.421.18-.78.54-.9 4.56-1.021 8.52-.6 11.64 1.32.42.18.479.659.301 1.02zm1.44-3.3c-.301.42-.841.6-1.262.3-3.239-1.98-8.159-2.58-11.939-1.38-.479.12-1.02-.12-1.14-.6-.12-.48.12-1.021.6-1.141C9.6 9.9 15 10.561 18.72 12.84c.361.181.54.78.241 1.2zm.12-3.36C15.24 8.4 8.82 8.16 5.16 9.301c-.6.179-1.2-.181-1.38-.721-.18-.601.18-1.2.72-1.381 4.26-1.26 11.28-1.02 15.721 1.621.539.3.719 1.02.419 1.56-.299.421-1.02.599-1.559.3z"
                />
              </svg>
              <span class="font-time tnum">{{
                t('artist.followersSpotify', {
                  count: formatFollowers(selection.followers.value, locale),
                })
              }}</span>
            </span>
            <span
              v-else
              class="text-[12px] text-ink-2"
            >{{ t('artist.followersUnavailable') }}</span>
            <button
              type="button"
              class="ml-auto min-h-[44px] lg:min-h-0 text-[12px] text-ink-2 hover:text-ink underline cursor-pointer border-none bg-transparent px-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive rounded-sm"
              data-testid="tour-form-artist-unlink"
              @click="unlinkArtist"
            >
              {{ t('artist.unlink') }}
            </button>
          </div>
        </div>

        <div>
          <label
            for="tour-form-genre"
            :class="LABEL"
          >{{ t('modal.genre') }}</label>
          <input
            id="tour-form-genre"
            v-model="form.genre"
            :placeholder="t('modal.genrePh')"
            :class="FIELD"
          >
        </div>

        <div>
          <label
            for="tour-form-description"
            :class="LABEL"
          >{{ t('modal.description') }}</label>
          <textarea
            id="tour-form-description"
            v-model="form.description"
            :placeholder="t('modal.descriptionPh')"
            rows="2"
            :class="TEXTAREA"
          />
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div>
            <label
              for="tour-form-start"
              :class="LABEL"
            >{{ t('modal.startDate') }}</label>
            <input
              id="tour-form-start"
              v-model="form.start_date"
              type="date"
              :class="[FIELD, 'font-time tnum']"
            >
          </div>
          <div>
            <label
              for="tour-form-end"
              :class="LABEL"
            >{{ t('modal.endDate') }}</label>
            <input
              id="tour-form-end"
              v-model="form.end_date"
              type="date"
              :class="[FIELD, 'font-time tnum']"
            >
          </div>
        </div>

        <div class="grid grid-cols-2 gap-2">
          <div>
            <label
              for="tour-form-start-city"
              :class="LABEL"
            >{{ t('tourForm.startCity') }}</label>
            <input
              id="tour-form-start-city"
              v-model="form.start_city"
              maxlength="100"
              :placeholder="t('tourForm.cityPh')"
              :class="FIELD"
              data-testid="tour-form-start-city"
            >
          </div>
          <div>
            <label
              for="tour-form-end-city"
              :class="LABEL"
            >{{ t('tourForm.endCity') }}</label>
            <input
              id="tour-form-end-city"
              v-model="form.end_city"
              maxlength="100"
              :placeholder="t('tourForm.cityPh')"
              :class="FIELD"
              data-testid="tour-form-end-city"
            >
          </div>
        </div>

        <div>
          <label
            for="tour-form-base-city"
            :class="LABEL"
          >{{ t('tourForm.baseCity') }}</label>
          <input
            id="tour-form-base-city"
            v-model="form.base_city"
            maxlength="100"
            :placeholder="t('tourForm.baseCityPlaceholder')"
            :class="FIELD"
            :aria-invalid="baseCityError ? 'true' : undefined"
            aria-describedby="tour-form-base-city-hint"
            data-testid="tour-form-base-city"
            @input="clearBaseCityError"
          >
          <p
            id="tour-form-base-city-hint"
            class="text-[13px] text-ink-2 mt-1"
          >
            {{ t('tourForm.baseCityHint') }}
          </p>
          <p
            v-if="baseCityError"
            class="text-[13px] text-failed-fg mt-1"
            role="alert"
            data-testid="tour-form-base-city-error"
          >
            {{ baseCityError }}
          </p>
          <ul
            v-if="baseCityOptions.length"
            class="flex flex-wrap gap-2 mt-2"
            :aria-label="t('tourForm.baseCityOptionsLabel')"
            data-testid="tour-form-base-city-options"
          >
            <li
              v-for="option in baseCityOptions"
              :key="option.key"
            >
              <button
                type="button"
                class="min-h-[44px] lg:min-h-0 px-3 py-1.5 rounded-sm border border-line bg-bg-3 text-[13px] text-ink hover:border-olive focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive transition-colors"
                :data-testid="`tour-form-base-city-option-${option.key}`"
                @click="pickBaseCity(option)"
              >
                <span class="font-semibold">{{ option.label }}</span>
                <span
                  v-if="option.iatas.length"
                  class="font-time tnum text-ink-2"
                  data-testid="tour-form-base-city-option-iatas"
                > · {{ iatasText(option.iatas) }}</span>
              </button>
            </li>
          </ul>
        </div>

        <div>
          <label
            for="tour-form-timezone"
            :class="LABEL"
          >{{ t('modal.timezone') }}</label>
          <select
            id="tour-form-timezone"
            v-model="form.timezone"
            data-testid="tour-form-timezone"
            :class="[FIELD, 'cursor-pointer']"
          >
            <option
              v-for="tz in timezoneOptions"
              :key="tz"
              :value="tz"
            >
              {{ tz }}
            </option>
          </select>
          <p class="text-[12px] text-ink-2 mt-1">
            {{ t('modal.timezoneHelp') }}
          </p>
        </div>

        <div v-if="isEdit">
          <label
            for="tour-form-status"
            :class="LABEL"
          >{{ t('modal.status') }}</label>
          <select
            id="tour-form-status"
            v-model="form.status"
            data-testid="tour-form-status"
            :class="[FIELD, 'cursor-pointer']"
          >
            <option
              v-for="s in STATUS_OPTIONS"
              :key="s.value"
              :value="s.value"
            >
              {{ t(s.labelKey) }}
            </option>
          </select>
        </div>

        <div class="grid grid-cols-[1fr_96px] gap-2">
          <div>
            <label
              for="tour-form-budget"
              :class="LABEL"
            >{{ t('modal.budget') }}</label>
            <input
              id="tour-form-budget"
              v-model="form.budget"
              type="number"
              min="0"
              step="0.01"
              :placeholder="t('modal.budgetPh')"
              :class="[FIELD, 'font-time tnum']"
            >
          </div>
          <div>
            <label
              for="tour-form-currency"
              :class="LABEL"
            >{{ t('modal.currency') }}</label>
            <select
              id="tour-form-currency"
              v-model="form.currency"
              :class="[FIELD, 'cursor-pointer']"
            >
              <option
                v-for="c in CURRENCIES"
                :key="c"
                :value="c"
              >
                {{ c }}
              </option>
            </select>
          </div>
        </div>

        <div>
          <label
            for="tour-form-team-size"
            :class="LABEL"
          >{{ t('modal.teamSize') }}</label>
          <input
            id="tour-form-team-size"
            v-model.number="form.team_size"
            type="number"
            min="1"
            max="500"
            :placeholder="t('modal.teamSizePh')"
            :class="[FIELD, 'font-time tnum']"
          >
        </div>

        <div>
          <p :class="LABEL">
            {{ t('modal.color') }}
          </p>
          <div class="flex flex-wrap gap-1">
            <button
              v-for="c in COLORS"
              :key="c"
              type="button"
              class="w-11 h-11 lg:w-7 lg:h-7 flex items-center justify-center rounded-full cursor-pointer border-none bg-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive"
              :aria-label="c"
              :aria-pressed="form.color === c"
              @click="form.color = c"
            >
              <span
                class="w-5 h-5 rounded-full border-2 transition-transform"
                :class="form.color === c ? 'border-ink scale-110' : 'border-transparent scale-100'"
                :style="{ background: c }"
              />
            </button>
          </div>
        </div>
      </div>

      <!-- ═════════════ Columna 2: notas y edición ═════════════ -->
      <div class="space-y-2.5">
        <div>
          <label
            for="tour-form-notes"
            :class="LABEL"
          >{{ t('modal.notes') }}</label>
          <textarea
            id="tour-form-notes"
            v-model="form.notes"
            :placeholder="t('modal.notesPh')"
            :rows="page ? 4 : 2"
            :class="TEXTAREA"
          />
        </div>

        <template v-if="isEdit">
          <!-- F5a: orden de las fechas de los documentos (solo admin) -->
          <div v-if="showDateOrder">
            <label
              for="tour-form-date-order"
              :class="LABEL"
            >{{ t('dateOrderSetting.tourLabel') }}</label>
            <select
              id="tour-form-date-order"
              v-model="dateOrder.value"
              data-testid="tour-form-date-order"
              aria-describedby="tour-form-date-order-help"
              :class="[FIELD, 'cursor-pointer']"
            >
              <option
                v-for="o in DATE_ORDERS"
                :key="o"
                :value="o"
              >
                {{ t(`dateOrderSetting.${o}`) }}
              </option>
            </select>
            <p
              id="tour-form-date-order-help"
              class="text-[12px] text-ink-2 mt-1"
            >
              {{ t('dateOrderSetting.help') }}
            </p>
          </div>

          <div>
            <label
              for="tour-form-default-group"
              :class="LABEL"
            >{{ t('tourForm.defaultGroup') }}</label>
            <select
              id="tour-form-default-group"
              v-model="form.default_notification_group"
              data-testid="tour-form-default-group"
              :class="[FIELD, 'cursor-pointer']"
            >
              <option value="">
                {{ t('tourForm.noDefaultGroup') }}
              </option>
              <option
                v-for="g in notificationGroups"
                :key="g.uuid"
                :value="g.uuid"
              >
                {{ g.name }}{{ g.tour ? '' : ` ${t('tourForm.global')}` }}
              </option>
            </select>
            <p class="text-[12px] text-ink-2 mt-1">
              {{ t('tourForm.defaultGroupHelp') }}
            </p>
          </div>

          <!-- Avisos de cambios (spec 2026-12-19, §5.14) -->
          <fieldset
            v-if="changeNotices.loaded"
            class="space-y-2 border-none p-0 m-0"
            data-testid="change-notice-mode"
          >
            <legend class="text-[11px] font-bold text-ink-2 tracking-[0.5px] uppercase mb-2">
              {{ t('tourForm.changeNotices.title') }}
            </legend>
            <div
              v-for="option in CHANGE_NOTICE_MODES"
              :key="option"
            >
              <label
                class="flex items-start gap-2.5 min-h-[44px] rounded-sm border px-3 py-2.5 transition-colors"
                :class="[
                  changeNotices.mode === option ? 'border-olive bg-acid-dim' : 'border-line bg-glass',
                  modeDisabled(option) ? 'cursor-not-allowed' : 'cursor-pointer',
                ]"
                :data-testid="`change-notice-mode-${option}`"
              >
                <input
                  v-model="changeNotices.mode"
                  type="radio"
                  name="change-notice-mode"
                  :value="option"
                  :disabled="modeDisabled(option)"
                  class="mt-1 accent-[var(--olive)] focus-visible:ring-2 focus-visible:ring-olive disabled:opacity-50"
                >
                <span
                  class="text-[14px] leading-snug"
                  :class="modeDisabled(option) ? 'text-ink-2' : 'text-ink'"
                >
                  {{ t(CHANGE_NOTICE_LABELS[option]) }}
                  <span
                    v-if="option === 'automatic'"
                    class="ml-1 inline-block text-[12px] font-semibold text-olive"
                  >{{ t('tourForm.changeNotices.recommended') }}</span>
                </span>
              </label>
              <p
                v-if="option === 'whatsapp_approval' && modeDisabled(option) && channelActive === false"
                class="text-[12px] text-ink-2 mt-1 pl-1"
                data-testid="change-notice-needs-channel"
              >
                <RouterLink
                  :to="{ path: '/settings', query: { tab: 'general' } }"
                  class="inline-flex items-center min-h-[44px] lg:min-h-0 font-semibold text-olive hover:text-olive-strong"
                >
                  {{ t('tourForm.changeNotices.needsChannel') }} →
                </RouterLink>
              </p>
              <div
                v-if="option === 'whatsapp_approval' && showApprover"
                class="text-[12px] text-ink-2 mt-1 pl-1 flex flex-wrap items-center gap-x-2"
                data-testid="change-notice-approver"
              >
                <span>{{
                  approverIsMe
                    ? t('tourForm.changeNotices.approverYou')
                    : t('tourForm.changeNotices.approver', { name: changeNotices.approver?.name })
                }}</span>
                <button
                  v-if="!approverIsMe && channelActive"
                  type="button"
                  class="min-h-[44px] lg:min-h-0 font-semibold text-olive hover:text-olive-strong bg-transparent border-none cursor-pointer p-0 disabled:opacity-50 disabled:cursor-not-allowed"
                  :disabled="becomingApprover"
                  data-testid="change-notice-become-approver"
                  @click="becomeApprover"
                >
                  {{ t('tourForm.changeNotices.becomeApprover') }}
                </button>
              </div>
              <p
                v-if="option === 'whatsapp_approval' && approverError"
                class="text-[12px] text-failed-fg mt-1 pl-1"
                role="alert"
                data-testid="change-notice-approver-error"
              >
                {{ approverError }}
              </p>
            </div>
            <p class="text-[12px] text-ink-2 leading-relaxed">
              {{ t('tourForm.changeNotices.help') }}
            </p>
          </fieldset>

          <!-- Alerta del día de show -->
          <div
            v-if="showDayAlert.loaded"
            class="space-y-2"
            data-testid="show-day-alert-config"
          >
            <p class="text-[11px] font-bold text-ink-2 tracking-[0.5px] uppercase">
              {{ t('showDayAlert.title') }}
            </p>
            <button
              type="button"
              role="switch"
              :aria-checked="showDayAlert.enabled"
              class="w-full min-h-[44px] lg:min-h-0 flex items-center gap-2.5 bg-transparent border-none p-0 cursor-pointer text-left"
              @click="showDayAlert.enabled = !showDayAlert.enabled"
            >
              <span
                class="relative w-7 h-4 rounded-full flex-shrink-0 border transition-colors"
                :class="showDayAlert.enabled ? 'bg-acid border-line-acid' : 'bg-glass-2 border-line'"
              >
                <span
                  class="absolute top-[1px] w-3 h-3 rounded-full transition-all"
                  :class="showDayAlert.enabled ? 'left-[13px] bg-night' : 'left-[1px] bg-ink-3'"
                />
              </span>
              <span class="text-[14px] text-ink-2">{{ t('showDayAlert.enabled') }}</span>
            </button>
            <div>
              <label
                for="show-day-alert-time"
                class="text-[12px] text-ink-2 block mb-1"
              >{{ t('showDayAlert.time') }}</label>
              <!-- Con la alerta apagada sigue editable para poder corregir o limpiar la hora -->
              <input
                id="show-day-alert-time"
                v-model="showDayAlert.time"
                type="time"
                step="900"
                class="w-full min-h-[44px] lg:min-h-0 bg-glass border border-line rounded-sm px-2.5 py-1.5 text-[14px] outline-none focus-visible:ring-2 focus-visible:ring-olive transition-colors font-time tnum"
                :class="showDayAlert.enabled ? 'text-ink' : 'text-ink-2'"
              >
              <div class="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 mt-1">
                <p
                  v-if="showDayAlert.defaultTime"
                  class="text-[12px] text-ink-2"
                >
                  {{ t('showDayAlert.timeDefault', { time: showDayAlert.defaultTime }) }}
                </p>
                <button
                  v-if="showDayAlert.time"
                  type="button"
                  data-testid="show-day-alert-use-default"
                  class="min-h-[44px] lg:min-h-0 text-[12px] text-olive hover:text-olive-strong bg-transparent border-none p-0 cursor-pointer hover:underline"
                  @click="showDayAlert.time = ''"
                >
                  {{ t('showDayAlert.useDefault') }}
                </button>
              </div>
            </div>
            <p class="text-[12px] text-ink-2 leading-relaxed">
              {{ t('showDayAlert.help') }}
            </p>
            <p
              v-if="!showDayAlert.available"
              class="text-[12px] text-pending-fg bg-pending-bg rounded-sm px-2.5 py-1.5 leading-relaxed"
            >
              {{ t('showDayAlert.pendingApproval') }}
            </p>
          </div>

          <div>
            <label
              for="tour-form-contacts"
              :class="LABEL"
            >{{ t('tourForm.contactsText') }}</label>
            <textarea
              id="tour-form-contacts"
              v-model="form.contacts_text"
              :placeholder="t('tourForm.contactsTextPh')"
              :rows="page ? 4 : 3"
              :class="TEXTAREA"
              data-testid="tour-form-contacts"
            />
            <p class="text-[12px] text-ink-2 mt-1">
              {{ t('tourForm.welcomeHelp') }}
            </p>
          </div>

          <TourPosterField
            v-if="tour"
            :tour-uuid="tour.uuid"
            :poster-url="posterUrl"
            @changed="onPosterChanged"
          />
        </template>
        <TourPosterField
          v-else
          @file-selected="(file) => (posterFile = file)"
        />

        <p
          v-if="formError"
          class="text-[13px] text-failed-fg"
          role="alert"
          data-testid="tour-form-error"
        >
          {{ formError }}
        </p>
      </div>
    </div>

    <!-- Pie -->
    <div
      class="flex gap-2"
      :class="layoutClasses.footer"
    >
      <BtnSecondary
        type="button"
        :class="layout === 'compact' ? 'order-2' : ''"
        @click="emit('cancel')"
      >
        {{ t('common.cancel') }}
      </BtnSecondary>
      <BtnPrimary
        type="button"
        class="disabled:opacity-40 disabled:cursor-not-allowed"
        :class="layout === 'compact' ? 'flex-1 justify-center order-1' : ''"
        :disabled="!isFormValid || saving"
        data-testid="tour-form-submit"
        @click="submit"
      >
        <template v-if="saving">
          {{ isEdit ? t('tourForm.saving') : t('tourForm.creating') }}
        </template>
        <template v-else>
          {{ isEdit ? t('common.save') : t('tours.create') }}
        </template>
      </BtnPrimary>
    </div>
  </div>
</template>
