import type { ArtistSnapshot } from '@/composables/useTours'

/** Snapshot `ready` de Chartmetric con todos los bloques (spec 2026-12-02, §5). */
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
    },
    ...extra,
  }
}
