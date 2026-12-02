import { apiClient } from '@/utils/apiClient'
import type { ArtistRefreshResponse } from '@/composables/useTours'

/**
 * POST /api/tours/{uuid}/artist/refresh/ (solo admins de la gira, throttle 10/h por usuario).
 *
 * Refresca el snapshot de Chartmetric del artista de la gira y lo devuelve. Errores con
 * `details.code`: 409 `artist_refresh_too_soon` (+ `details.next_refresh_at`),
 * `artist_refresh_in_progress`, `artist_not_linked`; 502 `artist_data_provider_error`; 503
 * `artist_data_unavailable`; 429 del throttle sin código. Se traducen con
 * `artistRefreshErrorKey` (`utils/artistSnapshot.ts`).
 */
export function refreshArtistSnapshot(tourUuid: string): Promise<ArtistRefreshResponse> {
  return apiClient.post<ArtistRefreshResponse>(`/tours/${tourUuid}/artist/refresh/`)
}
