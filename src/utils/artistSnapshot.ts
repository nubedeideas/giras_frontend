import { DateTime } from 'luxon'
import { ApiError } from '@/utils/apiClient'
import { apiErrorCodes } from '@/utils/notificationErrors'
import type {
  ArtistMoment,
  ArtistMomentMetrics,
  ArtistMomentPoint,
  ArtistSnapshot,
  ArtistSnapshotMetrics,
  TourAudienceCity,
  TourAudienceCountry,
} from '@/composables/useTours'

/**
 * Utilidades puras del card del artista con datos de Chartmetric (spec 2026-12-02, §4.2).
 */

export interface VisibleMetric {
  key: keyof ArtistSnapshotMetrics
  labelKey: string
  value: number
}

/**
 * Orden de pintado de las métricas (filas de «Fans en la gira»). `deezer_fans` y `sp_popularity`
 * no se pintan (D5).
 */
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

// ─── Anexo 2026-12-02: momentos, audiencia y etapa de carrera ────────────────

export type MomentMetricKey = Exclude<keyof ArtistMomentMetrics, 'cm_artist_rank'>

export interface MomentDelta {
  from: number
  to: number
  diff: number
  /** Porcentaje (2.6 = +2,6 %); null si `from` es 0. */
  pct: number | null
  fromMoment: ArtistMoment
  toMoment: ArtistMoment
}

function momentValue(p: ArtistMomentPoint, key: MomentMetricKey): number | null {
  if (!p.captured_at || !p.metrics) return null
  const v = p.metrics[key]
  return typeof v === 'number' && Number.isFinite(v) ? v : null
}

/**
 * Variación de `key` entre el primer y el último punto capturado con valor (en el orden de
 * `points`). `null` con menos de 2 puntos con valor.
 */
export function momentDelta(
  points: ArtistMomentPoint[] | null | undefined,
  key: MomentMetricKey
): MomentDelta | null {
  const withValue = (points ?? [])
    .map((p) => ({ p, v: momentValue(p, key) }))
    .filter((x): x is { p: ArtistMomentPoint; v: number } => x.v !== null)
  if (withValue.length < 2) return null
  const first = withValue[0]
  const last = withValue[withValue.length - 1]
  const diff = last.v - first.v
  return {
    from: first.v,
    to: last.v,
    diff,
    pct: first.v > 0 ? (diff / first.v) * 100 : null,
    fromMoment: first.p.moment,
    toMoment: last.p.moment,
  }
}

/** «+3,2 %» / «−1,0 %» (signo menos tipográfico) / «0,0 %», con una cifra decimal. */
export function formatSignedPct(pct: number, locale: string): string {
  const text = new Intl.NumberFormat(locale, {
    style: 'percent',
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
    signDisplay: 'exceptZero',
  }).format(pct / 100)
  return text.replace('-', '\u2212')
}

export type MomentState = 'captured' | 'pending' | 'skipped'

function isoDay(iso: string | null | undefined): string | null {
  if (!iso) return null
  const d = DateTime.fromISO(iso)
  return d.isValid ? d.toISODate() : null
}

/** Zona y fin de la gira: el «hoy» de los momentos es el de la gira, no el del navegador. */
export interface MomentTourContext {
  /** `Tour.timezone` (IANA). Inválida o ausente → zona local. */
  timeZone?: string | null
  /** `Tour.end_date` ('YYYY-MM-DD'): `pre_end` se intenta hasta ese día inclusive. */
  endDate?: string | null
}

/** 'YYYY-MM-DD' de `now` en `timeZone`; con zona inválida o ausente, en la zona local. */
export function todayIn(
  timeZone: string | null | undefined,
  now: DateTime = DateTime.now()
): string {
  if (timeZone) {
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone,
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(now.toJSDate())
    } catch {
      // Zona inválida: cae a la local.
    }
  }
  return now.toLocal().toISODate()!
}

/**
 * Estado de un momento: capturado (hay `captured_at`), pendiente u omitido, con «hoy» en la zona
 * de la gira. Reglas del backend (`artist_moments.due_moments`):
 * - `created`: pendiente con `expected_on` hoy o después.
 * - `start`: además, sigue pendiente tras su fecha mientras `pre_end` no esté capturado y no haya
 *   llegado su `expected_on` (ese día el backend lo omite).
 * - `pre_end`: pendiente hasta `end_date` inclusive (sin `endDate`, hasta su `expected_on`).
 */
export function momentState(
  p: ArtistMomentPoint,
  now: DateTime = DateTime.now(),
  points: ArtistMomentPoint[] = [],
  tour: MomentTourContext = {}
): MomentState {
  if (p.captured_at) return 'captured'
  const expected = isoDay(p.expected_on)
  if (!expected) return 'skipped'
  const today = todayIn(tour.timeZone, now)
  if (expected >= today) return 'pending'
  if (p.moment === 'start') {
    const preEnd = points.find((x) => x.moment === 'pre_end')
    const deadline = isoDay(preEnd?.expected_on)
    if (preEnd && !preEnd.captured_at && deadline && today < deadline) return 'pending'
  }
  if (p.moment === 'pre_end') {
    const end = isoDay(tour.endDate)
    if (end && today <= end) return 'pending'
  }
  return 'skipped'
}

/** Fecha corta («28 nov») de un ISO con hora (en local) o de un 'YYYY-MM-DD'. */
export function formatShortDate(iso: string | null | undefined, locale: string): string {
  if (!iso) return ''
  const date = DateTime.fromISO(iso)
  if (!date.isValid) return ''
  return date.setLocale(locale).toLocaleString({ day: 'numeric', month: 'short' })
}

const CAREER_STAGES = [
  'undiscovered',
  'developing',
  'mid_level',
  'mainstream',
  'superstar',
  'legendary',
] as const
const CAREER_TRENDS = ['decline', 'steady', 'growth', 'explosive_growth'] as const

function normalizeCareer(v: string | null | undefined): string {
  return (v ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_')
}

/**
 * Claves i18n de la etapa de carrera (`artistData.career.stage.*`) y la tendencia
 * (`artistData.career.trend.*`). Etapa desconocida → `null` (no se pinta el chip); tendencia
 * desconocida → solo la etapa. Los valores reales de Chartmetric están pendientes (Q2).
 */
export function careerLabelKey(
  stage: string | null | undefined,
  trend: string | null | undefined
): { stage: string; trend: string | null } | null {
  const s = normalizeCareer(stage)
  if (!(CAREER_STAGES as readonly string[]).includes(s)) return null
  const tr = normalizeCareer(trend)
  return {
    stage: `artistData.career.stage.${s}`,
    trend: (CAREER_TRENDS as readonly string[]).includes(tr)
      ? `artistData.career.trend.${tr}`
      : null,
  }
}

export interface AudienceCountryGroup {
  country: TourAudienceCountry | null
  cities: TourAudienceCity[]
}

/**
 * Agrupa las ciudades de la gira bajo su país, en el orden de `countries`. Las ciudades cuyo país
 * no viene en `countries` van al final en un grupo sin país.
 */
export function groupAudience(
  countries: TourAudienceCountry[] | null | undefined,
  cities: TourAudienceCity[] | null | undefined
): AudienceCountryGroup[] {
  const groups: AudienceCountryGroup[] = (countries ?? []).map((country) => ({
    country,
    cities: [],
  }))
  const byCode = new Map(groups.map((g) => [g.country!.code.toUpperCase(), g]))
  const orphans: TourAudienceCity[] = []
  for (const city of cities ?? []) {
    const group = byCode.get((city.country_code ?? '').toUpperCase())
    if (group) group.cities.push(city)
    else orphans.push(city)
  }
  if (orphans.length) groups.push({ country: null, cities: orphans })
  return groups
}

// ─── «Fans en la gira»: una sola tabla de métricas × momentos ────────────────

export type FansColumnKey = ArtistMoment | 'today'

export interface FansColumn {
  key: FansColumnKey
  /** `today`: columna única con el snapshot actual cuando aún no hay ningún punto capturado. */
  state: MomentState | 'today'
  /** ISO a pintar como fecha corta: `captured_at` o `expected_on`; null si omitido u hoy. */
  date: string | null
}

export interface FansRow {
  key: MomentMetricKey
  labelKey: string
  /** Un valor por columna; null → «—». */
  values: (number | null)[]
}

export interface FansTable {
  columns: FansColumn[]
  rows: FansRow[]
  /** Columna del valor «actual»: la última capturada (o «Hoy»); -1 sin columnas. */
  currentIndex: number
  /** `expected_on` del primer momento pendiente («próxima consulta el …»). */
  nextExpectedOn: string | null
}

/**
 * Tabla del bloque «Fans en la gira» (cambio de Oscar 2026-12-02): filas = las 5 métricas, columnas
 * = los 3 momentos si hay al menos uno capturado; si no, una sola columna «Hoy» con las métricas
 * del snapshot (con el respaldo de `Tour.spotify_followers` de `visibleMetrics`). Las filas sin
 * ningún valor > 0 no se pintan.
 */
export function fansTable(
  snapshot: ArtistSnapshot | null | undefined,
  fallbackSpotifyFollowers?: number | null,
  now: DateTime = DateTime.now(),
  tour: MomentTourContext = {}
): FansTable {
  if (!snapshot?.data) return { columns: [], rows: [], currentIndex: -1, nextExpectedOn: null }
  const points = Array.isArray(snapshot.moments) ? snapshot.moments : []
  const states = points.map((p) => momentState(p, now, points, tour))

  // Próxima consulta: el primer momento pendiente; si su fecha ya pasó (`start` en reintento),
  // la próxima pasada es hoy. Se calcula igual en modo momentos y en modo «Hoy».
  const nextIdx = states.indexOf('pending')
  const nextDay = nextIdx >= 0 ? isoDay(points[nextIdx].expected_on) : null
  const today = todayIn(tour.timeZone, now)
  const nextExpectedOn = nextDay ? (nextDay < today ? today : nextDay) : null

  function buildRows(
    columns: FansColumn[],
    valueOf: (key: MomentMetricKey, col: number) => number | null
  ): FansRow[] {
    const rows: FansRow[] = []
    for (const { key, labelKey } of METRICS) {
      const k = key as MomentMetricKey
      const values = columns.map((_, i) => valueOf(k, i))
      if (values.some((v) => v !== null)) rows.push({ key: k, labelKey, values })
    }
    return rows
  }

  if (points.some((p) => !!p.captured_at)) {
    const columns: FansColumn[] = points.map((p, i) => ({
      key: p.moment,
      state: states[i],
      date:
        states[i] === 'captured' ? p.captured_at : states[i] === 'pending' ? p.expected_on : null,
    }))
    const rows = buildRows(columns, (key, col) => {
      const v = momentValue(points[col], key)
      return positive(v) ? v : null
    })
    // Puntos capturados pero sin ninguna cifra útil → se cae a «Hoy» con el snapshot actual.
    if (rows.length) {
      let currentIndex = -1
      columns.forEach((c, i) => {
        if (c.state === 'captured') currentIndex = i
      })
      return { columns, rows, currentIndex, nextExpectedOn }
    }
  }

  const current = new Map(
    visibleMetrics(snapshot, fallbackSpotifyFollowers).map((m) => [m.key, m.value])
  )
  const columns: FansColumn[] = [{ key: 'today', state: 'today', date: null }]
  const rows = buildRows(columns, (key) => current.get(key) ?? null)
  return { columns, rows, currentIndex: 0, nextExpectedOn }
}
