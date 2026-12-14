import { beforeEach, describe, expect, it } from 'vitest'
import {
  clearAnalyticsUser,
  sanitizePagePath,
  trackDemoOpen,
  trackLead,
  trackLogin,
  trackPageView,
} from './analytics'

beforeEach(() => {
  window.dataLayer = []
  document.title = 'Giras'
})

describe('trackPageView', () => {
  it('empuja page_view con la ruta y el título actual del documento', () => {
    document.title = 'Centro de Soporte — Giras'
    trackPageView('/soporte')
    expect(window.dataLayer).toEqual([
      { event: 'page_view', page_path: '/soporte', page_title: 'Centro de Soporte — Giras' },
    ])
  })

  it('crea dataLayer si GTM aún no lo ha creado', () => {
    const w = window as { dataLayer?: unknown[] }
    w.dataLayer = undefined
    trackPageView('/')
    expect(window.dataLayer).toEqual([{ event: 'page_view', page_path: '/', page_title: 'Giras' }])
  })

  it('no borra lo que ya había en dataLayer', () => {
    window.dataLayer.push({ event: 'gtm.js' })
    trackPageView('/')
    expect(window.dataLayer).toHaveLength(2)
    expect(window.dataLayer[0]).toEqual({ event: 'gtm.js' })
  })
})

describe('trackLogin', () => {
  it.each([
    ['google' as const, '0b1f8a52-3c4d-4e5f-8a9b-1c2d3e4f5a6b'],
    ['magic_link' as const, '0b1f8a52-3c4d-4e5f-8a9b-1c2d3e4f5a6b'],
    ['demo' as const, 'demo-user'],
  ])('%s empuja login con el user_id opaco y nada más', (method, userId) => {
    trackLogin(method, userId)
    expect(window.dataLayer).toEqual([{ event: 'login', method, user_id: userId }])
  })
})

describe('clearAnalyticsUser', () => {
  it('empuja user_id undefined sin evento', () => {
    trackLogin('google', 'u1')
    clearAnalyticsUser()
    expect(window.dataLayer).toHaveLength(2)
    expect(window.dataLayer[1]).toEqual({ user_id: undefined })
    expect('event' in (window.dataLayer[1] as object)).toBe(false)
  })
})

describe('otros eventos', () => {
  it('trackDemoOpen y trackLead empujan solo códigos', () => {
    trackDemoOpen('hero')
    trackLead('tm_landing_hero')
    expect(window.dataLayer).toEqual([
      { event: 'demo_open', demo_placement: 'hero' },
      { event: 'generate_lead', lead_source: 'tm_landing_hero' },
    ])
  })
})

describe('sanitizePagePath', () => {
  it('sin query devuelve la ruta tal cual', () => {
    expect(sanitizePagePath('/tour-managers')).toBe('/tour-managers')
    expect(sanitizePagePath('/tour-managers', '')).toBe('/tour-managers')
  })

  it('conserva utm_*, gclid, gbraid y wbraid en su orden', () => {
    expect(
      sanitizePagePath(
        '/',
        'utm_source=ig&utm_medium=cpc&utm_campaign=tm&utm_content=a&utm_term=b&gclid=G&gbraid=GB&wbraid=WB'
      )
    ).toBe(
      '/?utm_source=ig&utm_medium=cpc&utm_campaign=tm&utm_content=a&utm_term=b&gclid=G&gbraid=GB&wbraid=WB'
    )
  })

  it('acepta la query con o sin ? inicial', () => {
    expect(sanitizePagePath('/soporte', '?utm_source=x')).toBe('/soporte?utm_source=x')
    expect(sanitizePagePath('/soporte', 'utm_source=x')).toBe('/soporte?utm_source=x')
  })

  it('las claves permitidas no distinguen mayúsculas', () => {
    expect(sanitizePagePath('/', 'UTM_Source=x&GCLID=G')).toBe('/?UTM_Source=x&GCLID=G')
  })

  it('quita tokens, code/state de OAuth, email, ids de sesión y el resto', () => {
    const path = sanitizePagePath(
      '/auth/callback',
      'code=SECRET&state=S&token=T&email=a%40b.es&session_id=X&gtm_debug=1&plan=premium&fbclid=F&utm_source=ig'
    )
    expect(path).toBe('/auth/callback?utm_source=ig')
    expect(path).not.toMatch(/SECRET|token|email|session_id|gtm_debug|plan|fbclid/)
  })

  it('si no queda ningún parámetro permitido, no deja ? colgando', () => {
    expect(sanitizePagePath('/login', 'plan=premium')).toBe('/login')
  })

  it('no acepta prefijos parecidos (utmsource, xgclid)', () => {
    expect(sanitizePagePath('/', 'utmsource=a&xgclid=b&gclid_extra=c')).toBe('/')
  })

  it('conserva valores repetidos de un parámetro permitido', () => {
    expect(sanitizePagePath('/', 'utm_source=a&utm_source=b')).toBe(
      '/?utm_source=a&utm_source=b'
    )
  })
})
