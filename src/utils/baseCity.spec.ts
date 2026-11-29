import { describe, expect, it } from 'vitest'
import { ApiError } from '@/utils/apiClient'
import { baseCityAmbiguousChoices } from './baseCity'

function wrapped(details: Record<string, unknown>, status = 400) {
  return new ApiError(status, {
    success: false,
    error: { message: 'Error en la solicitud', status_code: status, details },
  })
}

const options = [
  { iata: 'BCN', city: 'Barcelona', country: 'ES' },
  { iata: '', city: 'Sin código', country: 'XX' },
  { city: 'Tampoco', country: 'YY' },
  { iata: 'BLA', city: 'Barcelona', country: 'VE' },
]

describe('baseCityAmbiguousChoices', () => {
  it('un botón por país de `details.countries`, con `label` como valor', () => {
    const e = wrapped({
      base_city: ['...'],
      code: ['base_city_ambiguous'],
      options,
      countries: [
        { country: 'GB', city: 'London', label: 'London, GB', iatas: ['LHR', 'LGW', '', 7] },
        { country: 'CA', city: 'London', label: 'London, CA', iatas: ['YXU'] },
        { country: 'XX', city: 'Sin label', label: '', iatas: ['ZZZ'] },
      ],
    })
    expect(baseCityAmbiguousChoices(e)).toEqual([
      { key: 'GB', value: 'London, GB', label: 'London, GB', iatas: ['LHR', 'LGW'] },
      { key: 'CA', value: 'London, CA', label: 'London, CA', iatas: ['YXU'] },
    ])
  })

  it('sin `countries` (backend viejo): un botón por aeropuerto de `details.options`', () => {
    const e = wrapped({ code: ['base_city_ambiguous'], options })
    expect(baseCityAmbiguousChoices(e)).toEqual([
      { key: 'BCN', value: 'BCN', label: 'Barcelona, ES', iatas: ['BCN'] },
      { key: 'BLA', value: 'BLA', label: 'Barcelona, VE', iatas: ['BLA'] },
    ])
  })

  it('`countries` vacío o mal formado: también recurre a `options`', () => {
    const e = wrapped({ code: ['base_city_ambiguous'], options, countries: [null, 'x'] })
    expect(baseCityAmbiguousChoices(e)?.map((c) => c.value)).toEqual(['BCN', 'BLA'])
  })

  it('sin opciones: lista vacía (el texto se pinta igual)', () => {
    expect(baseCityAmbiguousChoices(wrapped({ code: ['base_city_ambiguous'] }))).toEqual([])
  })

  it('otros errores: null', () => {
    expect(baseCityAmbiguousChoices(wrapped({ code: ['base_city_unknown'] }))).toBeNull()
    expect(baseCityAmbiguousChoices(wrapped({ code: ['base_city_ambiguous'] }, 403))).toBeNull()
    expect(baseCityAmbiguousChoices(new Error('x'))).toBeNull()
  })
})
