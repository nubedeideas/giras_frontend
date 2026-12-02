import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import type { ArtistSnapshotMetrics, TourFull } from '@/composables/useTours'
import { API_BASE } from '@/utils/apiClient'
import { jsonResponse, mockFetch } from '@/test/http'
import { readySnapshot } from '@/test/artistSnapshot'
import TourArtistCard from './TourArtistCard.vue'

function tour(extra: Partial<TourFull> = {}): TourFull {
  return {
    uuid: 'T1',
    name: 'Gira Norte',
    artist_name: 'Shakira',
    genre: 'Pop',
    spotify_image_url: 'https://i.scdn.co/old.jpg',
    spotify_followers: 1_500_000,
    spotify_artist_id: '308',
    artist_snapshot: null,
    ...extra,
  } as unknown as TourFull
}

/** Texto con espacios normalizados (Intl usa espacios duros en «47,3 M»). */
function txt(el: { text: () => string }): string {
  return el.text().replace(/\s+/g, ' ').trim()
}

function mountCard(props: { tour?: TourFull; isAdmin?: boolean } = {}) {
  return mount(TourArtistCard, {
    props: { tour: props.tour ?? tour(), isAdmin: props.isAdmin ?? true },
    global: { plugins: [i18n] },
  })
}

function apiError(status: number, code?: string, extra: Record<string, unknown> = {}) {
  return jsonResponse(
    {
      success: false,
      error: { message: 'x', status_code: status, details: code ? { code: [code], ...extra } : {} },
    },
    status
  )
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-02T12:00:00Z'))
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('TourArtistCard sin snapshot', () => {
  it('pinta lo de siempre (imagen, nombre, género, seguidores) sin botón ni Chartmetric ni fetch', () => {
    const fn = mockFetch()
    const w = mountCard()
    const section = w.get('[data-testid="tour-details-artist"]')
    expect(section.find('img').attributes('src')).toBe('https://i.scdn.co/old.jpg')
    expect(txt(section)).toContain('Shakira')
    expect(txt(section)).toContain('Pop')
    expect(txt(w.get('[data-testid="tour-details-followers"]'))).toBe(
      '1,5 M seguidores en Spotify'
    )
    expect(txt(w)).not.toContain('Chartmetric')
    expect(w.find('[data-testid="artist-refresh"]').exists()).toBe(false)
    expect(w.find('[data-testid="artist-data"]').exists()).toBe(false)
    expect(fn).not.toHaveBeenCalled()
  })

  it('sin el campo (backend antiguo) el marcado es idéntico a null', () => {
    const withNull = mountCard().html()
    const withoutField = mountCard({
      tour: tour({ artist_snapshot: undefined }),
    }).html()
    expect(withoutField).toBe(withNull)
  })

  it('sin seguidores no pinta la línea', () => {
    const w = mountCard({ tour: tour({ spotify_followers: 0 }) })
    expect(w.find('[data-testid="tour-details-followers"]').exists()).toBe(false)
  })
})

describe('TourArtistCard con snapshot ready', () => {
  it('métricas, rank, país, ciudades, enlaces seguros y pie con la fecha', () => {
    const w = mountCard({ tour: tour({ artist_snapshot: readySnapshot() }) })
    expect(w.find('img').attributes('src')).toBe('https://cm.test/shakira.jpg')
    expect(txt(w.get('[data-testid="artist-place"]'))).toBe('Barranquilla · Colombia')
    expect(txt(w.get('[data-testid="artist-genres"]'))).toBe('latin · pop · reggaeton')
    expect(txt(w.get('[data-testid="artist-rank"]'))).toBe('N.º 42 en Chartmetric')
    expect(w.get('[data-testid="artist-rank"]').attributes('data-status')).toBe('off')

    const metrics = w.findAll('[data-metric]')
    expect(metrics.map((m) => m.attributes('data-metric'))).toEqual([
      'sp_monthly_listeners',
      'sp_followers',
      'ins_followers',
    ])
    expect(txt(metrics[1])).toContain('47,3 M')
    expect(txt(metrics[1])).toContain('Seguidores en Spotify')
    expect(metrics[1].get('dd').classes()).toEqual(expect.arrayContaining(['font-time', 'tnum']))
    expect(txt(w)).not.toContain('TikTok')
    expect(txt(w)).not.toContain('YouTube')

    const cities = w.get('[data-testid="artist-top-cities"]')
    expect(txt(cities)).toContain('Dónde le escuchan más')
    expect(txt(cities)).toContain('Ciudad de México')
    expect(txt(cities)).toContain('México')
    expect(cities.findAll('li')).toHaveLength(2)

    const links = w.findAll('[data-testid="artist-links"] a')
    expect(links.map((a) => a.attributes('data-domain'))).toEqual(['spotify', 'instagram'])
    for (const a of links) {
      expect(a.attributes('rel')).toBe('noopener noreferrer')
      expect(a.attributes('target')).toBe('_blank')
    }
    expect(w.html()).not.toContain('javascript:')

    const updated = w.get('[data-testid="artist-updated"]')
    expect(txt(updated)).toBe('Datos de Chartmetric · actualizado ayer')
    const time = updated.get('time')
    expect(time.attributes('datetime')).toBe('2026-12-01T10:00:00Z')
    expect(time.classes()).toEqual(expect.arrayContaining(['font-time', 'tnum']))
    // La línea antigua de seguidores no se repite con métricas.
    expect(w.find('[data-testid="tour-details-followers"]').exists()).toBe(false)
  })

  it('sp_followers nulo en el snapshot → usa los seguidores de la gira', () => {
    const base = readySnapshot()
    const w = mountCard({
      tour: tour({
        spotify_followers: 1_500_000,
        artist_snapshot: {
          ...base,
          data: { ...base.data!, metrics: { ...base.data!.metrics, sp_followers: null } },
        },
      }),
    })
    expect(txt(w.get('[data-metric="sp_followers"]'))).toContain('1,5 M')
  })

  it('ciudades solo si vienen; hasta 5', () => {
    const base = readySnapshot()
    const without = mountCard({
      tour: tour({ artist_snapshot: { ...base, data: { ...base.data!, top_cities: [] } } }),
    })
    expect(without.find('[data-testid="artist-top-cities"]').exists()).toBe(false)

    const many = Array.from({ length: 7 }, (_, i) => ({
      name: `Ciudad ${i}`,
      country_code: null,
      listeners: 1000 - i,
    }))
    const w = mountCard({
      tour: tour({ artist_snapshot: { ...base, data: { ...base.data!, top_cities: many } } }),
    })
    expect(w.findAll('[data-testid="artist-top-cities"] li')).toHaveLength(5)
  })

  it('sin métricas → texto de sin cifras', () => {
    const base = readySnapshot()
    const metrics = Object.fromEntries(Object.keys(base.data!.metrics).map((k) => [k, null]))
    const w = mountCard({
      tour: tour({
        spotify_followers: 0,
        artist_snapshot: {
          ...base,
          data: { ...base.data!, metrics: metrics as unknown as ArtistSnapshotMetrics },
        },
      }),
    })
    expect(txt(w.get('[data-testid="artist-no-metrics"]'))).toBe(
      'Chartmetric no tiene cifras de este artista'
    )
  })

  it('el botón solo lo ve un admin', () => {
    const member = mountCard({ tour: tour({ artist_snapshot: readySnapshot() }), isAdmin: false })
    expect(member.find('[data-testid="artist-refresh"]').exists()).toBe(false)
    const admin = mountCard({ tour: tour({ artist_snapshot: readySnapshot() }) })
    expect(txt(admin.get('[data-testid="artist-refresh"]'))).toBe('Actualizar')
    expect(admin.get('[data-testid="artist-refresh"]').attributes('disabled')).toBeUndefined()
  })

  it('can_refresh=false → deshabilitado con «Podrás actualizar…»', () => {
    const w = mountCard({
      tour: tour({
        artist_snapshot: readySnapshot({
          can_refresh: false,
          next_refresh_at: '2026-12-02T17:00:00Z',
        }),
      }),
    })
    expect(w.get('[data-testid="artist-refresh"]').attributes('disabled')).toBeDefined()
    expect(txt(w.get('[data-testid="artist-next-refresh"]'))).toBe(
      'Podrás actualizar dentro de 5 horas'
    )
  })
})

describe('TourArtistCard pending y error', () => {
  it('next_refresh_at ya pasado → el botón se habilita aunque can_refresh sea false', () => {
    const w = mountCard({
      tour: tour({
        artist_snapshot: readySnapshot({
          can_refresh: false,
          next_refresh_at: '2026-12-02T11:00:00Z',
        }),
      }),
    })
    expect(w.get('[data-testid="artist-refresh"]').attributes('disabled')).toBeUndefined()
    expect(w.find('[data-testid="artist-next-refresh"]').exists()).toBe(false)
  })

  it('miembro no admin: sin botón aunque can_refresh venga true', () => {
    const w = mountCard({ tour: tour({ artist_snapshot: readySnapshot() }), isAdmin: false })
    expect(w.find('[data-testid="artist-refresh"]').exists()).toBe(false)
  })

  it('pending → esqueleto, texto y botón para admin', () => {
    const w = mountCard({
      tour: tour({
        artist_snapshot: readySnapshot({ status: 'pending', fetched_at: null, data: null }),
      }),
    })
    expect(txt(w.get('[data-testid="artist-pending"]'))).toContain(
      'Estamos trayendo los datos del artista'
    )
    expect(w.find('[data-testid="tour-details-followers"]').exists()).toBe(true)
    expect(w.find('[data-testid="artist-refresh"]').exists()).toBe(true)
    expect(w.get('[data-testid="artist-pending"]').html()).not.toContain('opacity')
  })

  it('error → badge «Sin datos de Chartmetric por ahora»', () => {
    const w = mountCard({
      tour: tour({
        artist_snapshot: readySnapshot({
          status: 'error',
          fetched_at: null,
          data: null,
          last_error_code: 'auth_failed',
        }),
      }),
    })
    const badge = w.get('[data-testid="artist-error"] [data-status]')
    expect(txt(badge)).toBe('Sin datos de Chartmetric por ahora')
    expect(badge.attributes('data-status')).toBe('off')
    expect(txt(w)).not.toContain('auth_failed')
  })
})

describe('TourArtistCard: Actualizar', () => {
  it('OK → «Actualizando…», datos nuevos, aviso y emit con el uuid', async () => {
    const fresh = readySnapshot({
      fetched_at: '2026-12-02T12:00:00Z',
      can_refresh: false,
      next_refresh_at: '2026-12-03T12:00:00Z',
    })
    fresh.data!.metrics.sp_followers = 50_000_000
    let resolve: (r: Response) => void = () => {}
    const fn = vi.fn<typeof fetch>(() => new Promise<Response>((r) => (resolve = r)))
    vi.stubGlobal('fetch', fn)

    const w = mountCard({ tour: tour({ artist_snapshot: readySnapshot() }) })
    await w.get('[data-testid="artist-refresh"]').trigger('click')
    const btn = w.get('[data-testid="artist-refresh"]')
    expect(btn.text()).toBe('Actualizando…')
    expect(btn.attributes('aria-busy')).toBe('true')
    expect(btn.attributes('disabled')).toBeDefined()
    expect(String(fn.mock.calls[0][0])).toBe(`${API_BASE}/tours/T1/artist/refresh/`)

    resolve(jsonResponse({ refreshed: true, artist_snapshot: fresh }))
    await flushPromises()

    expect(txt(w.get('[data-testid="artist-refreshed"]'))).toBe('Datos actualizados')
    expect(txt(w.get('[data-metric="sp_followers"]'))).toContain('50 M')
    expect(txt(w.get('[data-testid="artist-updated"]'))).toContain('hace un momento')
    expect(w.get('[data-testid="artist-refresh"]').attributes('disabled')).toBeDefined()
    expect(w.emitted('refreshed')?.[0]).toEqual(['T1', fresh])
  })

  it('refreshed=false → mismos datos sin aviso', async () => {
    mockFetch(jsonResponse({ refreshed: false, artist_snapshot: readySnapshot() }))
    const w = mountCard({ tour: tour({ artist_snapshot: readySnapshot() }) })
    await w.get('[data-testid="artist-refresh"]').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="artist-refreshed"]').exists()).toBe(false)
    expect(w.emitted('refreshed')).toHaveLength(1)
  })

  const cases: [string, Response, string][] = [
    [
      '409 too soon',
      apiError(409, 'artist_refresh_too_soon', { next_refresh_at: ['2026-12-02T15:00:00Z'] }),
      'Ya se actualizó hace poco. Puedes volver a hacerlo una vez al día. Podrás actualizar dentro de 3 horas',
    ],
    [
      '503 unavailable',
      apiError(503, 'artist_data_unavailable'),
      'Los datos de Chartmetric no están disponibles ahora mismo.',
    ],
    [
      '502 provider',
      apiError(502, 'artist_data_provider_error'),
      'Chartmetric no ha respondido. Inténtalo más tarde.',
    ],
    [
      '409 too soon sin next_refresh_at',
      apiError(409, 'artist_refresh_too_soon'),
      'Ya se actualizó hace poco. Puedes volver a hacerlo una vez al día.',
    ],
    [
      '409 in progress',
      apiError(409, 'artist_refresh_in_progress'),
      'Ya se están actualizando estos datos. Espera un momento.',
    ],
    [
      '409 not linked',
      apiError(409, 'artist_not_linked'),
      'Esta gira no tiene un artista de Chartmetric vinculado.',
    ],
    [
      '403 → genérico',
      jsonResponse({ detail: 'No tienes permiso.' }, 403),
      'No se han podido actualizar los datos del artista.',
    ],
    [
      '429 throttle',
      jsonResponse({ detail: 'Request was throttled.' }, 429),
      'Has actualizado demasiadas veces. Inténtalo dentro de un rato.',
    ],
  ]

  for (const [name, response, message] of cases) {
    it(`${name} → mensaje traducido y los datos se quedan`, async () => {
      mockFetch(response)
      const w = mountCard({ tour: tour({ artist_snapshot: readySnapshot() }) })
      await w.get('[data-testid="artist-refresh"]').trigger('click')
      await flushPromises()
      const err = w.get('[data-testid="artist-refresh-error"]')
      expect(txt(err)).toBe(message)
      expect(txt(err)).not.toMatch(/artist_|_error|throttled/)
      expect(txt(w.get('[data-metric="sp_followers"]'))).toContain('47,3 M')
      expect(w.emitted('refreshed')).toBeUndefined()
    })
  }

  it('409 too soon deshabilita el botón hasta next_refresh_at', async () => {
    mockFetch(
      apiError(409, 'artist_refresh_too_soon', { next_refresh_at: ['2026-12-02T15:00:00Z'] })
    )
    const w = mountCard({ tour: tour({ artist_snapshot: readySnapshot() }) })
    await w.get('[data-testid="artist-refresh"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="artist-refresh"]').attributes('disabled')).toBeDefined()
  })

  it('cambiar de gira durante la petición descarta la respuesta', async () => {
    let resolve: (r: Response) => void = () => {}
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(() => new Promise<Response>((r) => (resolve = r)))
    )
    const w = mountCard({ tour: tour({ artist_snapshot: readySnapshot() }) })
    await w.get('[data-testid="artist-refresh"]').trigger('click')

    const other = readySnapshot({ provider_artist_id: '4679' })
    other.data!.name = 'Maluma'
    await w.setProps({
      tour: tour({ uuid: 'T9', artist_name: 'Maluma', artist_snapshot: other }),
    })
    const fresh = readySnapshot()
    fresh.data!.metrics.sp_followers = 50_000_000
    resolve(jsonResponse({ refreshed: true, artist_snapshot: fresh }))
    await flushPromises()

    expect(w.emitted('refreshed')).toBeUndefined()
    expect(w.find('[data-testid="artist-refreshed"]').exists()).toBe(false)
    expect(txt(w.get('[data-metric="sp_followers"]'))).toContain('47,3 M')
    expect(txt(w.get('[data-testid="artist-refresh"]'))).toBe('Actualizar')
  })
})
