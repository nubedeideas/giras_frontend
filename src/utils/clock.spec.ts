import { afterEach, describe, expect, it } from 'vitest'
import { Settings } from 'luxon'
import { clockLabel } from './clock'

const originalZone = Settings.defaultZone

afterEach(() => {
  Settings.defaultZone = originalZone
})

describe('clockLabel', () => {
  it('formatea «HH:mmH» en el offset del propio ISO', () => {
    expect(clockLabel('2026-12-04T09:30:00+01:00')).toBe('09:30H')
    expect(clockLabel('2026-12-04T23:05:00-05:00')).toBe('23:05H')
    expect(clockLabel('2026-12-04T07:00:00Z')).toBe('07:00H')
  })

  it('no usa la zona del navegador', () => {
    Settings.defaultZone = 'Asia/Tokyo'
    expect(clockLabel('2026-12-04T09:30:00+01:00')).toBe('09:30H')
    Settings.defaultZone = 'America/Los_Angeles'
    expect(clockLabel('2026-12-04T09:30:00+01:00')).toBe('09:30H')
  })

  it("'' con vacío o inválido", () => {
    expect(clockLabel(null)).toBe('')
    expect(clockLabel(undefined)).toBe('')
    expect(clockLabel('')).toBe('')
    expect(clockLabel('no es una fecha')).toBe('')
  })
})
