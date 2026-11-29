import { describe, expect, it } from 'vitest'
import i18n from '@/i18n'
import { proposalReasonKey } from './proposalReason'

describe('proposalReasonKey', () => {
  it.each([
    ['flight_arrival', 'BCN', 'importer.proposals.reason.flight_arrival'],
    ['flight_arrival', '', 'importer.proposals.reason.flight_arrivalNoAirport'],
    ['no_hotel_after_arrival', 'BCN', 'importer.proposals.reason.no_hotel_after_arrival'],
    [
      'no_hotel_after_arrival',
      undefined,
      'importer.proposals.reason.no_hotel_after_arrivalNoAirport',
    ],
    ['flight_departure', 'MAD', 'importer.proposals.reason.flight_departure'],
    ['flight_departure', '', 'importer.proposals.reason.flight_departureNoAirport'],
    ['before_event', undefined, 'importer.proposals.reason.before_event'],
    ['before_event', 'BCN', 'importer.proposals.reason.before_event'],
    ['after_event', '', 'importer.proposals.reason.after_event'],
  ] as const)('%s (aeropuerto %s) → %s', (code, airport, key) => {
    const r = proposalReasonKey(code, { time: '14:10', airport, title: 'Show' })
    expect(r).toEqual({ key, params: { time: '14:10', airport: airport ?? '', title: 'Show' } })
    // La clave existe en los dos idiomas.
    expect(i18n.global.te(key, 'es')).toBe(true)
    expect(i18n.global.te(key, 'en')).toBe(true)
  })

  it('sin código da null; sin parámetros, cadenas vacías', () => {
    expect(proposalReasonKey(null)).toBeNull()
    expect(proposalReasonKey(undefined)).toBeNull()
    expect(proposalReasonKey('')).toBeNull()
    expect(proposalReasonKey('after_event', null)).toEqual({
      key: 'importer.proposals.reason.after_event',
      params: { time: '', airport: '', title: '' },
    })
  })
})
