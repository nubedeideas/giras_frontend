import { describe, expect, it } from 'vitest'
import { isAfterTourEnd, isTourEndDay, showFarewell } from './tourEnd'

describe('tourEnd', () => {
  it('isAfterTourEnd: solo estrictamente después del último día', () => {
    expect(isAfterTourEnd('2026-12-08', '2026-12-07')).toBe(true)
    expect(isAfterTourEnd('2026-12-07', '2026-12-07')).toBe(false)
    expect(isAfterTourEnd('2026-12-06', '2026-12-07')).toBe(false)
    // Cambio de mes y de año: el orden de texto es el cronológico.
    expect(isAfterTourEnd('2027-01-01', '2026-12-31')).toBe(true)
    expect(isAfterTourEnd('2026-12-08', undefined)).toBe(false)
  })

  it('isTourEndDay: el día exacto', () => {
    expect(isTourEndDay('2026-12-07', '2026-12-07')).toBe(true)
    expect(isTourEndDay('2026-12-06', '2026-12-07')).toBe(false)
    expect(isTourEndDay('2026-12-08', '2026-12-07')).toBe(false)
    expect(isTourEndDay('2026-12-07', null)).toBe(false)
  })

  it('showFarewell: desde el último día, nunca la víspera ni sin datos', () => {
    expect(showFarewell('2026-12-06', '2026-12-07')).toBe(false)
    expect(showFarewell('2026-12-07', '2026-12-07')).toBe(true)
    expect(showFarewell('2026-12-09', '2026-12-07')).toBe(true)
    expect(showFarewell(undefined, '2026-12-07')).toBe(false)
    expect(showFarewell('2026-12-09', '')).toBe(false)
  })
})
