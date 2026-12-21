import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createHead } from '@unhead/vue/client'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { useAuthStore } from '@/stores/auth'
import CrewAccessView from './CrewAccessView.vue'

const push = vi.hoisted(() => vi.fn())
vi.mock('vue-router', () => ({ useRouter: () => ({ push }) }))

beforeAll(() => {
  // Fechas como YYYY-MM-DD puras: la zona del runner no debe mover el día.
  vi.stubEnv('TZ', 'Pacific/Auckland')
})
afterAll(() => {
  vi.unstubAllEnvs()
})

const PATH = '/api/tours/crew-access/'
const URL_A = 'https://giras.pro/crew/aaaa-1.sig'

const active = {
  tour_name: 'Shakira Tour',
  artist_name: 'Shakira',
  start_date: '2026-12-03',
  end_date: '2026-12-06',
  crew_url: URL_A,
  state: 'active',
}
const noLink = {
  tour_name: 'Gira de invierno',
  artist_name: 'Rosalía',
  start_date: '2026-11-28',
  end_date: '2026-12-02',
  crew_url: null,
  state: 'no_link',
}

/** `fetch` mockeado por URL: crew-access y logout. */
function stubApi(handler: () => Response) {
  const fn = vi.fn<typeof fetch>(async (input) => {
    const path = new URL(String(input)).pathname
    if (path === PATH) return handler()
    if (path === '/api/auth/logout/') return jsonResponse({}, 200)
    return jsonResponse({ detail: 'x' }, 404)
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

function mountView() {
  return mount(CrewAccessView, { global: { plugins: [i18n, createHead()] } })
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  push.mockReset()
})

describe('CrewAccessView', () => {
  it('muestra el esqueleto mientras carga', () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))
    const w = mountView()
    expect(w.find('[data-testid="crew-access-loading"]').exists()).toBe(true)
    expect(w.text()).toContain('Tu acceso es con tu enlace')
  })

  it('lista los enlaces: active con href exacto, no_link con texto y sin enlace', async () => {
    const fn = stubApi(() => jsonResponse({ results: [active, noLink] }))
    const w = mountView()
    await flushPromises()
    expect(new URL(String(fn.mock.calls[0][0])).pathname).toBe(PATH)

    const items = w.findAll('[data-testid="crew-access-item"]')
    expect(items).toHaveLength(2)

    const first = items[0]
    expect(first.text()).toContain('Shakira Tour')
    expect(first.get('[data-testid="crew-access-dates"]').text()).toBe('3 – 6 dic 2026')
    const link = first.get('[data-testid="crew-access-open"]')
    expect(link.attributes('href')).toBe(URL_A)
    expect(link.attributes('target')).toBeUndefined()
    expect(link.text()).toBe('Abrir mi enlace')

    const second = items[1]
    expect(second.find('[data-testid="crew-access-open"]').exists()).toBe(false)
    expect(second.find('a').exists()).toBe(false)
    const badge = second.get('[data-testid="crew-access-no-link"]')
    expect(badge.text()).toBe('Pide tu enlace a tu tour manager')
    expect(badge.attributes('data-status')).toBe('off')
    expect(second.get('[data-testid="crew-access-dates"]').text()).toBe('28 nov – 2 dic 2026')
  })

  it('vacío: lo dice y no pinta lista', async () => {
    stubApi(() => jsonResponse({ results: [] }))
    const w = mountView()
    await flushPromises()
    expect(w.get('[data-testid="crew-access-empty"]').text()).toBe(
      'No tienes enlaces activos. Pide el tuyo a tu tour manager.'
    )
    expect(w.find('[data-testid="crew-access-list"]').exists()).toBe(false)
  })

  it('error con reintentar: el segundo intento pinta la lista', async () => {
    let calls = 0
    stubApi(() => {
      calls++
      return calls === 1 ? jsonResponse({ detail: 'boom' }, 500) : jsonResponse({ results: [active] })
    })
    const w = mountView()
    await flushPromises()
    const err = w.get('[data-testid="crew-access-error"]')
    expect(err.text()).toContain('No hemos podido cargar tus giras.')
    expect(err.text()).not.toContain('boom')
    await w.get('[data-testid="crew-access-retry"]').trigger('click')
    await flushPromises()
    expect(calls).toBe(2)
    expect(w.find('[data-testid="crew-access-error"]').exists()).toBe(false)
    expect(w.findAll('[data-testid="crew-access-item"]')).toHaveLength(1)
  })

  it('cerrar sesión llama a auth.logout y va a /login', async () => {
    stubApi(() => jsonResponse({ results: [] }))
    const w = mountView()
    await flushPromises()
    const auth = useAuthStore()
    const logout = vi.spyOn(auth, 'logout')
    await w.get('[data-testid="crew-access-logout"]').trigger('click')
    await flushPromises()
    expect(logout).toHaveBeenCalled()
    // El logout carga con import() la limpieza del dispositivo (pwa/session): en frío tarda más
    // que un flushPromises.
    await vi.waitFor(() => expect(push).toHaveBeenCalledWith('/login'))
  })

  it('en inglés', async () => {
    i18n.global.locale.value = 'en'
    stubApi(() => jsonResponse({ results: [active, noLink] }))
    const w = mountView()
    await flushPromises()
    expect(w.text()).toContain('You access the tour through your link')
    expect(w.get('[data-testid="crew-access-open"]').text()).toBe('Open my link')
    expect(w.get('[data-testid="crew-access-no-link"]').text()).toBe(
      'Ask your tour manager for your link'
    )
    expect(w.get('[data-testid="crew-access-logout"]').text()).toBe('Sign out')
  })
})
