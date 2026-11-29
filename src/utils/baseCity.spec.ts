import { describe, expect, it } from 'vitest'
import { ApiError } from '@/utils/apiClient'
import { baseCityAmbiguousOptions } from './baseCity'

function wrapped(details: Record<string, unknown>, status = 400) {
  return new ApiError(status, {
    success: false,
    error: { message: 'Error en la solicitud', status_code: status, details },
  })
}

describe('baseCityAmbiguousOptions', () => {
  it('lee `details.options` de un 400 base_city_ambiguous', () => {
    const e = wrapped({
      base_city: ['...'],
      code: ['base_city_ambiguous'],
      options: [
        { iata: 'BCN', city: 'Barcelona', country: 'ES' },
        { iata: '', city: 'Sin código', country: 'XX' },
        { city: 'Tampoco', country: 'YY' },
      ],
    })
    expect(baseCityAmbiguousOptions(e)).toEqual([{ iata: 'BCN', city: 'Barcelona', country: 'ES' }])
  })

  it('sin opciones: lista vacía (el texto se pinta igual)', () => {
    expect(baseCityAmbiguousOptions(wrapped({ code: ['base_city_ambiguous'] }))).toEqual([])
  })

  it('otros errores: null', () => {
    expect(baseCityAmbiguousOptions(wrapped({ code: ['base_city_unknown'] }))).toBeNull()
    expect(baseCityAmbiguousOptions(wrapped({ code: ['base_city_ambiguous'] }, 403))).toBeNull()
    expect(baseCityAmbiguousOptions(new Error('x'))).toBeNull()
  })
})
