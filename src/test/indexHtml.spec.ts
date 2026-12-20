import { afterEach, describe, expect, it } from 'vitest'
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

  it('og:site_name y og:locale, una vez cada una (todas las páginas las heredan)', () => {
    expect(html.match(/<meta property="og:site_name"[^>]*>/g)).toEqual([
      '<meta property="og:site_name" content="Giras" />',
    ])
    expect(html.match(/<meta property="og:locale"[^>]*>/g)).toEqual([
      '<meta property="og:locale" content="es_ES" />',
    ])
  })

  it('GTM no se carga en /crew/, /w/, /tours/acciones/ ni /auth/callback', () => {
    const gtm = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
      .map((m) => m[1])
      .find((s) => s.includes('googletagmanager'))
    expect(gtm).toBeDefined()
    expect(gtm).toContain("location.pathname.indexOf('/crew/') !== 0")
    expect(gtm).toContain("location.pathname.indexOf('/w/') !== 0")
    expect(gtm).toContain("location.pathname.indexOf('/tours/acciones/') !== 0")
    expect(gtm).toContain("location.pathname.indexOf('/auth/callback') !== 0")
  })

  describe('Consent Mode por defecto', () => {
    const consentScript = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)]
      .map((m) => m[1])
      .find((s) => s.includes("'consent', 'default'"))

    // Estado efectivo tras el script: el default y, si lo hay, el update guardado.
    const runDefault = () => {
      window.dataLayer = []
      new Function(consentScript as string)()
      const calls = (window.dataLayer as IArguments[]).filter((e) => e[0] === 'consent')
      expect(calls[0][1]).toBe('default')
      expect(calls[0][2]).toMatchObject({
        analytics_storage: 'denied',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
        wait_for_update: 500,
      })
      return Object.assign({}, ...calls.map((c) => c[2])) as Record<string, string>
    }

    afterEach(() => localStorage.clear())

    it('el default de consentimiento va antes del snippet de GTM', () => {
      expect(html.indexOf("'consent', 'default'")).toBeGreaterThan(-1)
      expect(html.indexOf("'consent', 'default'")).toBeLessThan(html.indexOf('googletagmanager'))
    })

    it('sin elección guardada todo arranca denegado', () => {
      expect(runDefault()).toMatchObject({
        analytics_storage: 'denied',
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
      })
    })

    it('quien ya aceptó: default denegado y update concedido antes de GTM', () => {
      localStorage.setItem('gs_cookie_consent', 'granted')
      expect(runDefault()).toMatchObject({
        analytics_storage: 'granted',
        ad_storage: 'granted',
        ad_user_data: 'granted',
        ad_personalization: 'granted',
      })
    })

    it('quien rechazó sigue denegado', () => {
      localStorage.setItem('gs_cookie_consent', 'denied')
      expect(runDefault().analytics_storage).toBe('denied')
    })
  })
})
