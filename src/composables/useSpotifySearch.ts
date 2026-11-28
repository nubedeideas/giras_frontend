import { apiClient } from '@/utils/apiClient'

/**
 * Artista de GET /api/tours/spotify_search/?q= (proveedor según `ARTIST_DATA_PROVIDER`).
 * Con Chartmetric el `id` es numérico, solo trae `external_urls.chartmetric` y
 * `followers.total` llega a 0 (la búsqueda no da seguidores: hay que pedir el detalle).
 */
export interface SpotifyArtist {
  id: string | number
  name: string
  external_urls: { spotify?: string; chartmetric?: string }
  images: { url: string; height?: number; width?: number }[]
  followers: { total: number | null }
  genres: string[]
}

/**
 * GET /api/tours/artist_details/?id= (throttle `artist_details`, caché 24 h por artista).
 * `followers.total` es null cuando el proveedor no tiene el dato (0 se devuelve como null).
 */
export type ArtistDetails = SpotifyArtist & {
  id: string
  provider: 'chartmetric' | 'spotify'
}

// ─── Public API ───────────────────────────────────────────────────────────────

export function searchSpotifyArtists(query: string): Promise<SpotifyArtist[]> {
  return apiClient.get<SpotifyArtist[]>(`/tours/spotify_search/?q=${encodeURIComponent(query)}`, {
    fallback: 'No se ha podido buscar el artista',
  })
}

export function getArtistDetails(id: string): Promise<ArtistDetails> {
  return apiClient.get<ArtistDetails>(`/tours/artist_details/?id=${encodeURIComponent(id)}`, {
    fallback: 'No se han podido obtener los datos del artista',
  })
}

/** Cifra compacta según el idioma: es «47,3 M», en «47.3M». */
export function formatFollowers(n: number, locale = 'es'): string {
  return new Intl.NumberFormat(locale === 'es' ? 'es-ES' : 'en-GB', {
    notation: 'compact',
    maximumFractionDigits: 1,
  }).format(n)
}
