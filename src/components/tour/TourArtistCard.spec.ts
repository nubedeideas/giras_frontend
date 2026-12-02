import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import type { ArtistSnapshotMetrics, TourFull } from '@/composables/useTours'
import { API_BASE } from '@/utils/apiClient'
import { jsonResponse, mockFetch } from '@/test/http'
import { readySnapshot, tourAudienceFixture } from '@/test/artistSnapshot'
import { useAuthStore, type AuthUser } from '@/stores/auth'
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

/**
 * `superuser` (por defecto true) decide el botón «Actualizar» (anexo 2026-12-02, E4). Ser admin
 * u owner de la gira no cuenta: el card ya no recibe `isAdmin`.
 */
function mountCard(props: { tour?: TourFull; superuser?: boolean } = {}) {
  useAuthStore().user = { is_superuser: props.superuser ?? true } as AuthUser
  return mount(TourArtistCard, {
    props: { tour: props.tour ?? tour() },
    global: { plugins: [i18n] },
  })
}

/** Snapshot como lo da un backend anterior al anexo (sin `moments` ni `tour_audience`). */
function legacySnapshot() {
  const snap = readySnapshot()
  delete snap.moments
  delete snap.tour_audience
  return snap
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
  it('cabecera, tabla «Fans en la gira», pie con la fecha; sin enlaces ni «Dónde le escuchan más»', () => {
    const w = mountCard({ tour: tour({ artist_snapshot: readySnapshot() }) })
    expect(w.find('img').attributes('src')).toBe('https://cm.test/shakira.jpg')
    expect(txt(w.get('[data-testid="artist-place"]'))).toBe('Barranquilla · Colombia')
    expect(txt(w.get('[data-testid="artist-genres"]'))).toBe('latin · pop · reggaeton')
    expect(txt(w.get('[data-testid="artist-rank"]'))).toBe('N.º 42 en Chartmetric')
    expect(w.get('[data-testid="artist-rank"]').attributes('data-status')).toBe('off')

    // Sin rejilla de métricas sueltas: todo va en la tabla.
    expect(w.find('[data-testid="artist-metrics"]').exists()).toBe(false)
    expect(txt(w.get('[data-testid="artist-fans"]'))).toContain('Fans en la gira')
    const rows = w.findAll('tr[data-metric]')
    expect(rows.map((r) => r.attributes('data-metric'))).toEqual([
      'sp_monthly_listeners',
      'sp_followers',
      'ins_followers',
    ])
    expect(txt(rows[1].get('th'))).toBe('Seguidores en Spotify')
    expect(txt(w.get('[data-metric="sp_followers"]'))).toContain('47,3 M')
    expect(txt(w)).not.toContain('TikTok')
    expect(txt(w)).not.toContain('YouTube')

    expect(w.find('[data-testid="artist-top-cities"]').exists()).toBe(false)
    expect(w.find('[data-testid="artist-links"]').exists()).toBe(false)
    expect(txt(w)).not.toContain('Dónde le escuchan más')
    expect(w.find('a').exists()).toBe(false)
    expect(w.html()).not.toContain('javascript:')

    const updated = w.get('[data-testid="artist-updated"]')
    expect(txt(updated)).toBe(
      'Datos de Chartmetric · actualizado ayer · próxima consulta el 6 dic'
    )
    const time = updated.get('time')
    expect(time.attributes('datetime')).toBe('2026-12-01T10:00:00Z')
    expect(time.classes()).toEqual(expect.arrayContaining(['font-time', 'tnum']))
    // La línea antigua de seguidores no se repite con métricas.
    expect(w.find('[data-testid="tour-details-followers"]').exists()).toBe(false)
  })

  it('sin puntos capturados: una columna «Hoy» con el snapshot; sp_followers nulo → el de la gira', () => {
    const base = readySnapshot({ moments: undefined })
    const w = mountCard({
      tour: tour({
        spotify_followers: 1_500_000,
        artist_snapshot: {
          ...base,
          data: { ...base.data!, metrics: { ...base.data!.metrics, sp_followers: null } },
        },
      }),
    })
    const heads = w.findAll('thead th[data-moment]')
    expect(heads.map((h) => h.attributes('data-moment'))).toEqual(['today'])
    expect(txt(heads[0])).toBe('Hoy')
    expect(txt(w.get('[data-metric="sp_followers"] td'))).toBe('1,5 M')
    expect(txt(w.get('[data-metric="sp_monthly_listeners"] td'))).toBe('60,1 M')
    expect(w.find('[data-testid="artist-next-moment"]').exists()).toBe(false)
  })

  it('sin métricas → texto de sin cifras', () => {
    const base = readySnapshot({ moments: [] })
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
    expect(w.find('[data-testid="artist-fans"]').exists()).toBe(false)
    expect(txt(w.get('[data-testid="artist-no-metrics"]'))).toBe(
      'Chartmetric no tiene cifras de este artista'
    )
  })

  it('el botón solo lo ve un superusuario; el admin de la gira no', () => {
    const tmAdmin = mountCard({
      tour: tour({ artist_snapshot: readySnapshot() }),
      superuser: false,
    })
    expect(tmAdmin.find('[data-testid="artist-refresh"]').exists()).toBe(false)
    expect(tmAdmin.find('[data-testid="artist-next-refresh"]').exists()).toBe(false)
    const su = mountCard({ tour: tour({ artist_snapshot: readySnapshot() }) })
    expect(txt(su.get('[data-testid="artist-refresh"]'))).toBe('Actualizar')
    expect(su.get('[data-testid="artist-refresh"]').attributes('disabled')).toBeUndefined()
  })

  it('sin usuario cargado no hay botón', () => {
    const w = mountCard({ tour: tour({ artist_snapshot: readySnapshot() }) })
    useAuthStore().user = null
    return w.vm.$nextTick().then(() => {
      expect(w.find('[data-testid="artist-refresh"]').exists()).toBe(false)
    })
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

  it('no superusuario: sin botón aunque can_refresh venga true', () => {
    const w = mountCard({ tour: tour({ artist_snapshot: readySnapshot() }), superuser: false })
    expect(w.find('[data-testid="artist-refresh"]').exists()).toBe(false)
  })

  it('pending → esqueleto, texto y botón para superusuario', () => {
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
    fresh.moments![1].metrics!.sp_followers = 50_000_000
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

describe('TourArtistCard: etapa de carrera, agencia y sello', () => {
  it('chip «Superestrella · en crecimiento» y línea de agencia y sello', () => {
    const w = mountCard({ tour: tour({ artist_snapshot: readySnapshot() }) })
    const chip = w.get('[data-testid="artist-career"]')
    expect(txt(chip)).toBe('Superestrella · en crecimiento')
    expect(chip.classes()).toEqual(expect.arrayContaining(['bg-lime-soft', 'text-olive']))
    expect(txt(w.get('[data-testid="artist-agency"]'))).toBe(
      'Agencia: WME · Sello: Sony Music Latin'
    )
  })

  it('etapa desconocida → sin chip; tendencia desconocida → solo la etapa', () => {
    const base = readySnapshot()
    const unknown = mountCard({
      tour: tour({
        artist_snapshot: { ...base, data: { ...base.data!, career_stage: 'galactic' } },
      }),
    })
    expect(unknown.find('[data-testid="artist-career"]').exists()).toBe(false)
    const onlyStage = mountCard({
      tour: tour({
        artist_snapshot: {
          ...base,
          data: { ...base.data!, career_stage: 'Mainstream', career_trend: 'sideways' },
        },
      }),
    })
    expect(txt(onlyStage.get('[data-testid="artist-career"]'))).toBe('Mainstream')
  })

  it('sin agencia ni sello (o backend antiguo) → no hay línea', () => {
    const base = readySnapshot()
    const w = mountCard({
      tour: tour({
        artist_snapshot: {
          ...base,
          data: { ...base.data!, booking_agent: null, record_label: undefined },
        },
      }),
    })
    expect(w.find('[data-testid="artist-agency"]').exists()).toBe(false)
    const onlyLabel = mountCard({
      tour: tour({
        artist_snapshot: { ...base, data: { ...base.data!, booking_agent: '' } },
      }),
    })
    expect(txt(onlyLabel.get('[data-testid="artist-agency"]'))).toBe('Sello: Sony Music Latin')
  })
})

describe('TourArtistCard: fans en la gira', () => {
  it('3 columnas: capturado con fecha, pendiente con «el {fecha}», valores y «—»', () => {
    const w = mountCard({ tour: tour({ artist_snapshot: readySnapshot() }) })
    const block = w.get('[data-testid="artist-fans"]')
    expect(txt(block)).toContain('Fans en la gira')
    const heads = block.findAll('thead th[data-moment]')
    expect(heads.map((h) => h.attributes('data-moment'))).toEqual(['created', 'start', 'pre_end'])
    expect(heads[0].findAll('span').map(txt)).toEqual(['Al crear', '28 nov'])
    expect(heads[1].attributes('data-state')).toBe('captured')
    // Columna actual (última capturada) destacada.
    expect(heads[1].classes()).toContain('text-ink')
    expect(heads[0].classes()).toContain('text-ink-2')
    expect(heads[2].findAll('span').map(txt)).toEqual(['Antes de terminar', 'el 6 dic'])
    expect(heads[2].attributes('data-state')).toBe('pending')

    const listeners = block.findAll('tr[data-metric="sp_monthly_listeners"] td')
    expect(listeners.map(txt)).toEqual(['58,6 M', '60,1 M', '—'])
    expect(listeners[0].classes()).toEqual(expect.arrayContaining(['font-time', 'tnum']))
    expect(listeners[1].classes()).toContain('font-bold')
    expect(listeners[0].classes()).not.toContain('font-bold')
    // Instagram falta en `start` → «—».
    const ig = block.findAll('tr[data-metric="ins_followers"] td')
    expect(ig.map(txt)).toEqual(['89,2 M', '—', '—'])
  })

  it('subida → badge sent con el porcentaje', () => {
    const w = mountCard({ tour: tour({ artist_snapshot: readySnapshot() }) })
    const delta = w.get('[data-testid="artist-moments-delta"]')
    expect(txt(delta)).toBe('+2,6 % de oyentes desde que creaste la gira')
    expect(delta.attributes('data-status')).toBe('sent')
  })

  it('bajada → badge pending, nunca rojo', () => {
    const snap = readySnapshot()
    snap.moments![1].metrics!.sp_monthly_listeners = 58_014_000
    const w = mountCard({ tour: tour({ artist_snapshot: snap }) })
    const delta = w.get('[data-testid="artist-moments-delta"]')
    expect(txt(delta)).toBe('−1,0 % de oyentes desde que creaste la gira')
    expect(delta.attributes('data-status')).toBe('pending')
    expect(w.html()).not.toContain('failed')
  })

  it('«al empezar» con fecha pasada sigue pendiente mientras no llegue «antes de terminar»', () => {
    const snap = readySnapshot()
    snap.moments![1] = {
      moment: 'start',
      captured_at: null,
      fetched_at: null,
      expected_on: '2026-12-01',
      metrics: null,
    }
    const w = mountCard({ tour: tour({ artist_snapshot: snap }) })
    const head = w.get('thead th[data-moment="start"]')
    expect(head.attributes('data-state')).toBe('pending')
    expect(head.findAll('span').map(txt)).toEqual(['Al empezar', 'el 1 dic'])
    // Se reintenta en la próxima pasada: la próxima consulta es hoy.
    expect(txt(w.get('[data-testid="artist-next-moment"]'))).toBe('próxima consulta el 2 dic')
    // Un solo punto con valor → sin variación.
    expect(w.find('[data-testid="artist-moments-delta"]').exists()).toBe(false)
  })

  it('«al empezar» sin punto y «antes de terminar» ya capturado → omitido con «—»', () => {
    const snap = readySnapshot()
    snap.moments![1] = {
      moment: 'start',
      captured_at: null,
      fetched_at: null,
      expected_on: '2026-11-30',
      metrics: null,
    }
    snap.moments![2] = {
      moment: 'pre_end',
      captured_at: '2026-12-02T08:40:00Z',
      fetched_at: '2026-12-02T08:00:00Z',
      expected_on: null,
      metrics: { ...snap.moments![0].metrics!, sp_monthly_listeners: 59_000_000 },
    }
    const w = mountCard({ tour: tour({ artist_snapshot: snap }) })
    const head = w.get('thead th[data-moment="start"]')
    expect(head.attributes('data-state')).toBe('skipped')
    expect(head.findAll('span').map(txt)).toEqual(['Al empezar', '—'])
    expect(w.find('[data-testid="artist-next-moment"]').exists()).toBe(false)
  })

  it('«antes de terminar» atrasado: pendiente hasta end_date en la zona de la gira', () => {
    const snap = readySnapshot()
    snap.moments![2] = { ...snap.moments![2], expected_on: '2026-12-01' }
    // Ahora: 2026-12-02 12:00 UTC → 2 dic en Madrid, 3 dic en Auckland.
    const madrid = mountCard({
      tour: tour({ artist_snapshot: snap, timezone: 'Europe/Madrid', end_date: '2026-12-02' }),
    })
    const head = madrid.get('thead th[data-moment="pre_end"]')
    expect(head.attributes('data-state')).toBe('pending')
    expect(head.findAll('span').map(txt)).toEqual(['Antes de terminar', 'el 1 dic'])
    expect(txt(madrid.get('[data-testid="artist-next-moment"]'))).toBe(
      'próxima consulta el 2 dic'
    )

    const auckland = mountCard({
      tour: tour({ artist_snapshot: snap, timezone: 'Pacific/Auckland', end_date: '2026-12-02' }),
    })
    const late = auckland.get('thead th[data-moment="pre_end"]')
    expect(late.attributes('data-state')).toBe('skipped')
    expect(late.findAll('span').map(txt)).toEqual(['Antes de terminar', '—'])
  })

  it('variación que redondea a 0,0 % → badge off, no ámbar', () => {
    const snap = readySnapshot()
    // 58,6 M × (1 − 0,0004) → −0,04 %
    snap.moments![1].metrics!.sp_monthly_listeners = 58_576_560
    const w = mountCard({ tour: tour({ artist_snapshot: snap }) })
    const delta = w.get('[data-testid="artist-moments-delta"]')
    expect(txt(delta)).toBe('0,0 % de oyentes desde que creaste la gira')
    expect(delta.attributes('data-status')).toBe('off')
  })

  it('gira nueva: «al crear» en cola y «al empezar» futuro → «Hoy» y próxima consulta', () => {
    const snap = readySnapshot({
      moments: (
        [
          ['created', '2026-12-02'],
          ['start', '2026-12-10'],
          ['pre_end', '2026-12-14'],
        ] as const
      ).map(([moment, expected_on]) => ({
        moment,
        captured_at: null,
        fetched_at: null,
        expected_on,
        metrics: null,
      })),
    })
    const w = mountCard({ tour: tour({ artist_snapshot: snap }) })
    expect(w.findAll('thead th[data-moment]').map((h) => h.attributes('data-moment'))).toEqual([
      'today',
    ])
    expect(txt(w.get('[data-testid="artist-next-moment"]'))).toBe('próxima consulta el 2 dic')
  })

  it('puntos capturados sin ninguna cifra → cae a «Hoy» con el snapshot', () => {
    const snap = readySnapshot()
    for (const p of snap.moments!) {
      if (p.metrics) {
        p.metrics = {
          ...p.metrics,
          sp_monthly_listeners: null,
          sp_followers: null,
          ins_followers: null,
        }
      }
    }
    const w = mountCard({ tour: tour({ artist_snapshot: snap }) })
    expect(w.findAll('thead th[data-moment]').map((h) => h.attributes('data-moment'))).toEqual([
      'today',
    ])
    expect(txt(w.get('[data-metric="sp_monthly_listeners"] td'))).toBe('60,1 M')
  })

  it('sin punto «al crear» → no se pinta la variación', () => {
    const snap = readySnapshot()
    snap.moments![0] = { ...snap.moments![0], captured_at: null, metrics: null }
    snap.moments![2] = {
      ...snap.moments![2],
      captured_at: '2026-12-02T10:00:00Z',
      metrics: { ...snap.moments![1].metrics! },
    }
    const w = mountCard({ tour: tour({ artist_snapshot: snap }) })
    expect(w.find('[data-testid="artist-fans"]').exists()).toBe(true)
    expect(w.find('[data-testid="artist-moments-delta"]').exists()).toBe(false)
  })
})

describe('TourArtistCard: audiencia en los países de la gira', () => {
  it('país en el top con oyentes y n.º, ciudades anidadas con «N.º 1 en la ciudad»', () => {
    const w = mountCard({ tour: tour({ artist_snapshot: readySnapshot() }) })
    const block = w.get('[data-testid="artist-audience"]')
    expect(txt(block)).toContain('Audiencia en los países de la gira')
    const countries = block.findAll('[data-testid="audience-country"]')
    expect(countries.map((c) => c.attributes('data-code'))).toEqual(['ES', 'MT'])
    for (const part of ['España', '4 shows', '2,1 M oyentes', 'n.º 3']) {
      expect(txt(countries[0])).toContain(part)
    }

    const cities = block.findAll('[data-testid="audience-city"]')
    expect(cities).toHaveLength(2)
    const madrid = ['Madrid', '2 shows', '612 mil oyentes', 'n.º 4 · N.º 1 en la ciudad: Quevedo']
    for (const part of madrid) {
      expect(txt(cities[0])).toContain(part)
    }
    expect(txt(cities[1])).toContain('498 mil oyentes')
    expect(txt(cities[1])).toContain('n.º 6')
    expect(cities[1].find('[data-testid="audience-top-artist"]').exists()).toBe(false)
    expect(txt(block.get('[data-testid="artist-audience-note"]'))).toBe(
      'Oyentes mensuales de Spotify estimados por Chartmetric (top 50 de países y ciudades)'
    )
  })

  it('país fuera del top → «Fuera del top 50 de Chartmetric», nunca 0', () => {
    const w = mountCard({ tour: tour({ artist_snapshot: readySnapshot() }) })
    const malta = w.get('[data-testid="audience-country"][data-code="MT"]')
    expect(txt(malta)).toContain('Malta')
    expect(txt(malta)).toContain('1 show')
    expect(txt(malta.get('[data-testid="audience-not-in-top"]'))).toBe(
      'Fuera del top 50 de Chartmetric'
    )
    expect(malta.get('[data-testid="audience-not-in-top"]').attributes('data-status')).toBe('off')
    expect(txt(malta)).not.toContain('0 oyentes')
  })

  it('shows sin ubicación → aviso «Añade la ciudad al show»', () => {
    const w = mountCard({ tour: tour({ artist_snapshot: readySnapshot() }) })
    const row = w.get('[data-testid="audience-without-place"]')
    expect(txt(row)).toContain('1 show sin ubicación')
    expect(txt(row.get('[data-status]'))).toBe('Añade la ciudad al show')
    expect(row.get('[data-status]').attributes('data-status')).toBe('pending')

    const snap = readySnapshot({ tour_audience: tourAudienceFixture({ shows_without_place: 0 }) })
    const none = mountCard({ tour: tour({ artist_snapshot: snap }) })
    expect(none.find('[data-testid="audience-without-place"]').exists()).toBe(false)
  })

  it('sin endpoint → «Sin datos» por país, ciudades con cifra del top 5 y nota', () => {
    const base = tourAudienceFixture()
    const snap = readySnapshot({
      tour_audience: tourAudienceFixture({
        status: 'unavailable',
        source: 'top5',
        top_n: null,
        cities: [
          base.cities[0],
          { ...base.cities[1], in_top: false, listeners: null, rank: null },
        ],
      }),
    })
    const w = mountCard({ tour: tour({ artist_snapshot: snap }) })
    const countries = w.findAll('[data-testid="audience-country"]')
    expect(countries.map((c) => txt(c.get('[data-testid="audience-no-data"]')))).toEqual([
      'Sin datos',
      'Sin datos',
    ])
    const cities = w.findAll('[data-testid="audience-city"]')
    expect(cities).toHaveLength(1)
    expect(txt(cities[0])).toContain('Madrid')
    expect(txt(cities[0])).toContain('612 mil oyentes')
    expect(txt(w.get('[data-testid="artist-audience-note"]'))).toBe(
      'Chartmetric no da audiencia por país por ahora'
    )
  })

  it('en el top pero sin oyentes → solo el n.º, o «Sin datos»; nunca 0', () => {
    const base = tourAudienceFixture()
    const snap = readySnapshot({
      tour_audience: tourAudienceFixture({
        countries: [{ ...base.countries[0], listeners: null }],
        cities: [{ ...base.cities[0], listeners: null, rank: null, top_artist: null }],
      }),
    })
    const w = mountCard({ tour: tour({ artist_snapshot: snap }) })
    const spain = w.get('[data-testid="audience-country"]')
    expect(txt(spain)).toContain('n.º 3')
    expect(txt(spain)).not.toContain('oyentes')
    expect(spain.find('[data-testid="audience-no-data"]').exists()).toBe(false)
    const madrid = w.get('[data-testid="audience-city"]')
    expect(txt(madrid.get('[data-testid="audience-no-data"]'))).toBe('Sin datos')
    expect(txt(w)).not.toMatch(/(^|\s)0 oyentes/)
  })

  it('gira sin shows → mensaje', () => {
    const snap = readySnapshot({
      tour_audience: tourAudienceFixture({
        status: 'no_shows',
        countries: [],
        cities: [],
        shows_without_place: 0,
      }),
    })
    const w = mountCard({ tour: tour({ artist_snapshot: snap }) })
    expect(txt(w.get('[data-testid="artist-audience-no-shows"]'))).toBe(
      'Añade shows a la gira para ver la audiencia por país'
    )
    expect(w.find('[data-testid="audience-country"]').exists()).toBe(false)
  })
})

describe('TourArtistCard: backend anterior al anexo', () => {
  it('sin moments ni tour_audience → tabla con «Hoy», sin variación ni audiencia', () => {
    const w = mountCard({ tour: tour({ artist_snapshot: legacySnapshot() }) })
    expect(w.findAll('thead th[data-moment]').map((h) => h.attributes('data-moment'))).toEqual([
      'today',
    ])
    expect(w.find('[data-testid="artist-moments-delta"]').exists()).toBe(false)
    expect(w.find('[data-testid="artist-audience"]').exists()).toBe(false)
  })

  it('tour_audience null y moments vacío → tampoco', () => {
    const w = mountCard({
      tour: tour({ artist_snapshot: readySnapshot({ moments: [], tour_audience: null }) }),
    })
    expect(w.find('thead th[data-moment="created"]').exists()).toBe(false)
    expect(w.find('[data-testid="artist-audience"]').exists()).toBe(false)
  })
})
