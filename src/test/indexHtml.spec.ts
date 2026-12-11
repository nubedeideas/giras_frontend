import { describe, expect, it } from 'vitest'
import html from '../../index.html?raw'

// vite-ssg usa index.html como plantilla de las páginas prerenderizadas y ninguna vista añade
// otro meta viewport: este es el único. Sin viewport-fit=cover, env(safe-area-inset-*) vale 0
// en iOS y ninguna barra fija respeta la muesca ni la barra de inicio.
describe('index.html', () => {
  it('un único meta viewport, con viewport-fit=cover', () => {
    const metas = html.match(/<meta\s+name="viewport"[^>]*>/g) ?? []
    expect(metas).toHaveLength(1)
    expect(metas[0]).toContain('width=device-width')
    expect(metas[0]).toContain('viewport-fit=cover')
  })

  it('GTM no se carga en /crew/, /w/ (enlace de Wallet) ni /auth/callback', () => {
    const gtm = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
      .map((m) => m[1])
      .find((s) => s.includes('googletagmanager'))
    expect(gtm).toBeDefined()
    expect(gtm).toContain("location.pathname.indexOf('/crew/') !== 0")
    expect(gtm).toContain("location.pathname.indexOf('/w/') !== 0")
    expect(gtm).toContain("location.pathname.indexOf('/auth/callback') !== 0")
  })
})
