import { describe, expect, it } from 'vitest'
import { formatBlogDate, truncateText } from './format'

describe('formatBlogDate', () => {
  it('es y en, independiente de la zona del runner', () => {
    expect(formatBlogDate('2026-12-07', 'es')).toBe('7 de diciembre de 2026')
    expect(formatBlogDate('2026-12-07', 'en')).toBe('7 December 2026')
    expect(formatBlogDate('2026-01-01', 'es')).toBe('1 de enero de 2026')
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
