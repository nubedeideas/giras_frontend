import type { ArtistMomentPoint, ArtistSnapshot, TourAudience } from '@/composables/useTours'

/**
 * Momentos del anexo 2026-12-02 con «hoy» = 2026-12-02: `created` y `start` capturados,
 * `pre_end` pendiente para el 6 dic. Oyentes 58,6 M → 60,1 M (+2,6 %).
 */
export function momentsFixture(): ArtistMomentPoint[] {
  return [
    {
      moment: 'created',
      captured_at: '2026-11-28T09:15:00Z',
      fetched_at: '2026-11-28T09:00:00Z',
      expected_on: null,
      metrics: {
        sp_monthly_listeners: 58_600_000,
        sp_followers: 47_000_000,
        ins_followers: 89_200_000,
        tiktok_followers: null,
        ycs_subscribers: null,
        cm_artist_rank: 44,
      },
    },
    {
      moment: 'start',
      captured_at: '2026-12-01T10:40:00Z',
      fetched_at: '2026-12-01T10:00:00Z',
      expected_on: null,
      metrics: {
        sp_monthly_listeners: 60_100_000,
        sp_followers: 47_301_720,
        ins_followers: null,
        tiktok_followers: null,
        ycs_subscribers: null,
        cm_artist_rank: 42,
      },
    },
    {
      moment: 'pre_end',
      captured_at: null,
      fetched_at: null,
      expected_on: '2026-12-06',
      metrics: null,
    },
  ]
}

/** España (4 shows: Madrid y Barcelona) en el top, Malta fuera y 1 show sin ubicación. */
export function tourAudienceFixture(extra: Partial<TourAudience> = {}): TourAudience {
  return {
    status: 'ready',
    source: 'spotify_wpl',
    top_n: 50,
    is_estimate: true,
    countries: [
      {
        code: 'ES',
        shows: 4,
        in_top: true,
        listeners: 2_100_000,
        rank: 3,
        listeners_at_created: 2_000_000,
      },
      {
        code: 'MT',
        shows: 1,
        in_top: false,
        listeners: null,
        rank: null,
        listeners_at_created: null,
      },
    ],
    cities: [
      {
        name: 'Madrid',
        country_code: 'ES',
        shows: 2,
        in_top: true,
        listeners: 612_000,
        rank: 4,
        top_artist: 'Quevedo',
      },
      {
        name: 'Barcelona',
        country_code: 'ES',
        shows: 2,
        in_top: true,
        listeners: 498_000,
        rank: 6,
        top_artist: null,
      },
    ],
    shows_without_place: 1,
    ...extra,
  }
}

/**
 * Snapshot `ready` de Chartmetric con todos los bloques (spec 2026-12-02, §5, y su anexo: momentos,
 * audiencia de la gira, etapa de carrera, agencia y sello).
 */
export function readySnapshot(extra: Partial<ArtistSnapshot> = {}): ArtistSnapshot {
  return {
    source: 'chartmetric',
    provider_artist_id: '308',
    status: 'ready',
    fetched_at: '2026-12-01T10:00:00Z',
    next_refresh_at: '2026-12-02T10:00:00Z',
    can_refresh: true,
    last_error_code: '',
    data: {
      name: 'Shakira',
      image_url: 'https://cm.test/shakira.jpg',
      country_code: 'CO',
      hometown_city: 'Barranquilla',
      current_city: null,
      genres: ['latin', 'pop', 'reggaeton', 'dance'],
      cm_artist_rank: 42,
      metrics: {
        sp_monthly_listeners: 60_100_000,
        sp_followers: 47_301_720,
        ins_followers: 90_000_000,
        tiktok_followers: null,
        ycs_subscribers: 0,
        deezer_fans: 1000,
        sp_popularity: 88,
      },
      top_cities: [
        { name: 'Ciudad de México', country_code: 'MX', listeners: 2_100_000 },
        { name: 'Madrid', country_code: 'ES', listeners: 1_200_000 },
      ],
      links: {
        spotify: 'https://open.spotify.com/artist/x',
        instagram: 'https://instagram.com/shakira',
        website: 'javascript:alert(1)',
      },
      career_stage: 'superstar',
      career_trend: 'growth',
      booking_agent: 'WME',
      record_label: 'Sony Music Latin',
    },
    moments: momentsFixture(),
    tour_audience: tourAudienceFixture(),
    ...extra,
  }
}
