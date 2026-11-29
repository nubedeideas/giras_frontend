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

/**
 * País candidato de una «Ciudad base» ambigua (`details.countries`, mismo 400). `label` es
 * «Ciudad, CC» y es lo que se guarda: la base cubre todos los aeropuertos de esa ciudad.
 */
export interface BaseCityCountry {
  country: string
  city: string
  label: string
  iatas: string[]
}

/** Botón a pintar: `value` rellena el campo; `iatas`, texto secundario. */
export interface BaseCityChoice {
  key: string
  value: string
  label: string
  iatas: string[]
}

export const BASE_CITY_AMBIGUOUS = 'base_city_ambiguous'

const str = (v: unknown): string => (typeof v === 'string' ? v : '')

function countryChoices(raw: unknown): BaseCityChoice[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const { country, label, iatas } = item as Record<string, unknown>
    const text = str(label).trim()
    if (!text) return []
    return [
      {
        key: str(country) || text,
        value: text,
        label: text,
        iatas: Array.isArray(iatas) ? iatas.filter((c): c is string => !!c && typeof c === 'string') : [],
      },
    ]
  })
}

/** Respaldo para un backend sin `countries`: un botón por aeropuerto que rellena el IATA. */
function airportChoices(raw: unknown): BaseCityChoice[] {
  if (!Array.isArray(raw)) return []
  return raw.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const { iata, city, country } = item as Record<string, unknown>
    const code = str(iata)
    if (!code) return []
    const place = [str(city), str(country)].filter(Boolean).join(', ')
    return [{ key: code, value: code, label: place || code, iatas: [code] }]
  })
}

/**
 * Botones de un 400 `base_city_ambiguous` (uno por país de `details.countries`; si no viene,
 * uno por aeropuerto de `details.options`), o `null` si el error es otro.
 */
export function baseCityAmbiguousChoices(e: unknown): BaseCityChoice[] | null {
  if (!(e instanceof ApiError) || e.status !== 400) return null
  if (!hasApiErrorCode(e, BASE_CITY_AMBIGUOUS)) return null
  const details = e.fieldErrors as Record<string, unknown> | null
  const byCountry = countryChoices(details?.countries)
  return byCountry.length ? byCountry : airportChoices(details?.options)
}

/** Máximo de IATA visibles en un botón; el resto se resume en «+N». */
export const BASE_CITY_MAX_IATAS = 3
