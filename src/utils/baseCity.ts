import { ApiError } from '@/utils/apiClient'
import { hasApiErrorCode } from '@/utils/notificationErrors'

/**
 * Aeropuerto candidato de una «Ciudad base» ambigua: 400 `base_city_ambiguous` de
 * `POST /api/tours/` y `PATCH /api/tours/{uuid}/` (`details.options`, `normalize_base_city`).
 */
export interface BaseCityOption {
  iata: string
  city: string
  country: string
}

export const BASE_CITY_AMBIGUOUS = 'base_city_ambiguous'

/**
 * Opciones de un 400 `base_city_ambiguous`, o `null` si el error es otro. Descarta las entradas
 * sin IATA (el botón rellena el campo con él).
 */
export function baseCityAmbiguousOptions(e: unknown): BaseCityOption[] | null {
  if (!(e instanceof ApiError) || e.status !== 400) return null
  if (!hasApiErrorCode(e, BASE_CITY_AMBIGUOUS)) return null
  const raw = (e.fieldErrors as Record<string, unknown> | null)?.options
  if (!Array.isArray(raw)) return []
  return raw.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const { iata, city, country } = item as Record<string, unknown>
    if (typeof iata !== 'string' || !iata) return []
    return [
      {
        iata,
        city: typeof city === 'string' ? city : '',
        country: typeof country === 'string' ? country : '',
      },
    ]
  })
}
