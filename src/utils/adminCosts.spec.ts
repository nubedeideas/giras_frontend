import { describe, expect, it } from 'vitest'
import { DateTime } from 'luxon'
import {
  aiFeatureKey,
  dailySeries,
  formatCount,
  formatCountDelta,
  formatPricePerM,
  formatShare,
} from './adminCosts'

describe('adminCosts', () => {
  it('aiFeatureKey: claves conocidas tal cual y el resto como other', () => {
    expect(aiFeatureKey('import_reextract')).toBe('import_reextract')
    expect(aiFeatureKey('role_groups')).toBe('role_groups')
    expect(aiFeatureKey('nueva_funcion')).toBe('other')
  })

  it('formatos de cifras', () => {
    expect(formatCount(12345, 'es')).toBe('12.345')
    expect(formatCount(null, 'es')).toBe('—')
    expect(formatCountDelta(40, 25, 'es')).toBe('+15')
    expect(formatCountDelta(5, 25, 'es')).toBe('−20')
    expect(formatCountDelta(5, 5, 'es')).toBe('0')
    expect(formatShare(30, 40, 'es').replace(/\s/g, ' ')).toBe('75,0 %')
    expect(formatShare(1, 0, 'es')).toBe('—')
    expect(formatPricePerM(0.075, 'es')).toBe('0,075')
    expect(formatPricePerM(2.5, 'en')).toBe('2.5')
  })

  it('dailySeries: rellena los días sin llamadas y escala al máximo', () => {
    const now = DateTime.fromISO('2027-01-10T00:00:00Z')
    const bars = dailySeries('2026-12', [
      { date: '2026-12-02', calls: 4 },
      { date: '2026-12-03', calls: 8 },
    ], now)
    expect(bars).toHaveLength(31)
    expect(bars[0]).toEqual({ date: '2026-12-01', calls: 0, pct: 0 })
    expect(bars[1]).toEqual({ date: '2026-12-02', calls: 4, pct: 50 })
    expect(bars[2]).toEqual({ date: '2026-12-03', calls: 8, pct: 100 })
    expect(bars[30].date).toBe('2026-12-31')
  })

  it('dailySeries: en el mes en curso se corta en hoy (UTC)', () => {
    const now = DateTime.fromISO('2026-12-15T23:30:00Z')
    const bars = dailySeries('2026-12', [], now)
    expect(bars).toHaveLength(15)
    expect(bars.every((b) => b.pct === 0)).toBe(true)
    expect(dailySeries('nope', [], now)).toEqual([])
  })
})
