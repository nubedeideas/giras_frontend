import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createHead } from '@unhead/vue/client'
import i18n from '@/i18n'
import es from '@/i18n/es'
import { callAt, jsonResponse, mockFetch } from '@/test/http'
import CrewPortalView from './CrewPortalView.vue'

const TOKEN = `${'a'.repeat(32)}-1.${'b'.repeat(43)}`

const routeParams = vi.hoisted(() => ({ current: {} as Record<string, string | undefined> }))
const routeQuery = vi.hoisted(() => ({ current: {} as Record<string, string | undefined> }))
vi.mock('vue-router', () => ({
  useRoute: () => ({ params: routeParams.current, query: routeQuery.current }),
}))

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

function act(over: Record<string, unknown> = {}) {
  return {
    uuid: 'a1',
    title: 'Concierto',
    description: '',
    status: 'scheduled',
    all_day: false,
    activity_type: { code: 'show', name: 'Show', category: 'event', icon: 'mic', color: '#e85d00' },
    start_local: '2026-11-24T23:30:00+01:00',
    end_local: null,
    timezone: 'Europe/Madrid',
    end_timezone: null,
    location_name: 'Sala Apolo',
    location_address: '',
    destination_name: '',
    destination_address: '',
    maps_url: 'https://maps.google.com/?q=1,2',
    details: {},
    ...over,
  }
}

function portal(over: Record<string, unknown> = {}) {
  return {
    tour: {
      name: 'Gira Otoño',
      artist_name: 'Artista',
      status: 'active',
      start_date: '2026-11-20',
      end_date: '2026-11-30',
      start_city: 'Madrid',
      end_city: 'Barcelona',
      poster_url: 'https://app.giras.pro/media/poster.jpg',
      artist_image_url: 'https://i.scdn.co/image/artist',
      contacts_text: 'TM: Marta 600 000 000',
    },
    contact: { first_name: 'Ana', display_name: 'Ana López' },
    timezone: 'Europe/Madrid',
    today: '2026-11-24',
    mode: 'live',
    range: { from: '2026-11-24', to: '2026-11-25' },
    days: [
      {
        date: '2026-11-24',
        is_today: true,
        activities: [
          act(),
          act({
            uuid: 'a2',
            title: 'Vuelo',
            status: 'delayed',
            start_local: '2026-11-24T20:00:00-06:00',
            timezone: 'America/Mexico_City',
            maps_url: null,
            details: { flight_number: 'AM1', driver_phone: '+34 600' },
          }),
        ],
      },
      { date: '2026-11-25', is_today: false, activities: [] },
    ],
    next_activity_date: null,
    documents: [
      {
        uuid: 'd1',
        description: 'Rider técnico',
        document_type: 'rider',
        document_type_display: 'Rider',
        file_name: 'rider.pdf',
        file_size: 2048,
        created_at: '2026-11-20T10:00:00Z',
        download_url: `http://api.test/api/crew/${TOKEN}/documents/d1/`,
      },
    ],
    expires_on: '2026-12-07',
    generated_at: '2026-11-24T10:00:00Z',
    ...over,
  }
}

function mountView() {
  return mount(CrewPortalView, {
    global: { plugins: [i18n, createHead()], stubs: { RouterLink: RouterLinkStub } },
  })
}

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  authSpy.mockClear()
  routeParams.current = { token: TOKEN }
  routeQuery.current = {}
})

describe('CrewPortalView', () => {
  it('muestra el esqueleto mientras carga', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))
    const w = mountView()
    await flushPromises()
    expect(w.find('[data-testid="crew-loading"]').exists()).toBe(true)
  })

  it('pinta días, Hoy, día vacío, horas del offset, mapa y documentos', async () => {
    const fn = mockFetch(jsonResponse(portal()))
    const w = mountView()
    await flushPromises()

    expect(callAt(fn, 0).url).toBe(`http://api.test/api/crew/${TOKEN}/`)
    expect(w.text()).toContain('Hola, Ana')
    expect(w.text()).toContain('Gira Otoño')

    const days = w.findAll('[data-testid="crew-day"]')
    expect(days).toHaveLength(2)
    expect(days[0].text()).toContain('Hoy')
    expect(days[1].find('[data-testid="crew-day-empty"]').text()).toBe('Sin actividades')

    // Hora local del ISO, aunque el "navegador" esté en Auckland.
    const times = w.findAll('[data-testid="crew-time"]').map((t) => t.text())
    expect(times[0]).toBe('23:30H')
    expect(times[1]).toMatch(/^20:00H\s*hora de Mexico City \((CST|GMT-6)\)$/)

    const status = w.findAll('[data-testid="crew-status"]')
    expect(status).toHaveLength(1)
    expect(status[0].text()).toBe('Retrasada')

    const map = w.findAll('[data-testid="crew-map"]')
    expect(map).toHaveLength(1)
    expect(map[0].attributes('href')).toBe('https://maps.google.com/?q=1,2')
    expect(map[0].attributes('rel')).toBe('noreferrer noopener')
    expect(map[0].attributes('target')).toBe('_blank')

    expect(w.find('a[href="tel:+34600"]').exists()).toBe(true)

    const dl = w.get('[data-testid="crew-download"]')
    expect(dl.attributes('href')).toBe(`http://api.test/api/crew/${TOKEN}/documents/d1/`)
    expect(dl.attributes('download')).toBeDefined()
    expect(dl.attributes('rel')).toBe('noreferrer noopener')
    expect(dl.attributes('target')).toBe('_blank')

    expect(w.get('[data-testid="crew-contacts"]').text()).toContain('TM: Marta')
    // noindex y no-referrer por meta (unhead pinta en el <head> del documento).
    await new Promise((r) => setTimeout(r, 20))
    expect(document.querySelector('meta[name="referrer"]')?.getAttribute('content')).toBe(
      'no-referrer'
    )
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe(
      'noindex, nofollow'
    )
    expect(document.title).toBe('Mi agenda · Artista — Gira Otoño')
    // Sin sesión: la vista no toca el store de auth.
    expect(authSpy).not.toHaveBeenCalled()
  })

  it('sin actividades en el rango muestra la próxima y oculta documentos vacíos', async () => {
    mockFetch(
      jsonResponse(
        portal({
          mode: 'upcoming',
          days: [{ date: '2026-11-24', is_today: true, activities: [] }],
          next_activity_date: '2026-12-02',
          documents: [],
        })
      )
    )
    const w = mountView()
    await flushPromises()
    expect(w.get('[data-testid="crew-next-activity"]').text()).toBe('Próxima actividad: 2 dic 2026')
    expect(w.get('[data-testid="crew-mode"]').text()).toBe('La gira empieza el 20 nov 2026')
    expect(w.find('[data-testid="crew-documents"]').exists()).toBe(false)
  })

  it('modo finished avisa de la caducidad', async () => {
    mockFetch(jsonResponse(portal({ mode: 'finished' })))
    const w = mountView()
    await flushPromises()
    expect(w.get('[data-testid="crew-mode"]').text()).toBe(
      'La gira terminó el 30 nov 2026. Este enlace caduca el 7 dic 2026.'
    )
  })

  const cases: [string, Response][] = [
    ['invalid', jsonResponse({ code: 'invalid', detail: 'x' }, 404)],
    ['revoked', jsonResponse({ code: 'revoked', detail: 'x' }, 410)],
    ['expired', jsonResponse({ code: 'expired', detail: 'x' }, 410)],
    ['disabled', jsonResponse({ code: 'disabled', detail: 'x' }, 410)],
    ['tour_cancelled', jsonResponse({ code: 'tour_cancelled', detail: 'x' }, 410)],
    ['unavailable', jsonResponse({ code: 'unavailable', detail: 'x' }, 410)],
    ['rate_limited', jsonResponse({ success: false, error: { message: 'x' } }, 429)],
    ['network', new Response('x', { status: 500 })],
  ]

  it.each(cases)('estado de error %s con su texto', async (code, res) => {
    mockFetch(res)
    const w = mountView()
    await flushPromises()
    const box = w.get('[data-testid="crew-error"]')
    expect(box.attributes('data-code')).toBe(code)
    const texts = es.crewPortal.errors as Record<string, string>
    expect(box.text()).toContain(texts[code])
    const retryable = code === 'network' || code === 'rate_limited'
    expect(w.find('[data-testid="crew-retry"]').exists()).toBe(retryable)
  })

  it('/crew/ sin token muestra invalid sin llamar a la API', async () => {
    routeParams.current = { pathMatch: undefined }
    const fn = mockFetch()
    const w = mountView()
    await flushPromises()
    expect(fn).not.toHaveBeenCalled()
    expect(w.get('[data-testid="crew-error"]').attributes('data-code')).toBe('invalid')
  })

  it('fin el día anterior en otra zona: «llega …» con la fecha y la zona de llegada', async () => {
    mockFetch(
      jsonResponse(
        portal({
          days: [
            {
              date: '2026-11-24',
              is_today: true,
              activities: [
                act({
                  start_local: '2026-11-24T00:30:00+01:00',
                  end_local: '2026-11-23T20:30:00-05:00',
                  end_timezone: 'America/New_York',
                }),
              ],
            },
          ],
        })
      )
    )
    const w = mountView()
    await flushPromises()
    expect(w.get('[data-testid="crew-arrives"]').text()).toBe('llega lun 23 nov · 20:30H')
    expect(w.get('[data-testid="crew-zone"]').text()).toMatch(
      /^hora de Madrid \((CET|GMT\+1)\) → hora de New York \((EST|GMT-5)\)$/
    )
    expect(w.text()).not.toContain('\u22121')
  })

  it('Reintentar vuelve a pedir el portal', async () => {
    const fn = mockFetch(new Response('x', { status: 503 }), jsonResponse(portal()))
    const w = mountView()
    await flushPromises()
    await w.get('[data-testid="crew-retry"]').trigger('click')
    await flushPromises()
    expect(fn).toHaveBeenCalledTimes(2)
    expect(w.text()).toContain('Hola, Ana')
  })

  it('Actualizar recarga y, si falla la red, conserva la agenda con un aviso', async () => {
    mockFetch(jsonResponse(portal()), new Response('x', { status: 503 }))
    const w = mountView()
    await flushPromises()
    await w.get('[data-testid="crew-refresh"]').trigger('click')
    await flushPromises()
    expect(w.findAll('[data-testid="crew-day"]')).toHaveLength(2)
    expect(w.get('[data-testid="crew-refresh-error"]').text()).toBe(es.crewPortal.errors.network)
  })

  it('cada día con actividades enlaza a su vista del día; los vacíos no', async () => {
    mockFetch(jsonResponse(portal()))
    const w = mountView()
    await flushPromises()
    const days = w.findAll('[data-testid="crew-day"]')
    const link = days[0].getComponent(RouterLinkStub)
    expect(link.props('to')).toEqual({
      name: 'crew-day',
      params: { token: TOKEN, date: '2026-11-24' },
    })
    expect(link.text()).toContain('Ver el día')
    expect(link.classes()).toContain('min-h-[44px]')
    expect(days[1].findAllComponents(RouterLinkStub)).toHaveLength(0)
  })
  it('cabecera común: marca, avatar del artista, pill del modo, zona; sin póster', async () => {
    mockFetch(jsonResponse(portal()))
    const w = mountView()
    await flushPromises()
    const header = w.get('[data-testid="crew-header"]')
    expect(header.classes()).toContain('sidebar-dark')
    expect(header.get('[data-testid="header-brand"]').text()).toBe('GIRAS · TU AGENDA')
    expect(header.get('[data-testid="header-avatar"]').attributes('src')).toBe(
      'https://i.scdn.co/image/artist'
    )
    expect(header.get('h1').text()).toBe('Gira Otoño')
    expect(header.get('[data-testid="header-subtitle"]').text()).toBe('Artista')
    expect(header.get('[data-testid="header-date"]').text()).toBe(
      '20 – 30 nov 2026 · Madrid → Barcelona'
    )
    expect(header.get('[data-testid="header-pill"]').text()).toBe('En gira')
    expect(header.get('[data-testid="header-zone"]').text()).toMatch(
      /^Hora local · Madrid \((CET|GMT\+1)\)$/
    )
    expect(w.find('img[src="https://app.giras.pro/media/poster.jpg"]').exists()).toBe(false)
  })

  it('días anteriores plegados con días actuales; se despliegan al pulsar', async () => {
    mockFetch(
      jsonResponse(
        portal({
          past_days: [
            {
              date: '2026-11-21',
              is_today: false,
              activities: [act({ uuid: 'p1', title: 'Ensayo pasado' })],
            },
          ],
        })
      )
    )
    const w = mountView()
    await flushPromises()
    const toggle = w.get('[data-testid="crew-past-toggle"]')
    expect(toggle.text()).toBe('Días anteriores (1)')
    expect(toggle.attributes('aria-expanded')).toBe('false')
    expect(toggle.attributes('aria-controls')).toBe('crew-past-days')
    expect(toggle.classes()).toEqual(expect.arrayContaining(['min-h-[44px]', 'lg:min-h-0']))
    const hidden = () => (w.get('#crew-past-days').element as HTMLElement).style.display === 'none'
    expect(hidden()).toBe(true)
    // Hoy y futuro siempre visibles.
    expect(w.findAll('[data-testid="crew-day"]:not([data-past])')).toHaveLength(2)

    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    expect(hidden()).toBe(false)
    const panel = w.get('#crew-past-days')
    expect(panel.text()).toContain('Ensayo pasado')
    expect(panel.get('[data-testid="crew-past-badge"]').text()).toBe('Pasado')
    expect(panel.html()).not.toMatch(/opacity-/)
    // Antes de range.from el backend no abre el día: sin «Ver el día». Hoy sí lo lleva.
    expect(panel.find('[data-testid="crew-view-day"]').exists()).toBe(false)
    const today = w.findAll('[data-testid="crew-day"]:not([data-past])')[0]
    expect(today.find('[data-testid="crew-view-day"]').exists()).toBe(true)
  })

  it('abierto el plegable, Actualizar no lo vuelve a plegar', async () => {
    const data = portal({
      past_days: [{ date: '2026-11-21', is_today: false, activities: [act({ uuid: 'p1' })] }],
    })
    mockFetch(jsonResponse(data), jsonResponse(data))
    const w = mountView()
    await flushPromises()
    const toggle = w.get('[data-testid="crew-past-toggle"]')
    await toggle.trigger('click')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    await w.get('[data-testid="crew-refresh"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="crew-past-toggle"]').attributes('aria-expanded')).toBe('true')
    expect((w.get('#crew-past-days').element as HTMLElement).style.display).not.toBe('none')
  })

  it('terminada con range.to ≥ hoy: desplegado y sin días vacíos como actuales', async () => {
    mockFetch(
      jsonResponse(
        portal({
          mode: 'finished',
          today: '2026-11-26',
          range: { from: '2026-11-20', to: '2026-11-27' },
          days: [
            { date: '2026-11-24', is_today: false, activities: [act({ uuid: 'p2' })] },
            { date: '2026-11-25', is_today: false, activities: [] },
            { date: '2026-11-26', is_today: true, activities: [] },
            { date: '2026-11-27', is_today: false, activities: [] },
          ],
        })
      )
    )
    const w = mountView()
    await flushPromises()
    const toggle = w.get('[data-testid="crew-past-toggle"]')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    expect(w.findAll('[data-testid="crew-day"]:not([data-past])')).toHaveLength(0)
    expect(w.find('[data-testid="crew-day-empty"]').exists()).toBe(false)
    // Dentro del rango: el día pasado sí enlaza a su vista.
    expect(w.get('#crew-past-days').find('[data-testid="crew-view-day"]').exists()).toBe(true)
  })

  it('gira terminada: los días pasados del rango se ven desplegados con su badge', async () => {
    mockFetch(
      jsonResponse(
        portal({
          mode: 'finished',
          today: '2026-12-02',
          range: { from: '2026-11-24', to: '2026-11-30' },
          past_days: [
            { date: '2026-11-21', is_today: false, activities: [act({ uuid: 'p1' })] },
          ],
          days: [
            { date: '2026-11-24', is_today: false, activities: [act({ uuid: 'p2' })] },
            { date: '2026-11-25', is_today: false, activities: [] },
          ],
        })
      )
    )
    const w = mountView()
    await flushPromises()
    const toggle = w.get('[data-testid="crew-past-toggle"]')
    expect(toggle.text()).toBe('Días anteriores (2)')
    expect(toggle.attributes('aria-expanded')).toBe('true')
    const panel = w.get('#crew-past-days')
    expect((panel.element as HTMLElement).style.display).not.toBe('none')
    expect(panel.findAll('[data-testid="crew-past-badge"]')).toHaveLength(2)
    expect(w.get('[data-testid="header-pill"]').text()).toBe('Gira terminada')
    expect(panel.html()).not.toMatch(/opacity-/)
  })

  it('sin past_days (backend viejo) no hay bloque plegable', async () => {
    mockFetch(jsonResponse(portal()))
    const w = mountView()
    await flushPromises()
    expect(w.find('[data-testid="crew-past"]').exists()).toBe(false)
  })

  describe('fin de gira (AJ13-AJ15)', () => {
    // Gira 181 de dev: 3-7 dic, ventana de 7 días, hoy 6 dic → rango 6-12 dic.
    function endingPortal(today: string, over: Record<string, unknown> = {}) {
      const days = ['06', '07', '08', '09', '10', '11', '12'].map((d) => ({
        date: `2026-12-${d}`,
        is_today: `2026-12-${d}` === today,
        activities:
          d === '06'
            ? [act({ uuid: 'show6', start_local: '2026-12-06T21:00:00+01:00' })]
            : d === '09'
              ? [act({ uuid: 'late9', start_local: '2026-12-09T10:00:00+01:00' })]
              : [],
      }))
      return portal({
        tour: { ...portal().tour, start_date: '2026-12-03', end_date: '2026-12-07' },
        today,
        mode: 'live',
        range: { from: '2026-12-06', to: '2026-12-12' },
        days: days.filter((d) => d.date >= today),
        ...over,
      })
    }

    it('live: pinta 6 y 7, no los vacíos de después; el 9 con actividades sí', async () => {
      mockFetch(jsonResponse(endingPortal('2026-12-06')))
      const w = mountView()
      await flushPromises()
      const sections = w.findAll('[data-testid="crew-day"]:not([data-past])')
      expect(sections).toHaveLength(3)
      expect(sections.map((s) => s.get('h3').text())).toEqual([
        expect.stringContaining('6 de diciembre'),
        expect.stringContaining('7 de diciembre'),
        expect.stringContaining('9 de diciembre'),
      ])
      // Solo el último día lleva la pill, aunque esté vacío.
      expect(sections[1].get('[data-testid="crew-tour-end"]').text()).toBe('Fin de gira')
      expect(sections[1].find('[data-testid="crew-day-empty"]').exists()).toBe(true)
      expect(w.findAll('[data-testid="crew-tour-end"]')).toHaveLength(1)
      // La víspera del final: sin despedida.
      expect(w.find('[data-testid="crew-farewell"]').exists()).toBe(false)
    })

    it('despedida desde el último día (7) y después (9), antes de Documentos', async () => {
      for (const today of ['2026-12-07', '2026-12-09']) {
        mockFetch(jsonResponse(endingPortal(today)))
        const w = mountView()
        await flushPromises()
        const farewell = w.get('[data-testid="crew-farewell"]')
        expect(farewell.text()).toContain('Fin de gira')
        expect(farewell.text()).toContain(es.crewPortal.farewell.body)
        expect(farewell.get('span[aria-hidden="true"]').text()).toBe('👋')
        const html = w.html()
        expect(html.indexOf('data-testid="crew-farewell"')).toBeLessThan(
          html.indexOf('data-testid="crew-documents"')
        )
        w.unmount()
      }
    })

    it('la pill de fin también en los días anteriores', async () => {
      mockFetch(
        jsonResponse(
          endingPortal('2026-12-09', {
            past_days: [
              {
                date: '2026-12-07',
                is_today: false,
                activities: [act({ uuid: 'end7', start_local: '2026-12-07T21:00:00+01:00' })],
              },
            ],
          })
        )
      )
      const w = mountView()
      await flushPromises()
      const past = w.get('#crew-past-days')
      expect(past.get('[data-testid="crew-tour-end"]').text()).toBe('Fin de gira')
    })

    it('upcoming: nunca la despedida', async () => {
      mockFetch(
        jsonResponse(
          portal({
            mode: 'upcoming',
            today: '2026-11-15',
            range: { from: '2026-11-20', to: '2026-11-26' },
            days: [{ date: '2026-11-20', is_today: false, activities: [act()] }],
          })
        )
      )
      const w = mountView()
      await flushPromises()
      expect(w.find('[data-testid="crew-farewell"]').exists()).toBe(false)
    })
  })

  describe('enlace de Wallet (plantillas v2, §4.1)', () => {
    it('con ?wallet=soon avisa de que el pase llegará pronto y se puede cerrar', async () => {
      routeQuery.current = { wallet: 'soon' }
      mockFetch(jsonResponse(portal()))
      const w = mountView()
      await flushPromises()
      const notice = w.get('[data-testid="crew-wallet-soon"]')
      expect(notice.text()).toContain(
        'El pase de Wallet estará disponible muy pronto. Mientras, aquí tienes tu agenda.'
      )
      await w.get('[data-testid="crew-wallet-soon-close"]').trigger('click')
      expect(w.find('[data-testid="crew-wallet-soon"]').exists()).toBe(false)
    })

    it('sin ?wallet no hay aviso', async () => {
      mockFetch(jsonResponse(portal()))
      const w = mountView()
      await flushPromises()
      expect(w.find('[data-testid="crew-wallet-soon"]').exists()).toBe(false)
    })
  })
})
