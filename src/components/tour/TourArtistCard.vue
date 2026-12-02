<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { Translation as I18nT, useI18n } from 'vue-i18n'
import type { ArtistSnapshot, TourFull } from '@/composables/useTours'
import { formatFollowers } from '@/composables/useSpotifySearch'
import { refreshArtistSnapshot } from '@/composables/useArtistSnapshot'
import { formatRelativeTime } from '@/utils/relativeTime'
import {
  artistRefreshErrorKey,
  countryName,
  formatNextRefresh,
  nextRefreshFromError,
  safeLinks,
  visibleMetrics,
} from '@/utils/artistSnapshot'
import StatusBadge from '@/components/ui/StatusBadge.vue'
import BtnSecondary from '@/components/ui/BtnSecondary.vue'

/**
 * Card «Artista» de Mi Gira › Datos (spec 2026-12-02). Con `artist_snapshot` nulo (proveedor
 * Spotify, sin token o artista manual) pinta lo mismo que antes y no hace ninguna petición; con
 * snapshot de Chartmetric añade métricas, país, rank, ciudades, enlaces y, para admins, el botón
 * «Actualizar» (POST /tours/{uuid}/artist/refresh/).
 */
const props = defineProps<{
  tour: TourFull
  isAdmin: boolean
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

// Si Chartmetric no trae `sp_followers`, vale el de la gira (el alta lo saca de `/stat/spotify`).
const metrics = computed(() => visibleMetrics(snapshot.value, props.tour.spotify_followers))
const topCities = computed(() =>
  (data.value?.top_cities ?? []).filter((c) => !!c?.name).slice(0, 5)
)
const links = computed(() => safeLinks(data.value?.links))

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

const showButton = computed(() => props.isAdmin && snapshot.value !== null)
/** `can_refresh` del backend, o `next_refresh_at` ya pasado (la pestaña lleva rato abierta). */
const refreshAllowed = computed(() => {
  const snap = snapshot.value
  if (!props.isAdmin || !snap) return false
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
        <StatusBadge
          v-if="data.cm_artist_rank"
          class="mt-1"
          status="off"
          size="sm"
          :label="t('artistData.rank', { rank: data.cm_artist_rank })"
          data-testid="artist-rank"
        />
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
          <dl
            v-if="metrics.length"
            class="grid grid-cols-2 sm:grid-cols-3 gap-x-4 gap-y-3 mt-4"
            data-testid="artist-metrics"
          >
            <div
              v-for="m in metrics"
              :key="m.key"
              class="flex flex-col-reverse"
              :data-metric="m.key"
            >
              <dt class="text-[13px] text-ink-2">
                {{ t(m.labelKey) }}
              </dt>
              <dd class="text-[17px] font-bold text-ink font-time tnum">
                {{ formatFollowers(m.value, locale) }}
              </dd>
            </div>
          </dl>
          <p
            v-else
            class="text-[14px] text-ink-2 mt-4"
            data-testid="artist-no-metrics"
          >
            {{ t('artistData.noMetrics') }}
          </p>

          <div
            v-if="topCities.length"
            class="mt-4"
            data-testid="artist-top-cities"
          >
            <h4 :class="SUBTITLE">
              {{ t('artistData.topCities') }}
            </h4>
            <ol class="space-y-1">
              <li
                v-for="(city, i) in topCities"
                :key="`${city.name}-${i}`"
                class="flex items-baseline justify-between gap-3 text-[14px]"
              >
                <span class="text-ink min-w-0 break-words">
                  {{ city.name
                  }}<template v-if="countryName(city.country_code, locale)">
                    · {{ countryName(city.country_code, locale) }}
                  </template>
                </span>
                <span
                  v-if="(city.listeners ?? 0) > 0"
                  class="text-ink-2 font-time tnum flex-shrink-0"
                >{{ formatFollowers(city.listeners ?? 0, locale) }}</span>
              </li>
            </ol>
          </div>

          <div
            v-if="links.length"
            class="mt-4"
            data-testid="artist-links"
          >
            <h4 :class="SUBTITLE">
              {{ t('artistData.links.title') }}
            </h4>
            <ul class="flex flex-wrap gap-x-4">
              <li
                v-for="link in links"
                :key="link.domain"
              >
                <a
                  :href="link.url"
                  target="_blank"
                  rel="noopener noreferrer"
                  :data-domain="link.domain"
                  class="inline-flex items-center min-h-[44px] lg:min-h-0 text-[14px] font-semibold text-olive hover:text-olive-strong underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-olive rounded-sm"
                >{{ t(link.labelKey) }}</a>
              </li>
            </ul>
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
