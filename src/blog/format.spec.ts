import { describe, expect, it } from 'vitest'
import { formatBlogDate } from './format'

describe('formatBlogDate', () => {
  it('es y en, independiente de la zona del runner', () => {
    expect(formatBlogDate('2026-12-07', 'es')).toBe('7 de diciembre de 2026')
    expect(formatBlogDate('2026-12-07', 'en')).toBe('7 December 2026')
    expect(formatBlogDate('2026-01-01', 'es')).toBe('1 de enero de 2026')
  })
})
