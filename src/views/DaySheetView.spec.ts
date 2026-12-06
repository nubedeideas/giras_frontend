import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createSSRApp, h } from 'vue'
import { renderToString } from 'vue/server-renderer'
import { createHead } from '@unhead/vue/client'
import { createHead as createServerHead } from '@unhead/vue/server'
import i18n from '@/i18n'
import es from '@/i18n/es'
import { jsonResponse } from '@/test/http'
import { DATE, TOKEN, dayActivity, daySheet } from '@/test/daySheet'
import { BTN_PRIMARY_CLASS } from '@/components/ui/btnClasses'
import DaySheetView from './DaySheetView.vue'

const route = vi.hoisted(() => ({
  current: { name: 'crew-day', params: {} as Record<string, string | undefined> },
}))
vi.mock('vue-router', () => ({ useRoute: () => route.current }))

const authSpy = vi.hoisted(() => vi.fn())
vi.mock('@/stores/auth', async (orig) => {
  const mod = await orig<typeof import('@/stores/auth')>()
  return {
    ...mod,
    useAuthStore: (...args: unknown[]) => {
      authSpy()
      return (mod.useAuthStore as (...a: unknown[]) => unknown)(...args)
    },
  }
})

beforeAll(() => {
  vi.stubEnv('TZ', 'Pacific/Auckland')
})
afterAll(() => {
  vi.unstubAllEnvs()
})

/** `fetch` mockeado por URL (la vista solo hace una petición, pero así se ve cuál). */
function stubApi(byPath: Record<string, () => Response>) {
  const fn = vi.fn<typeof fetch>(async (input) => {
    const path = new URL(String(input)).pathname
    const handler = byPath[path]
    return handler ? handler() : jsonResponse({ detail: 'x' }, 404)
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

const CREW_PATH = `/api/crew/${TOKEN}/day/${DATE}/`
const TOUR_PATH = `/api/tours/T1/day-sheet/${DATE}/`

function mountView() {
  return mount(DaySheetView, {
    global: { plugins: [i18n, createHead()], stubs: { RouterLink: RouterLinkStub } },
  })
}

/** Geometría falsa del contenedor y de la sección de contactos (jsdom no maqueta). */
function setGeometry(
  w: ReturnType<typeof mountView>,
  g: { scrollTop: number; clientHeight: number; scrollHeight: number; contactsTop: number }
) {
  const root = w.get('[data-testid="day-scroll"]').element as HTMLElement
  Object.defineProperty(root, 'scrollTop', { value: g.scrollTop, configurable: true })
  Object.defineProperty(root, 'clientHeight', { value: g.clientHeight, configurable: true })
  Object.defineProperty(root, 'scrollHeight', { value: g.scrollHeight, configurable: true })
  root.getBoundingClientRect = () => ({ top: 0 }) as DOMRect
  const contacts = w.get('#contactos').element as HTMLElement
  contacts.getBoundingClientRect = () => ({ top: g.contactsTop }) as DOMRect
  return root
}

/** Contenedor de 700 px sobre 2000 px de contenido; dispara `scroll`. */
async function scrollTo(w: ReturnType<typeof mountView>, scrollTop: number, contactsTop: number) {
  setGeometry(w, { scrollTop, clientHeight: 700, scrollHeight: 2000, contactsTop })
  await w.get('[data-testid="day-scroll"]').trigger('scroll')
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  authSpy.mockClear()
  route.current = { name: 'crew-day', params: { token: TOKEN, date: DATE } }
})

describe('DaySheetView: modo crew', () => {
  it('muestra el esqueleto mientras carga', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))
    const w = mountView()
    await flushPromises()
    expect(w.find('[data-testid="day-loading"]').exists()).toBe(true)
  })

  it('titular, tipo de día, 3 tarjetas, traslado con chip, Cómo llegar y contactos', async () => {
    const fn = stubApi({ [CREW_PATH]: () => jsonResponse(daySheet()) })
    const w = mountView()
    await flushPromises()

    expect(fn).toHaveBeenCalledTimes(1)
    const header = w.get('[data-testid="day-header"]')
    expect(header.classes()).toContain('sidebar-dark')
    expect(header.text()).toContain('Day Sheet · Giras')
    const logo = header.get('[data-testid="header-logo"]')
    expect(logo.attributes('src')).toBe('/assets/giras_icon.svg')
    expect(logo.attributes('alt')).toBe('')
    expect(logo.attributes('aria-hidden')).toBe('true')
    expect(header.text()).toContain('Hola, Ana')
    expect(header.get('h1').text()).toBe('Gira Invierno')
    // Cabecera común (CrewHeader) con el avatar del artista, sin Referer.
    const avatar = header.get('[data-testid="header-avatar"]')
    expect(avatar.attributes('src')).toBe('https://i.scdn.co/image/artist')
    expect(avatar.attributes('referrerpolicy')).toBe('no-referrer')
    expect(avatar.classes()).toEqual(expect.arrayContaining(['w-14', 'h-14', 'rounded-full']))
    expect(w.get('[data-testid="header-date"]').text()).toBe('viernes, 4 de diciembre')
    expect(w.get('[data-testid="header-pill"]').text()).toBe('Viaje y show')
    expect(w.get('[data-testid="header-zone"]').text()).toMatch(
      /^Hora local · Madrid \((CET|GMT\+1)\)$/
    )
    expect(w.find('[data-testid="header-today"]').exists()).toBe(false)

    const cards = w.findAll('[data-testid="day-key-time"]')
    expect(cards).toHaveLength(3)
    expect(cards[0].text()).toContain('08:15H')
    expect(cards[1].text()).toContain('—')
    expect(cards[1].text()).toContain('Sin vuelo')
    expect(cards[2].text()).toContain('21:30H')
    // Horas de las cards con «H».
    expect(w.findAll('[data-testid="day-activity-time"]').map((el) => el.text())).toEqual([
      '12:00H',
      '18:00H – 18:20H',
      '21:30H – 23:30H',
    ])

    expect(w.get('[data-testid="day-transfer-chip"]').text()).toBe('11 km · 20 min · furgoneta')

    // «Cómo llegar» solo en el hotel y el show.
    const rows = w.findAll('[data-testid="day-activity"]')
    expect(rows[0].find('[data-testid="day-directions"]').exists()).toBe(true)
    expect(rows[1].find('[data-testid="day-directions"]').exists()).toBe(false)
    expect(rows[2].find('[data-testid="day-directions"]').exists()).toBe(true)
    expect(rows[2].get('[data-testid="day-hotel-distance"]').text()).toBe(
      'A 15 min de Hotel Arts'
    )

    expect(w.get('[data-testid="day-contact-whatsapp"]').attributes('href')).toBe(
      'https://wa.me/34612345678'
    )

    // Secciones con ancla, barra inferior y enlace a la agenda completa.
    expect(w.find('#horario').exists()).toBe(true)
    expect(w.find('#contactos').exists()).toBe(true)
    expect(w.find('[data-testid="day-bottom-bar"]').exists()).toBe(true)
    const agenda = w.getComponent(RouterLinkStub)
    expect(agenda.props('to')).toEqual({ name: 'crew-portal', params: { token: TOKEN } })
    expect(w.find('[data-testid="day-member-notice"]').exists()).toBe(false)

    // Sin sesión: la vista no toca el store de auth (ni fetchMe).
    expect(authSpy).not.toHaveBeenCalled()

    await new Promise((r) => setTimeout(r, 20))
    expect(document.querySelector('meta[name="referrer"]')?.getAttribute('content')).toBe(
      'no-referrer'
    )
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex, nofollow'
    )
    expect(document.title).toBe('Day sheet · Gira Invierno · 4 dic 2026')
  })

  it('padding inferior para la barra y contenedor de scroll propio (360 px)', async () => {
    stubApi({ [CREW_PATH]: () => jsonResponse(daySheet()) })
    const w = mountView()
    await flushPromises()
    const scroll = w.get('[data-testid="day-scroll"]')
    expect(scroll.classes()).toEqual(expect.arrayContaining(['h-viewport', 'overflow-y-auto']))
    const main = w.get('main')
    expect(main.classes()).toEqual(
      expect.arrayContaining(['max-w-md', 'px-4', 'pb-[calc(72px+env(safe-area-inset-bottom))]'])
    )
    expect(main.classes()).not.toContain('pb-[calc(2.5rem+env(safe-area-inset-bottom))]')
    // Los botones táctiles miden 44 px o más.
    for (const sel of ['day-directions', 'day-contact-whatsapp']) {
      for (const el of w.findAll(`[data-testid="${sel}"]`)) {
        expect(el.classes()).toContain('min-h-[44px]')
      }
    }
    // Nada por debajo de 11 px; 11 px solo en eyebrows en mayúsculas.
    const html = w.html()
    expect(html).not.toMatch(/text-\[(8|9|10)px\]/)
    for (const el of w.findAll('.text-\\[11px\\]')) {
      expect(el.classes()).toContain('uppercase')
    }
  })

  it('la barra lleva a Contactos y la pestaña sigue al scroll, también al subir', async () => {
    stubApi({ [CREW_PATH]: () => jsonResponse(daySheet()) })
    const scrollSpy = vi.fn()
    Element.prototype.scrollIntoView = scrollSpy
    const w = mountView()
    await flushPromises()
    const active = () =>
      ['horario', 'contactos'].find(
        (id) => w.get(`[data-testid="day-nav-${id}"]`).attributes('aria-current') === 'true'
      )

    await w.get('[data-testid="day-nav-contactos"]').trigger('click')
    expect(scrollSpy).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
    expect(scrollSpy.mock.contexts[0]).toBe(w.get('#contactos').element)
    expect(active()).toBe('contactos')

    // Arriba del todo: Contactos queda lejos → Horario.
    await scrollTo(w, 0, 1500)
    expect(active()).toBe('horario')

    // Contactos entra en el 40 % superior → Contactos.
    await scrollTo(w, 1000, 200)
    expect(active()).toBe('contactos')

    // Final del contenedor con una sección corta que no llega a la franja → Contactos.
    await scrollTo(w, 1300, 600)
    expect(active()).toBe('contactos')

    // Al volver a subir, Horario otra vez.
    await scrollTo(w, 300, 1200)
    expect(active()).toBe('horario')
  })

  it('la pestaña se ajusta al cargar y al redimensionar; sin scroll, Horario', async () => {
    // jsdom no maqueta: geometría por prototipo para que valga desde el primer pintado.
    const geo = { scrollHeight: 2000, clientHeight: 700, contactsTop: 100 }
    const proto = HTMLElement.prototype
    const saved = {
      scrollHeight: Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight'),
      clientHeight: Object.getOwnPropertyDescriptor(Element.prototype, 'clientHeight'),
      rect: Element.prototype.getBoundingClientRect,
    }
    Object.defineProperty(proto, 'scrollHeight', { configurable: true, get: () => geo.scrollHeight })
    Object.defineProperty(proto, 'clientHeight', { configurable: true, get: () => geo.clientHeight })
    Element.prototype.getBoundingClientRect = function (this: Element) {
      return { top: this.id === 'contactos' ? geo.contactsTop : 0 } as DOMRect
    }
    try {
      stubApi({ [CREW_PATH]: () => jsonResponse(daySheet()) })
      const w = mountView()
      await flushPromises()
      const active = () =>
        ['horario', 'contactos'].find(
          (id) => w.get(`[data-testid="day-nav-${id}"]`).attributes('aria-current') === 'true'
        )
      // Al cargar, sin ningún scroll: Contactos ya está en la franja superior.
      expect(active()).toBe('contactos')

      // Al girar el móvil cabe todo: sin scroll posible, Horario.
      geo.scrollHeight = 700
      window.dispatchEvent(new Event('resize'))
      await flushPromises()
      expect(active()).toBe('horario')

      // Al desmontar se quita el listener.
      w.unmount()
      geo.scrollHeight = 2000
      expect(() => window.dispatchEvent(new Event('resize'))).not.toThrow()
    } finally {
      delete (proto as unknown as Record<string, unknown>).scrollHeight
      delete (proto as unknown as Record<string, unknown>).clientHeight
      Element.prototype.getBoundingClientRect = saved.rect
      expect(Object.getOwnPropertyDescriptor(Element.prototype, 'scrollHeight')).toEqual(
        saved.scrollHeight
      )
    }
  })

  it('día libre: tarjeta propia, sin tarjetas de horas ni barra', async () => {
    stubApi({
      [CREW_PATH]: () =>
        jsonResponse(
          daySheet({
            day_kind: 'day_off',
            is_today: true,
            key_times: { departure: null, flight: null, show: null },
            activities: [
              dayActivity({
                uuid: 'off',
                title: 'Día libre en Lisboa',
                all_day: true,
                activity_type: {
                  code: 'day_off',
                  name: 'Día libre',
                  category: 'personal',
                  icon: 'sun',
                  color: '#888888',
                },
              }),
            ],
            contacts: [],
          })
        ),
    })
    const w = mountView()
    await flushPromises()
    expect(w.get('[data-testid="day-off"]').text()).toContain('No hay nada programado. Descansa.')
    expect(w.get('[data-testid="header-today"]').text()).toBe('Hoy')
    expect(w.find('[data-testid="day-key-times"]').exists()).toBe(false)
    expect(w.find('[data-testid="day-bottom-bar"]').exists()).toBe(false)
    expect(w.get('main').classes()).toContain('pb-[calc(2.5rem+env(safe-area-inset-bottom))]')
    expect(w.text()).toContain('Día libre en Lisboa')
  })

  it('error revoked muestra su texto, sin reintentar', async () => {
    stubApi({ [CREW_PATH]: () => jsonResponse({ code: 'revoked', detail: 'x' }, 410) })
    const w = mountView()
    await flushPromises()
    const box = w.get('[data-testid="day-error"]')
    expect(box.attributes('data-code')).toBe('revoked')
    expect(box.text()).toContain(es.daySheet.errors.revoked)
    expect(w.find('[data-testid="day-retry"]').exists()).toBe(false)
  })

  it('day_not_available ofrece Ver toda la agenda', async () => {
    stubApi({
      [CREW_PATH]: () =>
        jsonResponse(
          {
            code: 'day_not_available',
            detail: 'x',
            range: { from: '2026-12-01', to: '2026-12-07' },
          },
          404
        ),
    })
    const w = mountView()
    await flushPromises()
    expect(w.get('[data-testid="day-error"]').text()).toContain(
      es.daySheet.errors.day_not_available
    )
    const link = w.getComponent(RouterLinkStub)
    expect(link.text()).toBe('Ver toda la agenda')
    expect(link.props('to')).toEqual({ name: 'crew-portal', params: { token: TOKEN } })
    expect(link.classes()).toEqual(expect.arrayContaining(BTN_PRIMARY_CLASS.split(' ')))
  })

  it('429: texto de rate_limited y Reintentar', async () => {
    stubApi({
      [CREW_PATH]: () => jsonResponse({ success: false, error: { message: 'x' } }, 429),
    })
    const w = mountView()
    await flushPromises()
    const box = w.get('[data-testid="day-error"]')
    expect(box.attributes('data-code')).toBe('rate_limited')
    expect(box.text()).toContain(es.daySheet.errors.rate_limited)
    expect(w.find('[data-testid="day-retry"]').exists()).toBe(true)
  })

  it('invalid_date: su texto, sin reintentar ni enlace a la agenda', async () => {
    stubApi({ [CREW_PATH]: () => jsonResponse({ code: 'invalid_date', detail: 'x' }, 404) })
    const w = mountView()
    await flushPromises()
    const box = w.get('[data-testid="day-error"]')
    expect(box.attributes('data-code')).toBe('invalid_date')
    expect(box.text()).toContain(es.daySheet.errors.invalid_date)
    expect(w.find('[data-testid="day-retry"]').exists()).toBe(false)
    expect(w.findAllComponents(RouterLinkStub)).toHaveLength(0)
  })

  it('red: Reintentar vuelve a pedir el día', async () => {
    let calls = 0
    stubApi({
      [CREW_PATH]: () =>
        ++calls === 1 ? new Response('x', { status: 503 }) : jsonResponse(daySheet()),
    })
    const w = mountView()
    await flushPromises()
    await w.get('[data-testid="day-retry"]').trigger('click')
    await flushPromises()
    expect(calls).toBe(2)
    expect(w.get('h1').text()).toBe('Gira Invierno')
  })
})

describe('DaySheetView: modo tour', () => {
  beforeEach(() => {
    localStorage.setItem('gs_access_token', 'access')
    route.current = { name: 'tour-day-sheet', params: { tourUuid: 'T1', date: DATE } }
  })

  it('pide /tours/{uuid}/day-sheet/{date}/ y avisa, sin enlace al portal', async () => {
    const fn = stubApi({
      [TOUR_PATH]: () =>
        jsonResponse(daySheet({ viewer: 'member', contact: null, portal_range: null })),
    })
    const w = mountView()
    await flushPromises()
    expect(new URL(String(fn.mock.calls[0][0])).pathname).toBe(TOUR_PATH)
    expect(w.get('[data-testid="day-member-notice"]').text()).toBe(es.daySheet.memberNotice)
    // Sin enlace al portal del crew; sí de vuelta a la app.
    const links = w.findAllComponents(RouterLinkStub)
    expect(links).toHaveLength(1)
    expect(links[0].props('to')).toEqual({ name: 'home' })
    expect(links[0].text()).toContain(es.daySheet.backToApp)
    expect(w.text()).not.toContain('Hola')
  })

  it('sin contactos, el TM lee su propio texto vacío', async () => {
    stubApi({
      [TOUR_PATH]: () =>
        jsonResponse(
          daySheet({ viewer: 'member', contact: null, portal_range: null, contacts: [] })
        ),
    })
    const w = mountView()
    await flushPromises()
    const empty = w.get('[data-testid="day-contacts-empty"]').text()
    expect(empty).toBe(es.daySheet.contacts.emptyMember)
    expect(empty).not.toContain('tour manager')
  })

  it('404 en modo tour: gira no encontrada, no el texto del enlace del crew', async () => {
    stubApi({})
    const w = mountView()
    await flushPromises()
    expect(w.get('[data-testid="day-error"]').text()).toContain(es.daySheet.errors.tour_not_found)
  })

  it.each([
    ['tour_not_found', () => jsonResponse({ detail: 'x' }, 404)],
    ['network', () => new Response('x', { status: 503 })],
  ])('error %s en modo tour: la tarjeta lleva «Volver a Giras»', async (_code, res) => {
    stubApi({ [TOUR_PATH]: res })
    const w = mountView()
    await flushPromises()
    const box = w.get('[data-testid="day-error"]')
    const back = box.findComponent(RouterLinkStub)
    expect(back.exists()).toBe(true)
    expect(back.props('to')).toEqual({ name: 'home' })
    expect(back.text()).toContain(es.daySheet.backToApp)
    expect(back.classes()).toContain('min-h-[44px]')
  })
})

describe('DaySheetView: botón de la agenda y fin de gira', () => {
  // Gira 3-7 dic; DATE es el 4 de diciembre.
  const tour = {
    name: 'Gira Invierno',
    artist_name: 'Artista',
    artist_image_url: 'https://i.scdn.co/image/artist',
    start_date: '2026-12-01',
    end_date: DATE,
  }

  it('«Ver toda la agenda»: botón primario alineado a la derecha', async () => {
    stubApi({ [CREW_PATH]: () => jsonResponse(daySheet()) })
    const w = mountView()
    await flushPromises()
    const link = w.get('[data-testid="day-full-agenda"]')
    expect(link.classes()).toEqual(expect.arrayContaining(BTN_PRIMARY_CLASS.split(' ')))
    expect(link.classes()).toContain('no-underline')
    expect(link.classes()).toContain('text-night')
    expect(link.classes()).not.toContain('text-olive')
    const box = link.element.parentElement as HTMLElement
    expect(box.classList.contains('flex')).toBe(true)
    expect(box.classList.contains('justify-end')).toBe(true)
  })

  it('último día y hoy es ese día: pill «Fin de gira» y despedida al final del horario', async () => {
    stubApi({ [CREW_PATH]: () => jsonResponse(daySheet({ tour, today: DATE, is_today: true })) })
    const w = mountView()
    await flushPromises()
    expect(w.get('[data-testid="header-pill"]').text()).toBe('Viaje y show')
    expect(w.get('[data-testid="header-extra-pill"]').text()).toBe('Fin de gira')
    const farewell = w.get('[data-testid="day-schedule"] [data-testid="crew-farewell"]')
    expect(farewell.text()).toContain('Gracias por usar Giras en esta gira. ¡Hasta la próxima!')
    expect(farewell.attributes('aria-labelledby')).toBeTruthy()
  })

  it('abierto la víspera (email del day sheet): pill sí, despedida no', async () => {
    stubApi({ [CREW_PATH]: () => jsonResponse(daySheet({ tour, today: '2026-12-03' })) })
    const w = mountView()
    await flushPromises()
    expect(w.get('[data-testid="header-extra-pill"]').text()).toBe('Fin de gira')
    expect(w.find('[data-testid="crew-farewell"]').exists()).toBe(false)
  })

  it('un día anterior al final, aunque hoy ya sea después: ni pill ni despedida', async () => {
    stubApi({
      [CREW_PATH]: () =>
        jsonResponse(
          daySheet({ tour: { ...tour, end_date: '2026-12-07' }, today: '2026-12-08' })
        ),
    })
    const w = mountView()
    await flushPromises()
    expect(w.find('[data-testid="header-extra-pill"]').exists()).toBe(false)
    expect(w.find('[data-testid="crew-farewell"]').exists()).toBe(false)
  })

  it('backend anterior (sin today ni end_date): ni pill ni despedida', async () => {
    stubApi({ [CREW_PATH]: () => jsonResponse(daySheet()) })
    const w = mountView()
    await flushPromises()
    expect(w.find('[data-testid="header-extra-pill"]').exists()).toBe(false)
    expect(w.find('[data-testid="crew-farewell"]').exists()).toBe(false)
  })

  it('today y fechas de la gira a null: ni pill ni despedida', async () => {
    stubApi({
      [CREW_PATH]: () =>
        jsonResponse(
          daySheet({ tour: { ...tour, start_date: null, end_date: null }, today: null })
        ),
    })
    const w = mountView()
    await flushPromises()
    expect(w.find('[data-testid="header-extra-pill"]').exists()).toBe(false)
    expect(w.find('[data-testid="crew-farewell"]').exists()).toBe(false)
  })

  it('día libre el último día: despedida tras su tarjeta', async () => {
    stubApi({
      [CREW_PATH]: () =>
        jsonResponse(
          daySheet({
            tour,
            today: DATE,
            day_kind: 'day_off',
            key_times: { departure: null, flight: null, show: null },
            activities: [],
          })
        ),
    })
    const w = mountView()
    await flushPromises()
    const html = w.html()
    expect(html.indexOf('data-testid="day-off"')).toBeLessThan(
      html.indexOf('data-testid="crew-farewell"')
    )
  })

  it('modo tour (TM): despedida también, sin botón de la agenda', async () => {
    localStorage.setItem('gs_access_token', 'access')
    route.current = { name: 'tour-day-sheet', params: { tourUuid: 'T1', date: DATE } }
    stubApi({
      [TOUR_PATH]: () =>
        jsonResponse(
          daySheet({ viewer: 'member', contact: null, portal_range: null, tour, today: DATE })
        ),
    })
    const w = mountView()
    await flushPromises()
    expect(w.find('[data-testid="crew-farewell"]').exists()).toBe(true)
    expect(w.find('[data-testid="day-full-agenda"]').exists()).toBe(false)
  })
})

describe('DaySheetView: SSR', () => {
  it('el setup no toca window ni fetch (vite-ssg)', async () => {
    const fetchSpy = vi.fn()
    vi.stubGlobal('fetch', fetchSpy)
    const app = createSSRApp({ render: () => h(DaySheetView) })
    app.use(i18n)
    app.use(createServerHead())
    app.component('RouterLink', RouterLinkStub)
    const html = await renderToString(app)
    expect(html).toContain('data-testid="day-scroll"')
    expect(fetchSpy).not.toHaveBeenCalled()
  })
})

describe('DaySheetView: 403 tm_only (acceso solo TM)', () => {
  beforeEach(() => {
    localStorage.setItem('gs_access_token', 'access')
    route.current = { name: 'tour-day-sheet', params: { tourUuid: 'T1', date: DATE } }
  })

  it('muestra errors.tm_only, sin reintentar ni el texto del backend, y saca la gira del store', async () => {
    const { useToursStore } = await import('@/stores/tours')
    const tours = useToursStore()
    const forget = vi.spyOn(tours, 'forgetTour')
    stubApi({
      [TOUR_PATH]: () =>
        jsonResponse(
          {
            success: false,
            error: {
              message: 'Error en la solicitud',
              status_code: 403,
              details: { permission: ['Solo el tour manager (backend)'], code: ['tm_only'] },
            },
          },
          403
        ),
    })
    const w = mountView()
    await flushPromises()
    const err = w.get('[data-testid="day-error"]')
    expect(err.attributes('data-code')).toBe('tm_only')
    expect(err.text()).toContain(es.errors.tm_only)
    expect(err.text()).not.toContain('backend')
    expect(err.text()).not.toContain('tm_only')
    expect(w.find('[data-testid="day-retry"]').exists()).toBe(false)
    expect(forget).toHaveBeenCalledWith('T1')
  })
})
