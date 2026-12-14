import { afterEach, describe, expect, it, vi } from 'vitest'
import { blogDateTime, formatBlogDate, madridOffset, truncateText } from './format'

describe('formatBlogDate', () => {
  it('es y en, independiente de la zona del runner', () => {
    expect(formatBlogDate('2026-12-07', 'es')).toBe('7 de diciembre de 2026')
    expect(formatBlogDate('2026-12-07', 'en')).toBe('7 December 2026')
    expect(formatBlogDate('2026-01-01', 'es')).toBe('1 de enero de 2026')
  })
})

describe('blogDateTime (Europe/Madrid)', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  it('invierno: +01:00', () => {
    expect(blogDateTime('2026-12-14')).toBe('2026-12-14T00:00:00+01:00')
    expect(madridOffset('2027-01-15')).toBe('+01:00')
  })

  it('verano: +02:00', () => {
    expect(blogDateTime('2026-07-01')).toBe('2026-07-01T00:00:00+02:00')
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
    expect(blogDateTime('2026-12-14')).toBe('2026-12-14T00:00:00+01:00')
    expect(blogDateTime('2026-07-01')).toBe('2026-07-01T00:00:00+02:00')
  })
})

describe('truncateText', () => {
  it('sin recorte si cabe', () => {
    expect(truncateText('Texto corto.', 155)).toBe('Texto corto.')
  })

  it('recorta en el último espacio, sin puntuación final, con … y ≤ max', () => {
    const text = 'Eddy es el avatar editorial de Giras. Firma los artículos del blog, y más cosas'
    const out = truncateText(text, 45)
    expect(out).toBe('Eddy es el avatar editorial de Giras. Firma…')
    expect(out.length).toBeLessThanOrEqual(45)
  })
})
