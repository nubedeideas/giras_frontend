import { describe, expect, it } from 'vitest'
import { generateURLVariations } from 'workbox-precaching/utils/generateURLVariations.js'
import {
  APP_LAYOUT_SEGMENTS,
  PRECACHE_ROUTE_OPTIONS,
  SW_SPA_SEGMENTS,
  appListensForNavigate,
  SW_NAV_ALLOW,
  SW_NAV_DENY,
  swHandlesNavigation,
} from './spaRoutes'
import swSource from '../sw.ts?raw'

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

describe('ruta del precache (I-1: la landing nunca sale del precache)', () => {
  const ORIGIN = 'https://giras.pro'
  // Lo que precachea vite.config.ts (injectManifest.globPatterns): index.html y bundles con hash.
  const PRECACHED = new Set([`${ORIGIN}/index.html`, `${ORIGIN}/assets/app-abc123.js`])

  /** ¿Respondería la PrecacheRoute de workbox a esta URL? Misma lógica que PrecacheRoute.js. */
  function servedFromPrecache(path: string, options: Parameters<typeof generateURLVariations>[1]) {
    for (const variant of generateURLVariations(`${ORIGIN}${path}`, options))
      if (PRECACHED.has(variant)) return true
    return false
  }

  it('con las opciones por defecto de workbox, `/` sí salía del precache (el bug)', () => {
    expect(servedFromPrecache('/', {})).toBe(true)
    expect(servedFromPrecache('/?utm_source=x', {})).toBe(true)
  })

  it.each([
    '/',
    '/?utm_source=newsletter&utm_medium=email',
    '/?fbclid=abc',
    '/tour-managers',
    '/tour-managers/',
    '/blog/',
    '/blog/mi-articulo',
    '/privacy',
    '/terms',
    '/crew/abc',
    '/home',
    '/home/',
  ])('%s no sale del precache', (path) => {
    expect(servedFromPrecache(path, PRECACHE_ROUTE_OPTIONS)).toBe(false)
  })

  it('los bundles con hash siguen saliendo del precache', () => {
    expect(servedFromPrecache('/assets/app-abc123.js', PRECACHE_ROUTE_OPTIONS)).toBe(true)
  })

  it('sw.ts registra el precache con estas opciones', () => {
    expect(swSource).toContain('precacheAndRoute(self.__WB_MANIFEST, PRECACHE_ROUTE_OPTIONS)')
    expect(swSource).not.toMatch(/precacheAndRoute\(self\.__WB_MANIFEST\)/)
  })
})

describe('rutas que escuchan NAVIGATE (AppLayout)', () => {
  it('son un subconjunto de las rutas de la SPA del SW', () => {
    for (const seg of APP_LAYOUT_SEGMENTS) expect(SW_SPA_SEGMENTS).toContain(seg)
  })

  it.each(['/home', '/home/', '/tour/import/x', '/settings', '/billing/return/cobry/success'])(
    '%s escucha',
    (path) => expect(appListensForNavigate(path)).toBe(true)
  )

  it.each(['/', '/login', '/auth/magic-link', '/admin', '/crew-access', '/crew/x', '/homes'])(
    '%s no escucha',
    (path) => expect(appListensForNavigate(path)).toBe(false)
  )
})
