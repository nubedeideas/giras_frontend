import { ref } from 'vue'
import { apiClient } from '@/utils/apiClient'

// ─── Types ────────────────────────────────────────────────────────────────────
// Shape de GET /api/tours/crew-access/ (TourViewSet.crew_access, spec
// specs/2026-12-06-acceso-solo-tm.md §3.5). Sin paginar, tope 50, orden `start_date` desc.
// No trae el uuid de la gira ni el estado concreto del enlace.

export type CrewAccessState = 'active' | 'no_link'

export interface CrewAccessItem {
  tour_name: string
  artist_name: string
  /** YYYY-MM-DD */
  start_date: string
  /** YYYY-MM-DD */
  end_date: string
  /** URL absoluta del portal (`https://giras.pro/crew/<token>`); solo con `state === 'active'` */
  crew_url: string | null
  state: CrewAccessState
}

export interface CrewAccessResponse {
  results: CrewAccessItem[]
}

// ─── API ──────────────────────────────────────────────────────────────────────

/** GET /api/tours/crew-access/: enlaces del crew de la cuenta. Nunca crea ni rota enlaces. */
export function getCrewAccess(): Promise<CrewAccessResponse> {
  return apiClient.get<CrewAccessResponse>('/tours/crew-access/', {
    fallback: 'Error al cargar tus giras',
  })
}

export function useCrewAccess() {
  const items = ref<CrewAccessItem[]>([])
  const loading = ref(false)
  /** `true` si la última carga falló (la vista pinta su texto i18n, nunca el del backend). */
  const error = ref(false)
  const loaded = ref(false)

  async function load(): Promise<void> {
    loading.value = true
    error.value = false
    try {
      const data = await getCrewAccess()
      items.value = Array.isArray(data?.results) ? data.results : []
      loaded.value = true
    } catch {
      error.value = true
    } finally {
      loading.value = false
    }
  }

  return { items, loading, error, loaded, load }
}
