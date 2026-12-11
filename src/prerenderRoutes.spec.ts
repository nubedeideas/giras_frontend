import { afterEach, describe, expect, it, vi } from 'vitest'
import html from '../index.html?raw'
import viteConfig from '../vite.config.ts?raw'
import { PRERENDERED_ROUTES } from './prerenderRoutes'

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

function inlineList(): string[] {
  const match = bootScript().match(/var pre=(\[[^\]]*\])/)
  if (!match) throw new Error('script de arranque sin lista de rutas')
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

  it('vite.config.ts importa PRERENDERED_ROUTES y la usa en includedRoutes', () => {
    expect(viteConfig).toMatch(
      /import \{ PRERENDERED_ROUTES \} from '\.\/src\/prerenderRoutes'/
    )
    expect(viteConfig).toMatch(/includedRoutes\(\) \{[\s\S]*?PRERENDERED_ROUTES/)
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
