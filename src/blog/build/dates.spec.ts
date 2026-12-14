import { afterEach, describe, expect, it, vi } from 'vitest'
import { madridDateTime, madridOffset } from './dates'

describe('madridDateTime (Europe/Madrid, solo build)', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('invierno: +01:00', () => {
    expect(madridDateTime('2026-12-14')).toBe('2026-12-14T00:00:00+01:00')
    expect(madridOffset('2027-01-15')).toBe('+01:00')
  })

  it('verano: +02:00', () => {
    expect(madridDateTime('2026-07-01')).toBe('2026-07-01T00:00:00+02:00')
  })

  it('días de cambio de hora: el desfase de la medianoche, antes del cambio', () => {
    // 2026-03-29 y 2026-10-25: la hora cambia a la 01:00 UTC, después de la medianoche local.
    expect(madridOffset('2026-03-29')).toBe('+01:00')
    expect(madridOffset('2026-03-30')).toBe('+02:00')
    expect(madridOffset('2026-10-25')).toBe('+02:00')
    expect(madridOffset('2026-10-26')).toBe('+01:00')
  })

  it('no depende de la zona de la máquina (TZ=America/New_York)', () => {
    vi.stubEnv('TZ', 'America/New_York')
    // Control: la zona del proceso ha cambiado de verdad (EST, UTC-5 en enero).
    expect(new Date(2026, 0, 15).getTimezoneOffset()).toBe(300)
    expect(madridDateTime('2026-12-14')).toBe('2026-12-14T00:00:00+01:00')
    expect(madridDateTime('2026-07-01')).toBe('2026-07-01T00:00:00+02:00')
  })
})
