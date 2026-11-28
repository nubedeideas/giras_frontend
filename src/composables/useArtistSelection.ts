import { ref, type Ref } from 'vue'
import { getArtistDetails, type SpotifyArtist } from '@/composables/useSpotifySearch'

/**
 * - `idle`: sin artista.
 * - `manual`: nombre escrito a mano (sin id del proveedor).
 * - `loading`: pidiendo GET /tours/artist_details/.
 * - `ready`: hay cifra de seguidores (> 0).
 * - `unknown`: el proveedor no la tiene o el detalle ha fallado.
 */
export type FollowersState = 'idle' | 'manual' | 'loading' | 'ready' | 'unknown'

export interface ArtistSelection {
  followers: Ref<number | null>
  state: Ref<FollowersState>
  /** Artista elegido: id vacío → `manual`; con id, seguidores de la búsqueda o del detalle. */
  select(artist: SpotifyArtist): void
  /** Edición: pide el detalle de un artista ya vinculado. */
  refresh(id: string): void
  reset(): void
}

/**
 * Seguidores del artista elegido, compartido por el onboarding y `TourForm`. Con Chartmetric la
 * búsqueda trae `followers.total = 0` y hay que pedir el detalle; Spotify ya los trae. Cualquier
 * error del detalle (404 si el backend aún no lo tiene, 429, 502, 503, red) deja `unknown`.
 */
export function useArtistSelection(): ArtistSelection {
  const followers = ref<number | null>(null)
  const state = ref<FollowersState>('idle')
  // Respuesta atrasada: elegir otro artista o `reset()` a mitad descarta la anterior.
  let request = 0

  async function load(id: string) {
    const req = ++request
    followers.value = null
    state.value = 'loading'
    try {
      const details = await getArtistDetails(id)
      if (req !== request) return
      const total = details.followers?.total ?? null
      if (typeof total === 'number' && total > 0) {
        followers.value = total
        state.value = 'ready'
      } else {
        state.value = 'unknown'
      }
    } catch {
      if (req === request) state.value = 'unknown'
    }
  }

  function select(artist: SpotifyArtist) {
    const id = String(artist.id ?? '').trim()
    if (!id) {
      request++
      followers.value = null
      state.value = 'manual'
      return
    }
    const total = artist.followers?.total
    if (typeof total === 'number' && total > 0) {
      request++
      followers.value = total
      state.value = 'ready'
      return
    }
    void load(id)
  }

  function refresh(id: string) {
    if (!id.trim()) return
    void load(id.trim())
  }

  function reset() {
    request++
    followers.value = null
    state.value = 'idle'
  }

  return { followers, state, select, refresh, reset }
}
