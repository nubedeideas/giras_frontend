import { DateTime } from 'luxon'
import { ApiError } from '@/utils/apiClient'
import { apiErrorCodes } from '@/utils/notificationErrors'
import type {
  ArtistLinkDomain,
  ArtistSnapshot,
  ArtistSnapshotMetrics,
} from '@/composables/useTours'

/**
 * Utilidades puras del card del artista con datos de Chartmetric (spec 2026-12-02, §4.2).
 */

export interface VisibleMetric {
  key: keyof ArtistSnapshotMetrics
  labelKey: string
  value: number
}

/** Orden de pintado de las métricas. `deezer_fans` y `sp_popularity` no se pintan (D5). */
const METRICS: { key: keyof ArtistSnapshotMetrics; labelKey: string }[] = [
  { key: 'sp_monthly_listeners', labelKey: 'artistData.metrics.monthlyListeners' },
  { key: 'sp_followers', labelKey: 'artistData.metrics.spotifyFollowers' },
  { key: 'ins_followers', labelKey: 'artistData.metrics.instagram' },
  { key: 'tiktok_followers', labelKey: 'artistData.metrics.tiktok' },
  { key: 'ycs_subscribers', labelKey: 'artistData.metrics.youtube' },
]

function positive(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0
}

/**
 * Métricas con valor > 0, en el orden de `METRICS`. Si `sp_followers` no viene > 0 se usa
 * `fallbackSpotifyFollowers` (`Tour.spotify_followers`, que el alta rellena por `/stat/spotify`).
 */
export function visibleMetrics(
  snapshot: ArtistSnapshot | null | undefined,
  fallbackSpotifyFollowers?: number | null
): VisibleMetric[] {
  const metrics = snapshot?.data?.metrics
  if (!metrics) return []
  const out: VisibleMetric[] = []
  for (const { key, labelKey } of METRICS) {
    let value = metrics[key]
    if (key === 'sp_followers' && !positive(value) && positive(fallbackSpotifyFollowers)) {
      value = fallbackSpotifyFollowers
    }
    if (positive(value)) {
      out.push({ key, labelKey, value })
    }
  }
  return out
}

export const LINK_DOMAINS: ArtistLinkDomain[] = [
  'spotify',
  'instagram',
  'tiktok',
  'youtube',
  'website',
]

export interface SafeLink {
  domain: ArtistLinkDomain
  url: string
  labelKey: string
}

/** Enlaces en el orden de `LINK_DOMAINS`, solo `http(s)://` (defensa ante `javascript:`). */
export function safeLinks(links: Partial<Record<string, string>> | null | undefined): SafeLink[] {
  if (!links) return []
  const out: SafeLink[] = []
  for (const domain of LINK_DOMAINS) {
    const url = links[domain]
    if (typeof url === 'string' && /^https?:\/\//i.test(url.trim())) {
      out.push({ domain, url: url.trim(), labelKey: `artistData.links.${domain}` })
    }
  }
  return out
}

/** Nombre del país en el idioma de la interfaz; `null` si el código no es válido. */
export function countryName(code: string | null | undefined, locale: string): string | null {
  if (!code || !/^[A-Za-z]{2}$/.test(code)) return null
  try {
    const name = new Intl.DisplayNames([locale], { type: 'region' }).of(code.toUpperCase())
    return name && name !== code.toUpperCase() ? name : null
  } catch {
    return null
  }
}

const HOUR = 3_600_000

/**
 * Cuándo se podrá volver a actualizar: relativo futuro («dentro de 5 horas») hasta 24 h; más
 * allá, fecha corta (`kind: 'date'`, para «Podrás actualizar el 3 dic»). `null` si ya se puede.
 */
export function formatNextRefresh(
  iso: string | null | undefined,
  locale: string,
  now: DateTime = DateTime.now()
): { kind: 'relative' | 'date'; text: string } | null {
  if (!iso) return null
  const date = DateTime.fromISO(iso)
  if (!date.isValid) return null
  const diff = date.toMillis() - now.toMillis()
  if (diff <= 0) return null
  if (diff <= 24 * HOUR) {
    const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' })
    const text =
      diff < HOUR
        ? rtf.format(Math.max(1, Math.ceil(diff / 60_000)), 'minute')
        : rtf.format(Math.ceil(diff / HOUR), 'hour')
    return { kind: 'relative', text }
  }
  const sameYear = date.toLocal().year === now.toLocal().year
  const text = new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    ...(sameYear ? {} : { year: 'numeric' }),
  }).format(date.toJSDate())
  return { kind: 'date', text }
}

/** Clave i18n del error de POST artist/refresh/. Nunca se enseña el código crudo. */
export function artistRefreshErrorKey(e: unknown): string {
  const codes = apiErrorCodes(e)
  if (codes.includes('artist_refresh_too_soon')) return 'artistData.errors.tooSoon'
  if (codes.includes('artist_refresh_in_progress')) return 'artistData.errors.inProgress'
  if (codes.includes('artist_data_unavailable')) return 'artistData.errors.unavailable'
  if (codes.includes('artist_data_provider_error')) return 'artistData.errors.provider'
  if (codes.includes('artist_not_linked')) return 'artistData.errors.notLinked'
  if (e instanceof ApiError) {
    if (e.status === 429) return 'artistData.errors.throttled'
    if (e.status >= 500) return 'artistData.errors.provider'
  }
  return 'artistData.errors.generic'
}

/** `details.next_refresh_at` del 409 `artist_refresh_too_soon`, si viene. */
export function nextRefreshFromError(e: unknown): string | null {
  if (!(e instanceof ApiError) || !e.fieldErrors) return null
  const v = (e.fieldErrors as Record<string, unknown>).next_refresh_at
  const first = Array.isArray(v) ? v[0] : v
  return typeof first === 'string' && first ? first : null
}
