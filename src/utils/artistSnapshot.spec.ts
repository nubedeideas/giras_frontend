import { describe, expect, it } from 'vitest'
import { DateTime } from 'luxon'
import { ApiError } from '@/utils/apiClient'
import { momentsFixture, readySnapshot, tourAudienceFixture } from '@/test/artistSnapshot'
import type { ArtistMomentPoint } from '@/composables/useTours'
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
  momentState,
  nextRefreshFromError,
  todayIn,
  visibleMetrics,
} from './artistSnapshot'

function wrapped(status: number, code?: string, extra: Record<string, unknown> = {}) {
  return new ApiError(status, {
    success: false,
    error: {
      message: 'x',
      status_code: status,
      details: code ? { code: [code], ...extra } : {},
    },
  })
}

describe('visibleMetrics', () => {
  it('ordena y omite nulos y ceros; no pinta deezer ni popularidad', () => {
    const keys = visibleMetrics(readySnapshot()).map((m) => m.key)
    expect(keys).toEqual(['sp_monthly_listeners', 'sp_followers', 'ins_followers'])
  })

  it('sp_followers nulo o 0 → usa el de la gira si es > 0', () => {
    const snap = readySnapshot()
    snap.data!.metrics.sp_followers = null
    const withFallback = visibleMetrics(snap, 1234)
    expect(withFallback.find((m) => m.key === 'sp_followers')?.value).toBe(1234)
    expect(visibleMetrics(snap, 0).some((m) => m.key === 'sp_followers')).toBe(false)
    expect(visibleMetrics(readySnapshot(), 1234).find((m) => m.key === 'sp_followers')?.value).toBe(
      47_301_720
    )
  })

  it('sin datos → lista vacía', () => {
    expect(visibleMetrics(null)).toEqual([])
    expect(visibleMetrics(readySnapshot({ status: 'pending', data: null }))).toEqual([])
  })
})

describe('countryName', () => {
  it('nombre del país según el idioma', () => {
    expect(countryName('CO', 'es')).toBe('Colombia')
    expect(countryName('ES', 'en')).toBe('Spain')
  })

  it('código inválido o vacío → null', () => {
    expect(countryName('ZZZ', 'es')).toBeNull()
    expect(countryName('', 'es')).toBeNull()
    expect(countryName(null, 'es')).toBeNull()
  })
})

describe('formatNextRefresh', () => {
  const now = DateTime.fromISO('2026-12-02T10:00:00Z')

  it('pasado o nulo → null', () => {
    expect(formatNextRefresh(null, 'es', now)).toBeNull()
    expect(formatNextRefresh('2026-12-02T09:00:00Z', 'es', now)).toBeNull()
  })

  it('hasta 24 h → relativo futuro', () => {
    expect(formatNextRefresh('2026-12-02T15:00:00Z', 'es', now)).toEqual({
      kind: 'relative',
      text: 'dentro de 5 horas',
    })
    expect(formatNextRefresh('2026-12-02T10:20:00Z', 'en', now)?.text).toBe('in 20 minutes')
  })

  it('más de 24 h → fecha corta', () => {
    const r = formatNextRefresh('2026-12-05T10:00:00Z', 'es', now)
    expect(r?.kind).toBe('date')
    expect(r?.text).toContain('5')
  })
})

describe('artistRefreshErrorKey', () => {
  it('traduce cada código', () => {
    expect(artistRefreshErrorKey(wrapped(409, 'artist_refresh_too_soon'))).toBe(
      'artistData.errors.tooSoon'
    )
    expect(artistRefreshErrorKey(wrapped(409, 'artist_refresh_in_progress'))).toBe(
      'artistData.errors.inProgress'
    )
    expect(artistRefreshErrorKey(wrapped(409, 'artist_not_linked'))).toBe(
      'artistData.errors.notLinked'
    )
    expect(artistRefreshErrorKey(wrapped(503, 'artist_data_unavailable'))).toBe(
      'artistData.errors.unavailable'
    )
    expect(artistRefreshErrorKey(wrapped(502, 'artist_data_provider_error'))).toBe(
      'artistData.errors.provider'
    )
  })

  it('429 sin código, 5xx, error de red y otros', () => {
    expect(artistRefreshErrorKey(new ApiError(429, { detail: 'Throttled' }))).toBe(
      'artistData.errors.throttled'
    )
    expect(artistRefreshErrorKey(new ApiError(500, '<html>'))).toBe('artistData.errors.provider')
    expect(artistRefreshErrorKey(new ApiError(0, undefined))).toBe('artistData.errors.generic')
    expect(artistRefreshErrorKey(new TypeError('fetch failed'))).toBe('artistData.errors.generic')
    expect(artistRefreshErrorKey(new ApiError(403, { detail: 'no' }))).toBe(
      'artistData.errors.generic'
    )
  })

  it('nextRefreshFromError lee details.next_refresh_at', () => {
    const e = wrapped(409, 'artist_refresh_too_soon', {
      next_refresh_at: ['2026-12-03T10:00:00Z'],
    })
    expect(nextRefreshFromError(e)).toBe('2026-12-03T10:00:00Z')
    expect(nextRefreshFromError(wrapped(409, 'artist_not_linked'))).toBeNull()
    expect(nextRefreshFromError(new Error('x'))).toBeNull()
  })
})

const TODAY = DateTime.fromISO('2026-12-02T12:00:00')

function point(
  moment: ArtistMomentPoint['moment'],
  listeners: number | null,
  captured = true
): ArtistMomentPoint {
  return {
    moment,
    captured_at: captured ? '2026-12-01T10:00:00Z' : null,
    fetched_at: captured ? '2026-12-01T10:00:00Z' : null,
    expected_on: captured ? null : '2026-12-06',
    metrics: captured
      ? {
          sp_monthly_listeners: listeners,
          sp_followers: null,
          ins_followers: null,
          tiktok_followers: null,
          ycs_subscribers: null,
          cm_artist_rank: null,
        }
      : null,
  }
}

describe('momentDelta', () => {
  it('0 o 1 puntos con valor → null', () => {
    expect(momentDelta(undefined, 'sp_monthly_listeners')).toBeNull()
    expect(momentDelta([], 'sp_monthly_listeners')).toBeNull()
    expect(momentDelta([point('created', 100)], 'sp_monthly_listeners')).toBeNull()
    expect(
      momentDelta([point('created', 100), point('start', null)], 'sp_monthly_listeners')
    ).toBeNull()
  })

  it('2 puntos → diferencia y porcentaje', () => {
    const d = momentDelta([point('created', 200), point('start', 210)], 'sp_monthly_listeners')
    expect(d).toMatchObject({ from: 200, to: 210, diff: 10, pct: 5, fromMoment: 'created' })
  })

  it('3 puntos → entre el primero y el último con valor; ignora los no capturados', () => {
    const d = momentDelta(
      [point('created', 200), point('start', 300), point('pre_end', 150)],
      'sp_monthly_listeners'
    )
    expect(d).toMatchObject({ from: 200, to: 150, diff: -50, pct: -25, toMoment: 'pre_end' })
    const pending = momentDelta(
      [point('created', 200), point('start', 220), point('pre_end', null, false)],
      'sp_monthly_listeners'
    )
    expect(pending).toMatchObject({ to: 220, toMoment: 'start' })
  })

  it('desde 0 → pct null', () => {
    const d = momentDelta([point('created', 0), point('start', 10)], 'sp_monthly_listeners')
    expect(d?.pct).toBeNull()
  })
})

describe('formatSignedPct', () => {
  const clean = (s: string) => s.replace(/\s/g, ' ')
  it('ES con coma, espacio y signo menos tipográfico', () => {
    expect(clean(formatSignedPct(3.2, 'es'))).toBe('+3,2 %')
    expect(clean(formatSignedPct(-1, 'es'))).toBe('\u22121,0 %')
    expect(clean(formatSignedPct(0, 'es'))).toBe('0,0 %')
  })
  it('EN con punto', () => {
    expect(formatSignedPct(2.56, 'en')).toBe('+2.6%')
    expect(formatSignedPct(-0.04, 'en')).toBe('0.0%')
    expect(formatSignedPct(-12.34, 'en')).toBe('\u221212.3%')
  })
})

describe('momentState', () => {
  it('capturado, pendiente (hoy o después) y omitido', () => {
    expect(momentState(point('created', 1), TODAY)).toBe('captured')
    expect(momentState({ ...point('start', null, false), expected_on: '2026-12-02' }, TODAY)).toBe(
      'pending'
    )
    expect(momentState(point('pre_end', null, false), TODAY)).toBe('pending')
    expect(momentState({ ...point('start', null, false), expected_on: '2026-12-01' }, TODAY)).toBe(
      'skipped'
    )
    for (const m of ['created', 'pre_end'] as const) {
      const past = { ...point(m, null, false), expected_on: '2026-12-01' }
      expect(momentState(past, TODAY)).toBe('skipped')
    }
    expect(momentState({ ...point('created', null, false), expected_on: null }, TODAY)).toBe(
      'skipped'
    )
  })
})

describe('momentState: «al empezar» en reintento', () => {
  const start = { ...point('start', null, false), expected_on: '2026-11-30' }
  it('pendiente hasta el día de «antes de terminar» (exclusivo)', () => {
    const preEnd = { ...point('pre_end', null, false), expected_on: '2026-12-03' }
    expect(momentState(start, TODAY, [start, preEnd])).toBe('pending')
    const preEndToday = { ...preEnd, expected_on: '2026-12-02' }
    expect(momentState(start, TODAY, [start, preEndToday])).toBe('skipped')
  })
  it('«antes de terminar» capturado → omitido', () => {
    const preEnd = point('pre_end', 100)
    expect(momentState(start, TODAY, [start, preEnd])).toBe('skipped')
  })
})

describe('momentState: «antes de terminar» hasta end_date', () => {
  const preEnd = { ...point('pre_end', null, false), expected_on: '2026-12-01' }
  it('pendiente hasta end_date inclusive; omitido después', () => {
    expect(momentState(preEnd, TODAY, [preEnd], { endDate: '2026-12-02' })).toBe('pending')
    expect(momentState(preEnd, TODAY, [preEnd], { endDate: '2026-12-03' })).toBe('pending')
    expect(momentState(preEnd, TODAY, [preEnd], { endDate: '2026-12-01' })).toBe('skipped')
    expect(momentState(preEnd, TODAY, [preEnd])).toBe('skipped')
  })
})

describe('todayIn y la zona de la gira', () => {
  // 2026-12-02 11:30 UTC: ya es 3 dic en Auckland (UTC+13) y aún 2 dic en Los Ángeles.
  const NOW = DateTime.fromISO('2026-12-02T11:30:00Z')
  it('fecha en la zona dada; zona inválida o vacía → local', () => {
    expect(todayIn('Pacific/Auckland', NOW)).toBe('2026-12-03')
    expect(todayIn('America/Los_Angeles', NOW)).toBe('2026-12-02')
    expect(todayIn('Mars/Olympus', NOW)).toBe(NOW.toLocal().toISODate())
    expect(todayIn(null, NOW)).toBe(NOW.toLocal().toISODate())
  })
  it('momentState usa el «hoy» de la gira', () => {
    const created = { ...point('created', null, false), expected_on: '2026-12-02' }
    expect(momentState(created, NOW, [], { timeZone: 'America/Los_Angeles' })).toBe('pending')
    expect(momentState(created, NOW, [], { timeZone: 'Pacific/Auckland' })).toBe('skipped')
    const preEnd = { ...point('pre_end', null, false), expected_on: '2026-12-01' }
    expect(
      momentState(preEnd, NOW, [], { timeZone: 'Pacific/Auckland', endDate: '2026-12-02' })
    ).toBe('skipped')
    expect(
      momentState(preEnd, NOW, [], { timeZone: 'America/Los_Angeles', endDate: '2026-12-02' })
    ).toBe('pending')
  })
  it('fansTable: próxima consulta en la zona de la gira', () => {
    const snap = readySnapshot({
      moments: [
        { ...point('start', null, false), expected_on: '2026-11-30' },
        preEndIn('2026-12-05'),
      ],
    })
    expect(fansTable(snap, null, NOW, { timeZone: 'Pacific/Auckland' }).nextExpectedOn).toBe(
      '2026-12-03'
    )
    expect(fansTable(snap, null, NOW, { timeZone: 'America/Los_Angeles' }).nextExpectedOn).toBe(
      '2026-12-02'
    )
  })
})

function preEndIn(expected: string): ArtistMomentPoint {
  return { ...point('pre_end', null, false), expected_on: expected }
}

describe('formatShortDate', () => {
  it('ISO con hora y fecha sola', () => {
    expect(formatShortDate('2026-12-06', 'es')).toBe('6 dic')
    expect(formatShortDate('2026-11-28T09:15:00Z', 'en')).toBe('Nov 28')
    expect(formatShortDate(null, 'es')).toBe('')
    expect(formatShortDate('nope', 'es')).toBe('')
  })
})

describe('careerLabelKey', () => {
  it('valores conocidos, normalizados', () => {
    expect(careerLabelKey('Superstar', 'growth')).toEqual({
      stage: 'artistData.career.stage.superstar',
      trend: 'artistData.career.trend.growth',
    })
    expect(careerLabelKey('mid-level', 'Explosive Growth')).toEqual({
      stage: 'artistData.career.stage.mid_level',
      trend: 'artistData.career.trend.explosive_growth',
    })
  })
  it('etapa desconocida o vacía → null; tendencia desconocida → solo etapa', () => {
    expect(careerLabelKey('galactic', 'growth')).toBeNull()
    expect(careerLabelKey(null, 'growth')).toBeNull()
    expect(careerLabelKey(undefined, undefined)).toBeNull()
    expect(careerLabelKey('mainstream', 'sideways')).toEqual({
      stage: 'artistData.career.stage.mainstream',
      trend: null,
    })
  })
})

describe('groupAudience', () => {
  it('ciudades bajo su país, en el orden de countries; huérfanas al final', () => {
    const aud = tourAudienceFixture()
    const groups = groupAudience(aud.countries, [
      ...aud.cities,
      { ...aud.cities[0], name: 'Lisboa', country_code: 'PT' },
    ])
    expect(groups.map((g) => g.country?.code ?? null)).toEqual(['ES', 'MT', null])
    expect(groups[0].cities.map((c) => c.name)).toEqual(['Madrid', 'Barcelona'])
    expect(groups[1].cities).toEqual([])
    expect(groups[2].cities.map((c) => c.name)).toEqual(['Lisboa'])
  })
  it('vacío', () => {
    expect(groupAudience(null, undefined)).toEqual([])
  })
})

describe('fansTable', () => {
  it('con puntos: 3 columnas, filas con algún valor, columna actual y próxima consulta', () => {
    const table = fansTable(readySnapshot(), null, TODAY)
    expect(table.columns.map((c) => [c.key, c.state])).toEqual([
      ['created', 'captured'],
      ['start', 'captured'],
      ['pre_end', 'pending'],
    ])
    expect(table.rows.map((r) => r.key)).toEqual([
      'sp_monthly_listeners',
      'sp_followers',
      'ins_followers',
    ])
    expect(table.rows[0].values).toEqual([58_600_000, 60_100_000, null])
    expect(table.currentIndex).toBe(1)
    expect(table.nextExpectedOn).toBe('2026-12-06')
  })

  it('sin puntos capturados → una columna «Hoy» con el snapshot y respaldo de seguidores', () => {
    const snap = readySnapshot({ moments: [point('created', null, false)] })
    snap.data!.metrics.sp_followers = null
    const table = fansTable(snap, 1234, TODAY)
    expect(table.columns).toEqual([{ key: 'today', state: 'today', date: null }])
    expect(table.rows.map((r) => [r.key, r.values[0]])).toEqual([
      ['sp_monthly_listeners', 60_100_000],
      ['sp_followers', 1234],
      ['ins_followers', 90_000_000],
    ])
    expect(table.currentIndex).toBe(0)
    expect(table.nextExpectedOn).toBe('2026-12-06')
  })

  it('modo «Hoy» con momentos en cola → nextExpectedOn del primero pendiente', () => {
    const snap = readySnapshot({
      moments: [
        { ...point('created', null, false), expected_on: '2026-12-02' },
        { ...point('start', null, false), expected_on: '2026-12-10' },
      ],
    })
    const table = fansTable(snap, null, TODAY)
    expect(table.columns[0].key).toBe('today')
    expect(table.nextExpectedOn).toBe('2026-12-02')
  })

  it('puntos capturados sin cifras → «Hoy»', () => {
    const snap = readySnapshot({ moments: [point('created', null), point('start', null)] })
    const table = fansTable(snap, null, TODAY)
    expect(table.columns.map((c) => c.key)).toEqual(['today'])
    expect(table.rows[0].values).toEqual([60_100_000])
  })

  it('backend antiguo (sin moments) → «Hoy»; sin datos → vacío', () => {
    const snap = readySnapshot()
    delete snap.moments
    expect(fansTable(snap, null, TODAY).columns[0].key).toBe('today')
    expect(fansTable(readySnapshot({ data: null, status: 'pending' }))).toMatchObject({
      columns: [],
      rows: [],
    })
  })

  it('momentsFixture no tiene TikTok ni YouTube → esas filas no salen', () => {
    const snap = readySnapshot({ moments: momentsFixture() })
    expect(fansTable(snap, null, TODAY).rows.some((r) => r.key === 'tiktok_followers')).toBe(false)
  })
})
