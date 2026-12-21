import { describe, expect, it } from 'vitest'
import { SW_NAV_ALLOW, SW_NAV_DENY, swHandlesNavigation } from './spaRoutes'

describe('regla de navegación del service worker', () => {
  it.each(['/home', '/tours/x/day-sheet/2026-12-21', '/auth/magic-link', '/crew-access'])(
    'atiende %s',
    (path) => {
      expect(SW_NAV_ALLOW.test(path)).toBe(true)
      expect(swHandlesNavigation(path)).toBe(true)
    }
  )

  it.each(['/', '/tour-managers', '/blog/x', '/privacy', '/crew/abc', '/w/abc'])(
    'no atiende %s',
    (path) => {
      expect(SW_NAV_ALLOW.test(path)).toBe(false)
      expect(swHandlesNavigation(path)).toBe(false)
    }
  )

  it('/tours/acciones/* casa con la allowlist pero la denylist lo saca', () => {
    expect(SW_NAV_ALLOW.test('/tours/acciones/abc')).toBe(true)
    expect(SW_NAV_DENY.some((re) => re.test('/tours/acciones/abc'))).toBe(true)
    expect(swHandlesNavigation('/tours/acciones/abc')).toBe(false)
  })
})
