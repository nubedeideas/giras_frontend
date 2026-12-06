import { describe, expect, it } from 'vitest'
import {
  bucketDaily,
  detectPreset,
  parsePeriodQuery,
  periodKey,
  periodQuery,
  presetRange,
  rangeError,
  responsePeriod,
} from './adminPeriod'
import { usageRangeError } from './adminUsage'

// Día del servidor fijo: nada depende del reloj del runner.
const TODAY = '2026-12-15'

describe('adminPeriod', () => {
  it('presetRange: cada atajo acaba hoy (incluido)', () => {
    expect(presetRange('last30', TODAY)).toEqual({ from: '2026-11-16', to: TODAY })
    expect(presetRange('last90', TODAY)).toEqual({ from: '2026-09-17', to: TODAY })
    expect(presetRange('ytd', TODAY)).toEqual({ from: '2026-01-01', to: TODAY })
    expect(presetRange('ytd', '2026-01-01')).toEqual({ from: '2026-01-01', to: '2026-01-01' })
  })

  it('detectPreset: reconoce los atajos y el resto es personalizado', () => {
    expect(detectPreset('2026-11-16', TODAY, TODAY)).toBe('last30')
    expect(detectPreset('2026-09-17', TODAY, TODAY)).toBe('last90')
    expect(detectPreset('2026-01-01', TODAY, TODAY)).toBe('ytd')
    expect(detectPreset('2026-11-17', TODAY, TODAY)).toBe('custom')
    // Sin día del servidor no se puede saber: personalizado.
    expect(detectPreset('2026-11-16', TODAY, null)).toBe('custom')
  })

  it('periodQuery y periodKey', () => {
    expect(periodQuery({ kind: 'month', month: '2026-12' })).toEqual({ month: '2026-12' })
    expect(periodQuery({ kind: 'range', from: '2026-12-01', to: '2026-12-15' })).toEqual({
      from: '2026-12-01',
      to: '2026-12-15',
    })
    expect(periodKey(null)).toBe('')
    expect(periodKey({ kind: 'month', month: '2026-12' })).toBe('m:2026-12')
    expect(periodKey({ kind: 'range', from: '2026-12-01', to: '2026-12-15' })).toBe(
      'r:2026-12-01:2026-12-15'
    )
  })

  it('parsePeriodQuery: valores válidos tal cual, los no válidos se ignoran', () => {
    expect(parsePeriodQuery({ month: '2026-10' })).toEqual({ kind: 'month', month: '2026-10' })
    expect(parsePeriodQuery({ from: '2026-11-16', to: '2026-12-15', tour: 'T' })).toEqual({
      kind: 'range',
      from: '2026-11-16',
      to: '2026-12-15',
    })
    expect(parsePeriodQuery({ month: ['2026-09', '2026-10'] })).toEqual({
      kind: 'month',
      month: '2026-09',
    })
    expect(parsePeriodQuery({})).toBeNull()
    expect(parsePeriodQuery({ month: '2026-13' })).toBeNull()
    expect(parsePeriodQuery({ month: '1999-12' })).toBeNull()
    expect(parsePeriodQuery({ month: '202612' })).toBeNull()
    expect(parsePeriodQuery({ month: '2026-12', from: '2026-12-01' })).toBeNull()
    expect(parsePeriodQuery({ from: '2026-12-01' })).toBeNull()
    expect(parsePeriodQuery({ from: '20261201', to: '2026-12-15' })).toBeNull()
    expect(parsePeriodQuery({ from: '2026-02-30', to: '2026-03-15' })).toBeNull()
    expect(parsePeriodQuery({ from: '2026-12-10', to: '2026-12-01' })).toBeNull()
    expect(parsePeriodQuery({ from: '2025-01-01', to: '2026-01-02' })).toBeNull()
  })

  it('rangeError: invertido, más de 366 días, futuro con today y válido', () => {
    expect(rangeError('2026-12-02', '2026-12-01')).toBe('inverted')
    expect(rangeError('2024-01-01', '2024-12-31')).toBeNull() // 366 días (bisiesto)
    expect(rangeError('2025-01-01', '2026-01-02')).toBe('tooLong') // 367 días
    expect(rangeError('2026-12-01', '2026-12-16', TODAY)).toBe('future')
    expect(rangeError('2026-12-01', TODAY, TODAY)).toBeNull()
    expect(rangeError('2026-12-01', '2026-12-16')).toBeNull()
    // Logs de uso reexporta la lógica sin el chequeo de futuro.
    expect(usageRangeError('2026-12-02', '2026-12-01')).toBe('inverted')
  })

  it('responsePeriod: bloque period, o el month de un backend anterior', () => {
    expect(
      responsePeriod({
        month: null,
        period: {
          kind: 'range',
          month: null,
          from: '2026-12-01',
          to: '2026-12-15',
          days: 15,
          today: TODAY,
          previous: { from: '2026-11-16', to: '2026-11-30' },
        },
      })
    ).toEqual({ kind: 'range', from: '2026-12-01', to: '2026-12-15' })
    expect(responsePeriod({ month: '2026-12' })).toEqual({ kind: 'month', month: '2026-12' })
    expect(responsePeriod({ month: null })).toBeNull()
  })

  it('bucketDaily: 30 días → por día, con 0 en los huecos', () => {
    const { unit, bars } = bucketDaily(
      [
        { date: '2026-11-16', calls: 4 },
        { date: '2026-12-01', calls: 8 },
      ],
      '2026-11-16',
      TODAY
    )
    expect(unit).toBe('day')
    expect(bars).toHaveLength(30)
    expect(bars[0]).toEqual({ from: '2026-11-16', to: '2026-11-16', calls: 4, pct: 50 })
    expect(bars[1].calls).toBe(0)
    expect(bars[15]).toEqual({ from: '2026-12-01', to: '2026-12-01', calls: 8, pct: 100 })
    expect(bars[29].from).toBe(TODAY)
  })

  it('bucketDaily: 90 días → semanas ISO recortadas al periodo', () => {
    const { unit, bars } = bucketDaily(
      [
        { date: '2026-09-17', calls: 1 },
        { date: '2026-09-20', calls: 2 },
        { date: '2026-09-21', calls: 5 },
        { date: '2026-12-15', calls: 10 },
      ],
      '2026-09-17',
      TODAY
    )
    expect(unit).toBe('week')
    expect(bars).toHaveLength(14)
    // Jueves 17 a domingo 20 de septiembre; luego lunes a domingo.
    expect(bars[0]).toMatchObject({ from: '2026-09-17', to: '2026-09-20', calls: 3 })
    expect(bars[1]).toMatchObject({ from: '2026-09-21', to: '2026-09-27', calls: 5 })
    expect(bars[2].calls).toBe(0)
    expect(bars[13]).toMatchObject({ from: '2026-12-14', to: TODAY, calls: 10, pct: 100 })
    expect(bars.reduce((sum, b) => sum + b.calls, 0)).toBe(18)
  })

  it('bucketDaily: 366 días → por mes, con meses sin llamadas a 0', () => {
    const { unit, bars } = bucketDaily(
      [
        { date: '2025-12-15', calls: 3 },
        { date: '2026-03-10', calls: 6 },
        { date: '2026-03-31', calls: 6 },
      ],
      '2025-12-15',
      TODAY
    )
    expect(unit).toBe('month')
    expect(bars).toHaveLength(13)
    expect(bars[0]).toMatchObject({ from: '2025-12-15', to: '2025-12-31', calls: 3 })
    expect(bars[1]).toMatchObject({ from: '2026-01-01', to: '2026-01-31', calls: 0, pct: 0 })
    expect(bars[3]).toMatchObject({ from: '2026-03-01', to: '2026-03-31', calls: 12, pct: 100 })
    expect(bars[12]).toMatchObject({ from: '2026-12-01', to: TODAY })
  })

  it('bucketDaily: periodo no válido → sin barras', () => {
    expect(bucketDaily([], 'x', TODAY).bars).toEqual([])
    expect(bucketDaily([], TODAY, '2026-12-01').bars).toEqual([])
  })
})
