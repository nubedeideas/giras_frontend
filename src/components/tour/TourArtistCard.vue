<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { DateTime } from 'luxon'
import { Translation as I18nT, useI18n } from 'vue-i18n'
import type { ArtistSnapshot, TourAudienceCity, TourFull } from '@/composables/useTours'
import { formatFollowers } from '@/composables/useSpotifySearch'
import { refreshArtistSnapshot } from '@/composables/useArtistSnapshot'
import { formatRelativeTime } from '@/utils/relativeTime'
import { useAuthStore } from '@/stores/auth'
import {
  artistRefreshErrorKey,
  careerLabelKey,
  countryName,
  fansTable,
  formatNextRefresh,
  formatShortDate,
  formatSignedPct,
  groupAudience,
  momentDelta,
  nextRefreshFromError,
  type FansColumn,
} from '@/utils/artistSnapshot'
import type { BadgeStatus } from '@/utils/statusBadge'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'

/**
 * Card «Artista» de Mi Gira › Datos (spec 2026-12-02 y su anexo). Con `artist_snapshot` nulo
 * (proveedor Spotify, sin token o artista manual) pinta lo mismo que antes y no hace ninguna
 * petición. Con snapshot de Chartmetric es un resumen de tres bloques: cabecera (país, géneros,
 * rank, etapa de carrera, agencia y sello), «Fans en la gira» (una tabla métricas × momentos de
 * `moments`, o «Hoy» sin puntos) y «Audiencia en los países de la gira» (`tour_audience`). Sin
 * enlaces ni «Dónde le escuchan más» (cambio de Oscar 2026-12-02). «Actualizar» (POST
 * /tours/{uuid}/artist/refresh/) solo para superusuario: el TM nunca lo ve, aunque sea admin.
 */
const props = defineProps<{
  tour: TourFull
}>()
const emit = defineEmits<{
  /** uuid de la gira capturado al iniciar el refresco y el snapshot nuevo. */
  refreshed: [tourUuid: string, snapshot: ArtistSnapshot]
}>()

interface NextRefreshLabel {
  keypath: string
  when: string
}

const { t, locale } = useI18n()
const authStore = useAuthStore()
const isSuperuser = computed(() => authStore.user?.is_superuser === true)

// Snapshot local tras un refresco (o un 409 «demasiado pronto»); se descarta al cambiar de gira.
const override = ref<ArtistSnapshot | null>(null)
const refreshing = ref(false)
const errorKey = ref<string | null>(null)
const errorNextRefresh = ref<NextRefreshLabel | null>(null)
const refreshedNotice = ref(false)
let noticeTimer: ReturnType<typeof setTimeout> | null = null
let request = 0

watch(
  () => props.tour.uuid,
  () => {
    request++
    override.value = null
    refreshing.value = false
    errorKey.value = null
    errorNextRefresh.value = null
    refreshedNotice.value = false
  }
)
// El detalle nuevo (p. ej. tras el `refreshed` que aplica `TourView`) manda sobre el override.
watch(
  () => props.tour.artist_snapshot,
  () => {
    override.value = null
  }
)

// Reloj para que «Actualizar» se habilite solo al pasar `next_refresh_at` con la pestaña abierta.
const now = ref(Date.now())
let clock: ReturnType<typeof setInterval> | null = null
onMounted(() => {
  clock = setInterval(() => {
    now.value = Date.now()
  }, 30_000)
})

onBeforeUnmount(() => {
  if (noticeTimer) clearTimeout(noticeTimer)
  if (clock) clearInterval(clock)
})

const snapshot = computed<ArtistSnapshot | null>(
  () => override.value ?? props.tour.artist_snapshot ?? null
)
const data = computed(() => (snapshot.value?.status === 'ready' ? snapshot.value.data : null))

const empty = computed(() => t('tourHub.details.empty'))

const imageUrl = computed(() => data.value?.image_url || props.tour.spotify_image_url || null)

const placeLine = computed(() => {
  const d = data.value
  if (!d) return ''
  const parts = [d.current_city || d.hometown_city, countryName(d.country_code, locale.value)]
  return parts.filter((x): x is string => !!x).join(' · ')
})

const genresLine = computed(() => {
  const genres = data.value?.genres?.filter(Boolean).slice(0, 3) ?? []
  return genres.length ? genres.join(' · ') : props.tour.genre || empty.value
})


const updatedAgo = computed(() => {
  const iso = snapshot.value?.fetched_at
  return iso ? formatRelativeTime(iso, locale.value, t('artistData.justNow')) : ''
})

/** «Podrás actualizar {when}» (relativo) o «Podrás actualizar el {when}» (fecha corta). */
function nextRefreshLabel(iso: string | null | undefined): NextRefreshLabel | null {
  const next = formatNextRefresh(iso, locale.value)
  if (!next) return null
  return {
    keypath: next.kind === 'date' ? 'artistData.nextRefreshOn' : 'artistData.nextRefresh',
    when: next.text,
  }
}

const showButton = computed(() => isSuperuser.value && snapshot.value !== null)
/** `can_refresh` del backend, o `next_refresh_at` ya pasado (la pestaña lleva rato abierta). */
const refreshAllowed = computed(() => {
  const snap = snapshot.value
  if (!isSuperuser.value || !snap) return false
  if (snap.can_refresh) return true
  const next = snap.next_refresh_at ? Date.parse(snap.next_refresh_at) : NaN
  return Number.isFinite(next) && next <= now.value
})
const canRefresh = computed(() => refreshAllowed.value && !refreshing.value)
const nextRefreshHelp = computed(() =>
  snapshot.value && !refreshAllowed.value && !refreshing.value
    ? nextRefreshLabel(snapshot.value.next_refresh_at)
    : null
)

// ─── Cabecera: etapa de carrera, agencia y sello ─────────────────────────────

const careerLabel = computed(() => {
  const keys = careerLabelKey(data.value?.career_stage, data.value?.career_trend)
  if (!keys) return null
  return keys.trend ? `${t(keys.stage)} · ${t(keys.trend)}` : t(keys.stage)
})

const agencyLine = computed(() => {
  const d = data.value
  if (!d) return ''
  const parts: string[] = []
  if (d.booking_agent?.trim()) parts.push(t('artistData.bookingAgent', { name: d.booking_agent }))
  if (d.record_label?.trim()) parts.push(t('artistData.recordLabel', { name: d.record_label }))
  return parts.join(' · ')
})

// ─── Fans en la gira: métricas × momentos (`moments`) ────────────────────────

// Sin puntos capturados, columna «Hoy» con el snapshot; si Chartmetric no trae `sp_followers`,
// vale el de la gira (el alta lo saca de `/stat/spotify`).
const fans = computed(() =>
  fansTable(snapshot.value, props.tour.spotify_followers, DateTime.fromMillis(now.value), {
    timeZone: props.tour.timezone,
    endDate: props.tour.end_date,
  })
)

function columnLabel(col: FansColumn): string {
  return col.key === 'today' ? t('artistData.moments.today') : t(`artistData.moments.${col.key}`)
}

function columnDate(col: FansColumn): string {
  if (col.state === 'captured') return formatShortDate(col.date, locale.value)
  if (col.state === 'pending') {
    return t('artistData.moments.expected', { date: formatShortDate(col.date, locale.value) })
  }
  return col.state === 'skipped' ? t('artistData.moments.skipped') : ''
}

function fansCell(v: number | null): string {
  return v === null ? t('artistData.moments.skipped') : formatFollowers(v, locale.value)
}

const nextMoment = computed(() => formatShortDate(fans.value.nextExpectedOn, locale.value))

/** Variación de oyentes desde el punto «al crear» (sin él, «desde que creaste» no sería cierto). */
const listenersDelta = computed(() => {
  const d = momentDelta(snapshot.value?.moments, 'sp_monthly_listeners')
  if (!d || d.pct === null || d.fromMoment !== 'created') return null
  // Sobre el porcentaje ya redondeado: −0,04 % se pinta «0,0 %» y no debe salir en ámbar.
  const rounded = Math.round(d.pct * 10) / 10
  const status: BadgeStatus = rounded > 0 ? 'sent' : rounded < 0 ? 'pending' : 'off'
  return {
    status,
    label: t('artistData.moments.delta', { pct: formatSignedPct(d.pct, locale.value) }),
  }
})

// ─── Audiencia en los países de la gira (`tour_audience`) ────────────────────

const audience = computed(() => (data.value ? (snapshot.value?.tour_audience ?? null) : null))
const audienceGroups = computed(() => {
  const aud = audience.value
  if (!aud) return []
  return groupAudience(aud.countries, aud.cities)
    .map((g) => ({ ...g, cities: visibleCities(g.cities) }))
    .filter((g) => g.country || g.cities.length)
})

function showsLabel(n: number): string {
  return t('artistData.audience.shows', { n }, n)
}

function listenersLabel(n: number): string {
  return t('artistData.audience.listeners', { n: formatFollowers(n, locale.value) })
}

/** Con `unavailable` solo se pintan las ciudades con cifra (top 5 de `sp_where_people_listen`). */
function visibleCities(cities: TourAudienceCity[]): TourAudienceCity[] {
  if (audience.value?.status === 'ready') return cities
  return cities.filter((c) => c.in_top && c.listeners !== null)
}

async function refresh() {
  const uuid = props.tour.uuid
  if (!snapshot.value || refreshing.value) return
  const req = ++request
  refreshing.value = true
  errorKey.value = null
  errorNextRefresh.value = null
  refreshedNotice.value = false
  try {
    const res = await refreshArtistSnapshot(uuid)
    if (req !== request) return
    override.value = res.artist_snapshot
    emit('refreshed', uuid, res.artist_snapshot)
    if (res.refreshed) {
      refreshedNotice.value = true
      if (noticeTimer) clearTimeout(noticeTimer)
      noticeTimer = setTimeout(() => {
        refreshedNotice.value = false
      }, 4000)
    }
  } catch (e) {
    if (req !== request) return
    errorKey.value = artistRefreshErrorKey(e)
    const next = nextRefreshFromError(e)
    if (errorKey.value === 'artistData.errors.tooSoon' && next) {
      errorNextRefresh.value = nextRefreshLabel(next)
      if (snapshot.value) {
        override.value = { ...snapshot.value, can_refresh: false, next_refresh_at: next }
      }
    }
  } finally {
    if (req === request) refreshing.value = false
  }
}

const CARD = 'bg-bg-3 border border-line rounded p-4'
const EYEBROW = 'text-[11px] font-bold text-ink-2 tracking-[0.8px] uppercase mb-3'
const SUBTITLE = 'text-[12px] font-semibold text-ink-2 mb-1.5'
</script>

<template>
  <section
    :class="CARD"
    data-testid="tour-details-artist"
  >
    <h3 :class="EYEBROW">
      {{ t('tourHub.details.sections.artist') }}
    </h3>

    <!-- Cabecera con datos de Chartmetric -->
    <div
      v-if="data"
      class="flex items-center gap-3"
    >
      <img
        v-if="imageUrl"
        :src="imageUrl"
        :alt="tour.artist_name"
        class="w-14 h-14 rounded-sm object-cover flex-shrink-0 border border-line"
      >
      <div class="min-w-0">
        <p class="text-[17px] font-bold text-ink break-words">
          {{ tour.artist_name || empty }}
        </p>
        <p
          v-if="placeLine"
          class="text-[14px] text-ink-2 break-words"
          data-testid="artist-place"
        >
          {{ placeLine }}
        </p>
        <p
          class="text-[14px] text-ink-2 break-words"
          data-testid="artist-genres"
        >
          {{ genresLine }}
        </p>
        <div
          v-if="data.cm_artist_rank || careerLabel"
          class="flex flex-wrap gap-1.5 mt-1"
        >
          <StatusBadge
            v-if="data.cm_artist_rank"
            status="off"
            size="sm"
            :label="t('artistData.rank', { rank: data.cm_artist_rank })"
            data-testid="artist-rank"
          />
          <span
            v-if="careerLabel"
            class="inline-flex items-center rounded-full border border-acid bg-lime-soft text-olive text-[12px] font-semibold leading-none px-2 py-[3px]"
            data-testid="artist-career"
          >{{ careerLabel }}</span>
        </div>
        <p
          v-if="agencyLine"
          class="text-[13px] text-ink-2 mt-1 break-words"
          data-testid="artist-agency"
        >
          {{ agencyLine }}
        </p>
      </div>
    </div>

    <!-- Cabecera de siempre (sin snapshot, pendiente o con error) -->
    <div
      v-else
      class="flex items-center gap-3"
    >
      <img
        v-if="tour.spotify_image_url"
        :src="tour.spotify_image_url"
        :alt="tour.artist_name"
        class="w-14 h-14 rounded-sm object-cover flex-shrink-0 border border-line"
      >
      <div class="min-w-0">
        <p class="text-[17px] font-bold text-ink break-words">
          {{ tour.artist_name || empty }}
        </p>
        <p class="text-[14px] text-ink-2">
          {{ tour.genre || empty }}
        </p>
        <p
          v-if="(tour.spotify_followers ?? 0) > 0"
          class="text-[13px] text-ink mt-0.5 font-time tnum"
          data-testid="tour-details-followers"
        >
          {{
            t('artist.followersSpotify', {
              count: formatFollowers(tour.spotify_followers ?? 0, locale),
            })
          }}
        </p>
      </div>
    </div>

    <template v-if="snapshot">
      <div
        aria-live="polite"
        data-testid="artist-data"
      >
        <!-- Listo -->
        <template v-if="data">
          <!-- Fans en la gira: una sola tabla de métricas × momentos -->
          <div
            v-if="fans.rows.length"
            class="mt-5"
            data-testid="artist-fans"
          >
            <h4 :class="SUBTITLE">
              {{ t('artistData.moments.title') }}
            </h4>
            <div class="overflow-x-auto">
              <table class="w-full border-collapse text-[13px] lg:text-[14px]">
                <thead>
                  <tr>
                    <th
                      scope="col"
                      class="border-b border-line"
                    />
                    <th
                      v-for="(col, ci) in fans.columns"
                      :key="col.key"
                      scope="col"
                      class="text-right align-bottom font-medium text-[12px] px-1.5 lg:px-2 py-1.5 border-b border-line"
                      :class="ci === fans.currentIndex ? 'text-ink' : 'text-ink-2'"
                      :data-moment="col.key"
                      :data-state="col.state"
                    >
                      <span class="block">{{ columnLabel(col) }}</span>
                      <span
                        v-if="columnDate(col)"
                        class="block font-time tnum font-normal text-ink-2"
                      >{{ columnDate(col) }}</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  <tr
                    v-for="row in fans.rows"
                    :key="row.key"
                    :data-metric="row.key"
                  >
                    <th
                      scope="row"
                      class="text-left font-normal text-ink py-2 pr-2 border-b border-line-soft"
                    >
                      {{ t(row.labelKey) }}
                    </th>
                    <td
                      v-for="(v, ci) in row.values"
                      :key="fans.columns[ci].key"
                      class="text-right font-time tnum whitespace-nowrap px-1.5 lg:px-2 py-2 border-b border-line-soft"
                      :class="[
                        ci === fans.currentIndex ? 'font-bold' : 'font-normal',
                        ci === fans.currentIndex || v !== null ? 'text-ink' : 'text-ink-2',
                      ]"
                      :data-moment="fans.columns[ci].key"
                    >
                      {{ fansCell(v) }}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
            <StatusBadge
              v-if="listenersDelta"
              class="mt-2"
              :status="listenersDelta.status"
              size="sm"
              :label="listenersDelta.label"
              data-testid="artist-moments-delta"
            />
          </div>
          <p
            v-else
            class="text-[14px] text-ink-2 mt-4"
            data-testid="artist-no-metrics"
          >
            {{ t('artistData.noMetrics') }}
          </p>

          <!-- Audiencia en los países de la gira -->
          <div
            v-if="audience"
            class="mt-5"
            data-testid="artist-audience"
            :data-status="audience.status"
          >
            <h4 :class="SUBTITLE">
              {{ t('artistData.audience.title') }}
            </h4>
            <p
              v-if="audience.status === 'no_shows'"
              class="text-[14px] text-ink-2"
              data-testid="artist-audience-no-shows"
            >
              {{ t('artistData.audience.noShows') }}
            </p>
            <template v-else>
              <ul
                v-if="audienceGroups.length || audience.shows_without_place > 0"
                class="border border-line rounded overflow-hidden"
              >
                <template
                  v-for="(group, gi) in audienceGroups"
                  :key="group.country?.code ?? `other-${gi}`"
                >
                  <li
                    class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2.5 border-t border-line-soft first:border-t-0"
                    data-testid="audience-country"
                    :data-code="group.country?.code"
                  >
                    <p class="min-w-0 text-[14px]">
                      <span class="font-semibold text-ink">{{
                        group.country
                          ? countryName(group.country.code, locale) || group.country.code
                          : t('artistData.audience.otherCities')
                      }}</span>
                      <span
                        v-if="group.country"
                        class="text-[13px] text-ink-2 ml-1.5"
                      >{{ showsLabel(group.country.shows) }}</span>
                    </p>
                    <template v-if="group.country">
                      <StatusBadge
                        v-if="audience.status === 'unavailable'"
                        status="off"
                        size="sm"
                        :label="t('artistData.audience.noData')"
                        data-testid="audience-no-data"
                      />
                      <StatusBadge
                        v-else-if="!group.country.in_top"
                        status="off"
                        size="sm"
                        :label="t('artistData.audience.notInTop')"
                        data-testid="audience-not-in-top"
                      />
                      <p
                        v-else-if="group.country.listeners !== null || group.country.rank"
                        class="text-right"
                      >
                        <span
                          v-if="group.country.listeners !== null"
                          class="block text-[13px] text-ink font-time tnum"
                        >{{ listenersLabel(group.country.listeners) }}</span>
                        <span
                          v-if="group.country.rank"
                          class="block text-[12px] text-ink-2 font-time tnum"
                        >{{ t('artistData.audience.rank', { rank: group.country.rank }) }}</span>
                      </p>
                      <StatusBadge
                        v-else
                        status="off"
                        size="sm"
                        :label="t('artistData.audience.noData')"
                        data-testid="audience-no-data"
                      />
                    </template>
                  </li>
                  <template v-if="group.cities.length">
                    <li
                      v-for="city in group.cities"
                      :key="`${city.country_code}-${city.name}`"
                      class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 pl-7 pr-3 py-2.5 bg-bg-2 border-t border-line-soft"
                      data-testid="audience-city"
                    >
                      <p class="min-w-0 text-[14px]">
                        <span class="font-medium text-ink">{{ city.name }}</span>
                        <span class="text-[13px] text-ink-2 ml-1.5">{{ showsLabel(city.shows) }}</span>
                      </p>
                      <StatusBadge
                        v-if="!city.in_top"
                        status="off"
                        size="sm"
                        :label="t('artistData.audience.notInTop')"
                        data-testid="audience-not-in-top"
                      />
                      <p
                        v-else-if="city.listeners !== null || city.rank || city.top_artist"
                        class="text-right"
                      >
                        <span
                          v-if="city.listeners !== null"
                          class="block text-[13px] text-ink font-time tnum"
                        >{{ listenersLabel(city.listeners) }}</span>
                        <span
                          v-if="city.rank || city.top_artist"
                          class="block text-[12px] text-ink-2"
                        >
                          <span
                            v-if="city.rank"
                            class="font-time tnum"
                          >{{ t('artistData.audience.rank', { rank: city.rank }) }}</span>
                          <template v-if="city.rank && city.top_artist"> · </template>
                          <span
                            v-if="city.top_artist"
                            data-testid="audience-top-artist"
                          >{{
                            t('artistData.audience.topArtist', { name: city.top_artist })
                          }}</span>
                        </span>
                      </p>
                      <StatusBadge
                        v-else
                        status="off"
                        size="sm"
                        :label="t('artistData.audience.noData')"
                        data-testid="audience-no-data"
                      />
                    </li>
                  </template>
                </template>
                <li
                  v-if="audience.shows_without_place > 0"
                  class="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 px-3 py-2.5 border-t border-line-soft first:border-t-0"
                  data-testid="audience-without-place"
                >
                  <span class="text-[14px] text-ink-2">{{
                    t(
                      'artistData.audience.withoutPlace',
                      { n: audience.shows_without_place },
                      audience.shows_without_place
                    )
                  }}</span>
                  <StatusBadge
                    status="pending"
                    size="sm"
                    :label="t('artistData.audience.addCity')"
                  />
                </li>
              </ul>
              <p
                class="text-[12px] text-ink-2 mt-2"
                data-testid="artist-audience-note"
              >
                {{
                  audience.status === 'unavailable'
                    ? t('artistData.audience.unavailable')
                    : t('artistData.audience.note')
                }}
              </p>
            </template>
          </div>
        </template>

        <!-- Pendiente: la tarea de alta aún no ha traído los datos -->
        <div
          v-else-if="snapshot.status === 'pending'"
          class="mt-4"
          data-testid="artist-pending"
          aria-busy="true"
        >
          <div class="grid grid-cols-2 sm:grid-cols-3 gap-3">
            <div
              v-for="n in 3"
              :key="n"
              class="h-10 rounded-sm bg-line-soft motion-safe:animate-pulse"
            />
          </div>
          <p class="text-[14px] text-ink-2 mt-3">
            {{ t('artistData.pending') }}
          </p>
        </div>

        <!-- Error: nunca hubo datos y el último intento falló -->
        <div
          v-else
          class="mt-4"
          data-testid="artist-error"
        >
          <StatusBadge
            status="off"
            size="sm"
            :label="t('artistData.unavailable')"
          />
        </div>
      </div>

      <!-- Pie: fuente, antigüedad y «Actualizar» -->
      <div class="mt-4 pt-3 border-t border-line flex flex-wrap items-center justify-between gap-2">
        <p
          v-if="data && snapshot.fetched_at"
          class="text-[12px] text-ink-2"
          data-testid="artist-updated"
        >
          <I18nT
            keypath="artistData.updated"
            tag="span"
          >
            <template #ago>
              <time
                :datetime="snapshot.fetched_at"
                class="font-time tnum"
              >{{ updatedAgo }}</time>
            </template>
          </I18nT>
          <template v-if="nextMoment">
            ·
            <I18nT
              keypath="artistData.nextMoment"
              tag="span"
              data-testid="artist-next-moment"
            >
              <template #date>
                <span class="font-time tnum">{{ nextMoment }}</span>
              </template>
            </I18nT>
          </template>
        </p>
        <p
          v-else
          class="text-[12px] text-ink-2"
        >
          {{ t('artistData.source') }}
        </p>
        <div
          v-if="showButton"
          class="flex flex-col items-end gap-1"
        >
          <BtnSecondary
            type="button"
            small
            class="disabled:cursor-not-allowed disabled:opacity-60"
            :disabled="!canRefresh"
            :aria-busy="refreshing ? 'true' : undefined"
            data-testid="artist-refresh"
            @click="refresh"
          >
            {{ refreshing ? t('artistData.refreshing') : t('artistData.refresh') }}
          </BtnSecondary>
          <I18nT
            v-if="nextRefreshHelp && !errorKey"
            :keypath="nextRefreshHelp.keypath"
            tag="p"
            class="text-[12px] text-ink-2"
            data-testid="artist-next-refresh"
          >
            <template #when>
              <span class="font-time tnum">{{ nextRefreshHelp.when }}</span>
            </template>
          </I18nT>
        </div>
      </div>
      <p
        v-if="refreshedNotice"
        role="status"
        class="mt-2 text-[14px] font-semibold text-sent-fg"
        data-testid="artist-refreshed"
      >
        {{ t('artistData.refreshed') }}
      </p>
      <p
        v-if="errorKey"
        role="alert"
        class="mt-2 text-[14px] text-failed-fg"
        data-testid="artist-refresh-error"
      >
        {{ t(errorKey) }}
        <I18nT
          v-if="errorNextRefresh"
          :keypath="errorNextRefresh.keypath"
          tag="span"
        >
          <template #when>
            <span class="font-time tnum">{{ errorNextRefresh.when }}</span>
          </template>
        </I18nT>
      </p>
    </template>
  </section>
</template>
