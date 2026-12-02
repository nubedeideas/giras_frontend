import { describe, expect, it } from 'vitest'
import { DateTime } from 'luxon'
import { ApiError } from '@/utils/apiClient'
import { readySnapshot } from '@/test/artistSnapshot'
import {
  artistRefreshErrorKey,
  countryName,
  formatNextRefresh,
  nextRefreshFromError,
  safeLinks,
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

describe('safeLinks', () => {
  it('filtra dominios y esquemas, en el orden fijo', () => {
    const links = safeLinks({
      website: 'https://shakira.com',
      youtube: 'http://youtube.com/s',
      facebook: 'https://facebook.com/s',
      instagram: 'javascript:alert(1)',
      spotify: 'https://open.spotify.com/artist/x',
      tiktok: '',
    })
    expect(links.map((l) => l.domain)).toEqual(['spotify', 'youtube', 'website'])
    expect(links[0].labelKey).toBe('artistData.links.spotify')
  })

  it('null → vacío', () => {
    expect(safeLinks(null)).toEqual([])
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
