import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import type { VueWrapper } from '@vue/test-utils'
import { createMemoryHistory, createRouter } from 'vue-router'
import i18n from '@/i18n'
import es from '@/i18n/es'
import en from '@/i18n/en'
import { jsonResponse } from '@/test/http'
import { routes } from '@/router'
import TourManagersLandingView from './TourManagersLandingView.vue'

vi.mock('@/composables/usePageMeta', () => ({ usePageMeta: vi.fn(), useJsonLd: vi.fn() }))

let wrapper: VueWrapper | null = null
let play: ReturnType<typeof vi.fn>
let pause: ReturnType<typeof vi.fn>

function mountView() {
  wrapper = mount(TourManagersLandingView, {
    attachTo: document.body,
    global: { plugins: [i18n], stubs: { RouterLink: true } },
  })
  return wrapper
}

const heroVideo = (w: VueWrapper) =>
  w.get('[data-testid="tm-hero-video"]').element as HTMLVideoElement
const demoVideo = (w: VueWrapper) =>
  w.get('[role="dialog"] video').element as HTMLVideoElement

const plansResponse = (
  starter = '179.00',
  premium = '300.00',
  currency = 'EUR',
  custom = '0.00'
) => ({
  count: 3,
  results: [
    { uuid: 's', code: 'starter', name: 'Starter', price: starter, currency },
    { uuid: 'p', code: 'premium', name: 'Premium', price: premium, currency },
    { uuid: 'c', code: 'custom', name: 'Custom', price: custom, currency },
  ],
})

/**
 * `fetch` por URL: al montar, el resumen de precios pide el catálogo público (en paralelo con lo
 * que haga el test), así que no vale responder por orden de llamada.
 */
function mockApi(lead?: Response, plans = plansResponse()) {
  const fn = vi.fn<typeof fetch>((input) => {
    const url = String(input)
    if (url.includes('/subscriptions/plans/')) return Promise.resolve(jsonResponse(plans))
    if (url.includes('/leads/') && lead) return Promise.resolve(lead)
    return Promise.reject(new Error(`URL no mockeada: ${url}`))
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

const leadCalls = (fn: ReturnType<typeof mockApi>) =>
  fn.mock.calls.filter(([url]) => String(url).includes('/leads/'))

const pushedEvents = (name: string) =>
  (window.dataLayer as Array<Record<string, unknown>>).filter((e) => e.event === name)

beforeEach(() => {
  i18n.global.locale.value = 'es'
  window.dataLayer = []
  mockApi()
  play = vi.fn(function (this: HTMLMediaElement) {
    this.dispatchEvent(new Event('play'))
    return Promise.resolve()
  })
  pause = vi.fn(function (this: HTMLMediaElement) {
    this.dispatchEvent(new Event('pause'))
  })
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockImplementation(play)
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(pause)
})

afterEach(() => {
  wrapper?.unmount()
  wrapper = null
})

describe('TourManagersLandingView', () => {
  it('pinta el hero, el vídeo silenciado en bucle y el CTA final con id="prueba"', () => {
    const w = mountView()
    expect(w.get('h1').text()).toContain(es.tmLanding.hero.titleHighlight)
    const video = heroVideo(w)
    expect(video.muted).toBe(true)
    expect(video.loop).toBe(true)
    expect(video.hasAttribute('playsinline')).toBe(true)
    expect(video.getAttribute('src')).toBe('/video/giras-tm-20s.mp4')
    expect(video.getAttribute('poster')).toBe('/video/giras-tm-20s-poster.jpg')
    // Sin prefers-reduced-motion (jsdom no trae matchMedia) arranca solo al montar.
    expect(play.mock.contexts).toContain(video)
    // Con el autoplay en marcha no aparece el botón grande de reproducir (ni un frame).
    expect(w.find('[data-testid="tm-hero-play-overlay"]').exists()).toBe(false)
    expect(w.get('#prueba').text()).toContain(es.tmLanding.cta.headingHighlight)
    expect(w.get('a[href="#prueba"]').text()).toBe(es.tmLanding.hero.ctaPrimary)
  })

  it('pinta la FAQ de tour managers (6 preguntas) con enlace al soporte', () => {
    const w = mountView()
    const faq = w.get('#preguntas')
    expect(faq.get('h2').text()).toBe(es.tmExtra.faq.heading)
    expect(faq.findAll('h3 > button').map((h) => h.text())).toEqual(
      es.tmExtra.faq.items.map((item) => item.q)
    )
    expect(faq.get('[data-testid="faq-more-link"]').attributes('to')).toBe('/soporte#faq')
  })

  it('«Qué recibe tu equipo»: el aviso de WhatsApp con sus dos botones y el day sheet', () => {
    const w = mountView()
    const team = w.get('[data-testid="tm-team"]')
    expect(team.get('h2').text()).toBe(es.tmExtra.team.heading)
    expect(team.text()).toContain(es.tmExtra.team.intro)
    const card = team.get('[data-testid="whatsapp-reminder-card"]')
    const message = es.tmExtra.team.whatsapp.message
    expect(card.text()).toContain(message.title)
    // Mismo día que el day sheet de al lado: Gira Europa 2026, vie 4/12, Hotel Ritz → Palau.
    expect(card.text()).toContain('Hola Ana, tienes un traslado de la gira Gira Europa 2026.')
    expect(card.text()).toContain('Recogida: 04/12 a las 15:40 · Hotel Ritz')
    expect(card.text()).toContain('Destino: Palau Sant Jordi · llegada estimada 16:05')
    expect(card.text()).toContain('Trayecto: 6,8 km · 25 min en coche')
    expect(card.text()).toContain('Vehículo: Autobús · matrícula 1234 ABC')
    expect(card.text()).toContain('Conductor: Luis · +34 600 00 00 00')
    expect(card.text()).toContain(es.landing.showcase.daySheetCard.tour)
    expect(card.text()).toContain(message.closing)
    expect(card.get('[data-testid="whatsapp-reminder-confirm"]').text()).toBe('Confirmar')
    expect(card.get('[data-testid="whatsapp-reminder-day-sheet"]').text()).toBe('Ver Day Sheet')
    // Horas en Space Mono con cifras tabulares.
    expect(card.findAll('.font-time.tnum').map((s) => s.text())).toEqual([
      '04/12 a las 15:40',
      '16:05',
    ])
    expect(team.findComponent({ name: 'DaySheetMockup' }).exists()).toBe(true)
    expect(team.get('[data-testid="tm-team-day-sheet-article"]').attributes('to')).toBe(
      '/blog/que-es-un-day-sheet'
    )
    expect(team.get('[data-testid="tm-team-day-sheet-how"]').attributes('to')).toBe(
      '/funcionalidades/day-sheet'
    )
    // (RouterLink va con stub sin slot: el texto del enlace lo comprueba LandingSeo.ssr.spec.)
    expect(team.get('[data-testid="tm-team-portal"]').attributes('to')).toBe(
      '/funcionalidades/portal-del-equipo'
    )
  })

  it('«Precios por gira»: los tres planes de utils/landingPlans y enlace a /#precios', () => {
    const w = mountView()
    const pricing = w.get('[data-testid="tm-pricing"]')
    expect(pricing.get('h2').text()).toBe(es.tmExtra.pricing.heading)
    const card = (id: string) =>
      pricing.get(`[data-testid="tm-pricing-${id}"]`).text().replace(/\u00a0/g, ' ')
    expect(card('starter')).toContain('179 €/gira')
    expect(card('starter')).toContain('Hasta 10 shows y 500 notificaciones por WhatsApp.')
    expect(card('premium')).toContain('300 €/gira')
    expect(card('premium')).toContain(
      'Hasta 20 shows y 1.000 notificaciones por WhatsApp. Grupos por rol e informes de gira.'
    )
    expect(card('custom')).toContain('a medida, anual')
    expect(card('custom')).toContain(es.tmExtra.pricing.plans.custom)
    expect(pricing.text()).toContain(es.tmExtra.pricing.included)
    expect(pricing.get('[data-testid="tm-pricing-more"]').attributes('to')).toBe('/#precios')
  })

  it('«Precios por gira» adopta el precio del catálogo en EUR, como la portada', async () => {
    const fetchMock = mockApi(undefined, plansResponse('189.00', '320.00'))
    const w = mountView()
    await flushPromises()
    const urls = fetchMock.mock.calls.map(([url]) => String(url))
    expect(urls.some((url) => url.includes('/subscriptions/plans/'))).toBe(true)
    const text = w.get('[data-testid="tm-pricing"]').text().replace(/\u00a0/g, ' ')
    expect(text).toContain('189 €')
    expect(text).toContain('320 €')
    expect(text).not.toContain('179 €')
    expect(text).toContain('a medida, anual')
  })

  it('«Precios por gira» ignora un catálogo en USD y el precio de Custom', async () => {
    mockApi(undefined, plansResponse('199.00', '350.00', 'USD', '1200.00'))
    const w = mountView()
    await flushPromises()
    const text = w.get('[data-testid="tm-pricing"]').text().replace(/\u00a0/g, ' ')
    expect(text).toContain('179 €')
    expect(text).toContain('300 €')
    expect(text).not.toMatch(/US\$|USD|\$/)
    expect(text).not.toContain('199')
    expect(text).not.toContain('1200')
    expect(text).toContain('a medida, anual')
  })

  it('Custom con precio en EUR en el catálogo tampoco se pinta', async () => {
    mockApi(undefined, plansResponse('179.00', '300.00', 'EUR', '1200.00'))
    const w = mountView()
    await flushPromises()
    const custom = w.get('[data-testid="tm-pricing-custom"]').text().replace(/\u00a0/g, ' ')
    expect(custom).not.toContain('1200')
    expect(custom).toContain('a medida, anual')
  })

  it('en inglés, el aviso y los precios salen traducidos', () => {
    i18n.global.locale.value = 'en'
    const w = mountView()
    const card = w.get('[data-testid="whatsapp-reminder-card"]')
    expect(card.text()).toContain('Hi Ana, you have a transfer on the Gira Europa 2026 tour.')
    expect(card.get('[data-testid="whatsapp-reminder-confirm"]').text()).toBe('Confirm')
    const premium = w.get('[data-testid="tm-pricing-premium"]').text()
    expect(premium).toContain('€300/tour')
    expect(premium).toContain('Up to 20 shows and 1,000 WhatsApp notifications.')
  })

  it('el JSON-LD (con su FAQPage) sigue al idioma activo', async () => {
    const { useJsonLd } = await import('@/composables/usePageMeta')
    const jsonLd = vi.mocked(useJsonLd)
    jsonLd.mockClear()
    mountView()
    const source = jsonLd.mock.calls[0][0]
    expect(typeof source).toBe('function')
    const faqOf = () => {
      const schema = (source as () => { '@graph': Record<string, unknown>[] })()
      const faq = schema['@graph'].find((n) => n['@type'] === 'FAQPage')!
      return (faq.mainEntity as { name: string }[]).map((e) => e.name)
    }
    expect(faqOf()).toEqual(es.tmExtra.faq.items.map((item) => item.q))
    i18n.global.locale.value = 'en'
    expect(faqOf()).toEqual(en.tmExtra.faq.items.map((item) => item.q))
    i18n.global.locale.value = 'es'
  })

  it('el botón de sonido quita y pone el silencio', async () => {
    const w = mountView()
    const button = w.get('[data-testid="tm-hero-sound"]')
    expect(button.attributes('aria-label')).toBe(es.tmLanding.hero.soundOn)
    await button.trigger('click')
    expect(heroVideo(w).muted).toBe(false)
    expect(button.attributes('aria-label')).toBe(es.tmLanding.hero.soundOff)
    await button.trigger('click')
    expect(heroVideo(w).muted).toBe(true)
  })

  it('«Cómo funciona» abre el modal con sonido y lo cierra la X', async () => {
    const w = mountView()
    // Sin enfocar antes el botón: en Safari un clic no lo enfoca y activeElement es body.
    const trigger = w.get('[data-testid="tm-open-demo"]')
    expect(document.activeElement).toBe(document.body)
    await trigger.trigger('click')
    await flushPromises()

    const dialog = w.get('[role="dialog"]')
    expect(dialog.isVisible()).toBe(true)
    expect(dialog.attributes('aria-modal')).toBe('true')
    expect(w.get('#demo-video-title').text()).toBe(es.tmLanding.demo.title)
    const demo = demoVideo(w)
    expect(demo.muted).toBe(false)
    expect(play.mock.contexts).toContain(demo)
    // El vídeo del hero se pausa mientras el modal está abierto.
    expect(pause.mock.contexts).toContain(heroVideo(w))
    expect(document.activeElement?.getAttribute('aria-label')).toBe(es.tmLanding.demo.close)
    expect(document.documentElement.style.overflow).toBe('hidden')
    // El resto de la página queda inerte y el modal va por encima del banner de cookies (z-200).
    expect(w.get('.tm-landing').attributes('inert')).toBeDefined()
    expect(w.get('[data-testid="demo-modal-backdrop"]').classes()).toContain('z-[300]')

    play.mockClear()
    await w.get(`[aria-label="${es.tmLanding.demo.close}"]`).trigger('click')
    await flushPromises()

    expect(w.get('[role="dialog"]').isVisible()).toBe(false)
    expect(pause.mock.contexts).toContain(demo)
    expect(demo.currentTime).toBe(0)
    expect(document.activeElement).toBe(trigger.element)
    expect(document.documentElement.style.overflow).not.toBe('hidden')
    expect(w.get('.tm-landing').attributes('inert')).toBeUndefined()
    // El hero estaba reproduciéndose: vuelve a arrancar.
    expect(play.mock.contexts).toContain(heroVideo(w))
  })

  it('el modal solo se cierra con sus botones: ni Escape ni el fondo', async () => {
    const w = mountView()
    const trigger = w.get('[data-testid="tm-open-demo-steps"]')
    await trigger.trigger('click')
    await flushPromises()
    const dialog = () => w.get('[role="dialog"]')

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await flushPromises()
    expect(dialog().isVisible()).toBe(true)

    await w.get('[data-testid="demo-modal-backdrop"]').trigger('click')
    expect(dialog().isVisible()).toBe(true)

    const closeText = w.get('[data-testid="demo-modal-close-text"]')
    expect(closeText.text()).toBe(es.tmLanding.demo.closeText)
    await closeText.trigger('click')
    await flushPromises()
    expect(dialog().isVisible()).toBe(false)
    expect(pause.mock.contexts).toContain(demoVideo(w))
    expect(document.activeElement).toBe(trigger.element)
  })

  it('Tab y Shift+Tab no salen del modal', async () => {
    const w = mountView()
    await w.get('[data-testid="tm-open-demo"]').trigger('click')
    await flushPromises()
    const closeX = w.get(`[aria-label="${es.tmLanding.demo.close}"]`).element as HTMLElement
    const closeText = w.get('[data-testid="demo-modal-close-text"]').element as HTMLElement
    const demo = demoVideo(w)
    const tab = (shiftKey = false) =>
      document.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Tab', shiftKey, cancelable: true })
      )
    expect(document.activeElement).toBe(closeX)

    // jsdom no enfoca un <video> sin tabindex (como Safari): el ciclo queda entre los botones.
    // X → «Cerrar» lo hace el navegador; desde «Cerrar», Tab vuelve a la X.
    closeText.focus()
    tab()
    expect(document.activeElement).toBe(closeX)
    tab(true)
    expect(document.activeElement).toBe(closeText)

    // Como en Chrome/Firefox, con el vídeo enfocable el ciclo es vídeo → X → «Cerrar».
    demo.setAttribute('tabindex', '0')
    tab()
    expect(document.activeElement).toBe(demo)
    tab(true)
    expect(document.activeElement).toBe(closeText)
    closeX.focus()
    tab(true)
    expect(document.activeElement).toBe(demo)
    // Con el foco fuera del diálogo, Tab lo devuelve dentro.
    ;(w.get('a[href="#prueba"]').element as HTMLElement).focus()
    tab()
    expect(document.activeElement).toBe(demo)
  })

  it('la tarjeta «Cómo funciona» abre la demo desde la imagen y lista los 3 pasos', async () => {
    const w = mountView()
    const button = w.get('[data-testid="tm-open-demo-steps"]')
    expect(button.element.tagName).toBe('BUTTON')
    expect(button.attributes('aria-label')).toBe(es.tmLanding.steps.watchAria)
    expect(button.text()).toContain(es.tmLanding.steps.watch)
    const img = button.get('img')
    expect(img.attributes('src')).toBe('/video/como-funciona.jpg')
    expect(img.attributes('loading')).toBe('lazy')
    expect(img.attributes('alt')).toBe(es.tmLanding.steps.imageAlt)
    expect(w.findAll('section[aria-labelledby="tm-steps-title"] ol > li')).toHaveLength(3)

    await button.trigger('click')
    await flushPromises()
    expect(w.get('[role="dialog"]').isVisible()).toBe(true)
    expect(pushedEvents('demo_open')).toEqual([{ event: 'demo_open', demo_placement: 'steps' }])
  })

  it('el botón del hero envía demo_open con demo_placement "hero"', async () => {
    const w = mountView()
    await w.get('[data-testid="tm-open-demo"]').trigger('click')
    expect(pushedEvents('demo_open')).toEqual([{ event: 'demo_open', demo_placement: 'hero' }])
  })

  it('con prefers-reduced-motion no arranca solo y muestra el botón de reproducir', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn((query: string) => ({ matches: query.includes('reduce'), media: query }))
    )
    const w = mountView()
    await flushPromises()
    expect(play.mock.contexts).not.toContain(heroVideo(w))
    const overlay = w.get('[data-testid="tm-hero-play-overlay"]')
    await overlay.trigger('click')
    expect(play.mock.contexts).toContain(heroVideo(w))
    expect(w.find('[data-testid="tm-hero-play-overlay"]').exists()).toBe(false)
  })

  it('si el navegador rechaza el autoplay muestra el botón de reproducir', async () => {
    play.mockImplementation(() => Promise.reject(new DOMException('blocked', 'NotAllowedError')))
    const w = mountView()
    await flushPromises()
    expect(w.find('[data-testid="tm-hero-play-overlay"]').exists()).toBe(true)
  })

  it('el formulario envía el lead con cta_source "tm_landing" y muestra el éxito', async () => {
    const fetchMock = mockApi(jsonResponse({ success: true }, 201))
    const w = mountView()
    const input = w.get('#prueba input[type="email"]')
    ;(input.element as HTMLInputElement).value = 'tm@banda.es'
    await input.trigger('input')
    await w.get('#prueba form').trigger('submit')
    await flushPromises()

    expect(leadCalls(fetchMock)).toHaveLength(1)
    const [url, init] = leadCalls(fetchMock)[0]
    expect(String(url)).toBe('http://api.test/api/leads/')
    const body = JSON.parse(String(init?.body))
    expect(body.email).toBe('tm@banda.es')
    expect(body.cta_source).toBe('tm_landing')
    expect(w.get('[data-testid="tm-cta-success"]').text()).toContain(
      es.tmLanding.cta.successSub
    )
    const leads = pushedEvents('generate_lead')
    expect(leads).toHaveLength(1)
    expect(leads[0]).toMatchObject({ lead_source: 'tm_landing' })
    expect(JSON.stringify(window.dataLayer)).not.toContain('banda.es')
  })

  it('valida el email sin llamar a la API y traduce el 429', async () => {
    const fetchMock = mockApi(jsonResponse({ detail: 'Throttled' }, 429))
    const w = mountView()
    await w.get('#prueba form').trigger('submit')
    expect(w.get('#tm-cta-error').text()).toBe(es.landing.cta.errors.required)
    expect(leadCalls(fetchMock)).toHaveLength(0)

    const input = w.get('#prueba input[type="email"]')
    ;(input.element as HTMLInputElement).value = 'tm@banda.es'
    await input.trigger('input')
    await w.get('#prueba form').trigger('submit')
    await flushPromises()
    expect(w.get('#tm-cta-error').text()).toBe(es.landing.cta.errors.rateLimit)
    expect(pushedEvents('generate_lead')).toEqual([])
  })
})

describe('rutas de la landing de tour managers', () => {
  it('/landing redirige a /tour-managers', async () => {
    const router = createRouter({ history: createMemoryHistory(), routes })
    await router.push('/landing')
    expect(router.currentRoute.value.name).toBe('tour-managers')
    expect(router.currentRoute.value.path).toBe('/tour-managers')
    expect(router.currentRoute.value.meta.public).toBe(true)
  })
})
