import { describe, expect, it } from 'vitest'
import {
  arrivesOtherDay,
  checkInLabel,
  enrichmentHasContent,
  safeHref,
  shortDayLabel,
  telHref,
  websiteLabel,
} from './enrichment'
import { flightEnrichment, transferEnrichment } from '@/test/enrichment'

describe('utils/enrichment', () => {
  it('safeHref solo deja pasar http(s)', () => {
    expect(safeHref('https://maps.google.com/?q=1,2')).toBe('https://maps.google.com/?q=1,2')
    expect(safeHref('http://x.es')).toBe('http://x.es')
    expect(safeHref('javascript:alert(1)')).toBeNull()
    expect(safeHref('www.x.es')).toBeNull()
    expect(safeHref(null)).toBeNull()
  })

  it('telHref limpia el número y descarta los vacíos', () => {
    expect(telHref('+34 600 00-00 00')).toBe('tel:+34600000000')
    expect(telHref('')).toBeNull()
    expect(telHref('sin número')).toBeNull()
  })

  it('websiteLabel quita protocolo y www', () => {
    expect(websiteLabel('https://www.ejemplo.es/ruta')).toBe('ejemplo.es')
    expect(websiteLabel('no es url')).toBe('no es url')
  })

  it('checkInLabel: «HH:MMH» o el texto tal cual', () => {
    expect(checkInLabel('15:00')).toBe('15:00H')
    expect(checkInLabel('9:30')).toBe('09:30H')
    expect(checkInLabel('después de las 15')).toBe('después de las 15')
    expect(checkInLabel('')).toBe('')
  })

  it('arrivesOtherDay compara la fecha local de cada extremo', () => {
    expect(arrivesOtherDay('2026-12-04T23:30:00+01:00', '2026-12-05T08:10:00-05:00')).toBe(true)
    expect(arrivesOtherDay('2026-12-04T09:30:00+01:00', '2026-12-04T10:45:00+00:00')).toBe(false)
    expect(arrivesOtherDay('2026-12-04T09:30:00+01:00', null)).toBe(false)
    expect(shortDayLabel('2026-12-05T08:10:00-05:00', 'es')).toBe('sáb 5 dic')
  })

  it('enrichmentHasContent: null, ausente o kind vacío → false', () => {
    expect(enrichmentHasContent(null)).toBe(false)
    expect(enrichmentHasContent(undefined)).toBe(false)
    expect(
      enrichmentHasContent({ kind: 'flight', flight: null, transfer: null, venue: null, hotel: null })
    ).toBe(false)
    expect(enrichmentHasContent(flightEnrichment())).toBe(true)
    expect(enrichmentHasContent(transferEnrichment())).toBe(true)
  })
})
