import { afterEach, describe, expect, it, vi } from 'vitest'
import html from '../index.html?raw'
import viteConfig from '../vite.config.ts?raw'
import {
  PRERENDERED_PREFIXES,
  PRERENDERED_ROUTES,
  includedRoutesFor,
  isPrerendered,
} from './prerenderRoutes'

// index.html repite a mano la lista de rutas prerenderizadas en el script de arranque
// (spa-boot). Si alguien añade una ruta a vite-ssg y no la copia aquí, esa página pública
// arrancaría oculta; si la copia sin prerenderizarla, el fallback SPA volvería a parpadear.
// (Se lee con ?raw, como test/indexHtml.spec.ts: el proyecto no tiene @types/node.)

function bootScript(): string {
  const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map((m) => m[1])
  const boot = scripts.find((s) => s.includes('spa-boot'))
  if (!boot) throw new Error('index.html sin script de arranque spa-boot')
  return boot
}

function inlineList(name = 'pre'): string[] {
  const match = bootScript().match(new RegExp(`var ${name}=(\\[[^\\]]*\\])`))
  if (!match) throw new Error(`script de arranque sin la lista ${name}`)
  return JSON.parse(match[1])
}

function runBootAt(path: string) {
  window.history.replaceState(null, '', path)
  new Function(bootScript())()
  return document.documentElement.classList
}

afterEach(() => {
  document.documentElement.classList.remove('spa-boot', 'spa-boot-dark')
  window.history.replaceState(null, '', '/')
  vi.useRealTimers()
})

describe('rutas prerenderizadas', () => {
  it('la lista inline de index.html es igual a PRERENDERED_ROUTES', () => {
    expect(inlineList()).toEqual([...PRERENDERED_ROUTES])
  })

  it('la lista inline de prefijos de index.html es igual a PRERENDERED_PREFIXES', () => {
    expect(inlineList('pfx')).toEqual([...PRERENDERED_PREFIXES])
  })

  it('vite.config.ts importa includedRoutesFor y la usa en includedRoutes', () => {
    expect(viteConfig).toMatch(
      /import \{[^}]*includedRoutesFor[^}]*\} from '\.\/src\/prerenderRoutes'/
    )
    expect(viteConfig).toMatch(/includedRoutes\(paths\) \{[\s\S]*?includedRoutesFor\(paths\)/)
  })

  it('en el index.html fuente, el <style> y el script van antes de GTM y ocultan con visibility', () => {
    const style = html.indexOf('html.spa-boot #app{visibility:hidden}')
    expect(style).toBeGreaterThan(-1)
    // main.css pinta body con var(--bg): sin esta regla el body tapa el fondo del html.
    expect(html).toContain('html.spa-boot.spa-boot-dark body{background:#0c0c0f}')
    expect(html).toContain('html.spa-boot body{background:#f5f5f0}')
    expect(html.indexOf(bootScript())).toBeGreaterThan(style)
    expect(html.indexOf(bootScript())).toBeLessThan(html.indexOf('googletagmanager'))
    expect(html).not.toMatch(/spa-boot[^{]*\{[^}]*display:\s*none/)
  })
})

describe('script de arranque', () => {
  it('no marca las rutas prerenderizadas (con o sin barra final)', () => {
    expect(runBootAt('/').contains('spa-boot')).toBe(false)
    expect(runBootAt('/soporte/').contains('spa-boot')).toBe(false)
    expect(runBootAt('/privacy').contains('spa-boot')).toBe(false)
  })

  it('no marca /blog ni lo que cuelga de /blog/ (artículos o 404 prerenderizada)', () => {
    for (const path of ['/blog', '/blog/', '/blog/que-es-un-day-sheet', '/blog/no-existe']) {
      expect(runBootAt(path).contains('spa-boot')).toBe(false)
    }
  })

  it('no marca el hub ni las páginas de funcionalidad', () => {
    for (const path of [
      '/funcionalidades',
      '/funcionalidades/',
      '/funcionalidades/importar-itinerario-con-ia',
      '/funcionalidades/avisos-whatsapp-equipo',
    ]) {
      expect(runBootAt(path).contains('spa-boot')).toBe(false)
    }
  })

  it('/blogger no es del blog: se marca como cualquier URL desconocida', () => {
    expect(runBootAt('/blogger').contains('spa-boot')).toBe(true)
  })

  it('marca las rutas de la app y del crew con fondo papel', () => {
    const c = runBootAt('/crew/abc/dia/2026-12-04')
    expect(c.contains('spa-boot')).toBe(true)
    expect(c.contains('spa-boot-dark')).toBe(false)
  })

  it('/w/ (enlace de Wallet) no se prerenderiza: arranca oculto con fondo papel', () => {
    expect(PRERENDERED_ROUTES.some((r) => r.startsWith('/w'))).toBe(false)
    const c = runBootAt('/w/abc')
    expect(c.contains('spa-boot')).toBe(true)
    expect(c.contains('spa-boot-dark')).toBe(false)
  })

  it('login y /auth/* llevan además el fondo oscuro', () => {
    expect(runBootAt('/login').contains('spa-boot-dark')).toBe(true)
    document.documentElement.classList.remove('spa-boot', 'spa-boot-dark')
    expect(runBootAt('/auth/callback').contains('spa-boot-dark')).toBe(true)
  })

  it('red de seguridad: a los 8 s quita la clase aunque Vue no monte', () => {
    vi.useFakeTimers()
    const c = runBootAt('/home')
    vi.advanceTimersByTime(7999)
    expect(c.contains('spa-boot')).toBe(true)
    vi.advanceTimersByTime(1)
    expect(c.contains('spa-boot')).toBe(false)
  })
})

describe('includedRoutesFor e isPrerendered', () => {
  const paths = [
    '/',
    '/blog',
    '/blog/b',
    '/blog/:slug',
    '/home',
    '/crew/:token',
    '/blog/a',
    '/blog/a',
    '/:pathMatch(.*)*',
    '/blog/x*',
  ]

  it('las fijas y después las concretas bajo /blog/, ordenadas y sin duplicados', () => {
    expect(PRERENDERED_ROUTES).toHaveLength(13)
    expect(includedRoutesFor(paths)).toEqual([...PRERENDERED_ROUTES, '/blog/a', '/blog/b'])
  })

  it('sin artículos, solo las fijas', () => {
    expect(includedRoutesFor(['/', '/home'])).toEqual([...PRERENDERED_ROUTES])
  })

  it('isPrerendered: exactas o concretas bajo un prefijo', () => {
    expect(isPrerendered('/')).toBe(true)
    expect(isPrerendered('/blog')).toBe(true)
    expect(isPrerendered('/blog/a')).toBe(true)
    expect(isPrerendered('/blog/:slug')).toBe(false)
    expect(isPrerendered('/blogger')).toBe(false)
    expect(isPrerendered('/home')).toBe(false)
    expect(isPrerendered('/crew/:token')).toBe(false)
  })
})
