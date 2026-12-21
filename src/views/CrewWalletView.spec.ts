import { reactive } from 'vue'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, RouterLinkStub } from '@vue/test-utils'
import { createHead } from '@unhead/vue/client'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import CrewWalletView from './CrewWalletView.vue'

// Enlace de Wallet `/w/:token` (plantillas v2, §4.1): fetch mockeado por URL.

const TOKEN = `${'a'.repeat(32)}-1.${'b'.repeat(43)}`
const WALLET_PATH = `/api/crew/${TOKEN}/wallet/`

const route = vi.hoisted(() => ({
  current: {
    name: 'crew-wallet',
    params: {} as Record<string, string | undefined>,
    query: {} as Record<string, string | undefined>,
  },
}))
const replace = vi.hoisted(() => vi.fn(async () => undefined))
vi.mock('vue-router', () => ({
  useRoute: () => route.current,
  useRouter: () => ({ replace, resolve: () => ({ href: '/w/x' }) }),
}))

const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'
const APPLE_URL = 'https://app.giras.pro/api/wallet-passes/w/x/apple.pkpass'

function stubApi(byPath: Record<string, () => Response>) {
  const fn = vi.fn<typeof fetch>(async (input) => {
    const path = new URL(String(input)).pathname
    const handler = byPath[path]
    return handler ? handler() : jsonResponse({ detail: 'x' }, 404)
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

function mountView() {
  return mount(CrewWalletView, {
    global: { plugins: [i18n, createHead()], stubs: { RouterLink: RouterLinkStub } },
  })
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  i18n.global.locale.value = 'es'
  replace.mockClear()
  route.current = { name: 'crew-wallet', params: { token: TOKEN }, query: {} }
})

describe('CrewWalletView', () => {
  it('muestra la carga mientras pregunta el modo', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise<Response>(() => {})))
    const w = mountView()
    await flushPromises()
    expect(w.find('[data-testid="wallet-loading"]').exists()).toBe(true)
  })

  it('agenda: redirige al portal con ?wallet=soon, sin sesión', async () => {
    const fn = stubApi({ [WALLET_PATH]: () => jsonResponse({ mode: 'agenda' }) })
    mountView()
    await flushPromises()
    expect(fn).toHaveBeenCalledTimes(1)
    const init = fn.mock.calls[0][1] ?? {}
    expect(JSON.stringify(init.headers ?? {})).not.toContain('Authorization')
    expect(replace).toHaveBeenCalledWith({
      name: 'crew-portal',
      params: { token: TOKEN },
      query: { wallet: 'soon' },
    })
  })

  function expectSoon(w: ReturnType<typeof mountView>, mode: string) {
    expect(replace).not.toHaveBeenCalled()
    const page = w.get('[data-testid="wallet-soon"]')
    expect(page.attributes('data-mode')).toBe(mode)
    expect(w.find('[data-testid="wallet-pass"]').exists()).toBe(false)
    expect(w.text()).toContain('Muy pronto podrás guardar la gira en tu Wallet')
    expect(page.text()).toContain('Mientras tanto, tienes toda la agenda en tu enlace personal.')
    const link = w.getComponent(RouterLinkStub)
    expect(link.props('to')).toEqual({ name: 'crew-portal', params: { token: TOKEN } })
    expect(link.text()).toBe('Ver mi agenda')
  }

  it('placeholder: página «Muy pronto» con botón a la agenda', async () => {
    stubApi({ [WALLET_PATH]: () => jsonResponse({ mode: 'placeholder' }) })
    const w = mountView()
    await flushPromises()
    expectSoon(w, 'placeholder')
  })

  it('pass sin `pass` (backend anterior a B-2): «Muy pronto»', async () => {
    stubApi({ [WALLET_PATH]: () => jsonResponse({ mode: 'pass' }) })
    const w = mountView()
    await flushPromises()
    expectSoon(w, 'pass')
  })

  it('pass con las dos URLs a null: «Muy pronto»', async () => {
    stubApi({
      [WALLET_PATH]: () =>
        jsonResponse({ mode: 'pass', pass: { apple_url: null, google_url: null } }),
    })
    const w = mountView()
    await flushPromises()
    expectSoon(w, 'pass')
  })

  it('pass con apple_url en iPhone: el pase con el distintivo de Apple, sin sesión', async () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE_UA)
    const fn = stubApi({
      [WALLET_PATH]: () =>
        jsonResponse({ mode: 'pass', pass: { apple_url: APPLE_URL, google_url: null } }),
    })
    const w = mountView()
    await flushPromises()
    const pass = w.get('[data-testid="wallet-pass"]')
    expect(pass.attributes('data-device')).toBe('ios')
    expect(w.text()).toContain('Guarda la gira en tu Wallet')
    expect(w.find('[data-testid="wallet-soon"]').exists()).toBe(false)
    expect(w.get('[data-testid="wallet-add-apple"]').attributes('href')).toBe(APPLE_URL)
    const init = fn.mock.calls[0][1] ?? {}
    expect(JSON.stringify(init.headers ?? {})).not.toContain('Authorization')
  })

  it('respuesta obsoleta: al cambiar de token solo se pinta el nuevo', async () => {
    const TOKEN_B = `${'c'.repeat(32)}-1.${'d'.repeat(43)}`
    route.current = reactive({
      name: 'crew-wallet',
      params: { token: TOKEN } as Record<string, string | undefined>,
      query: {} as Record<string, string | undefined>,
    })
    let resolveA: (r: Response) => void = () => {}
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input) => {
        const path = new URL(String(input)).pathname
        if (path === WALLET_PATH) return new Promise<Response>((r) => (resolveA = r))
        if (path === `/api/crew/${TOKEN_B}/wallet/`) return jsonResponse({ mode: 'placeholder' })
        return jsonResponse({ detail: 'x' }, 404)
      })
    )
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE_UA)
    const w = mountView()
    await flushPromises()
    route.current.params.token = TOKEN_B
    await flushPromises()
    resolveA(jsonResponse({ mode: 'pass', pass: { apple_url: APPLE_URL, google_url: null } }))
    await flushPromises()
    expect(w.find('[data-testid="wallet-pass"]').exists()).toBe(false)
    expect(w.get('[data-testid="wallet-soon"]').attributes('data-mode')).toBe('placeholder')
    expect(w.getComponent(RouterLinkStub).props('to')).toEqual({
      name: 'crew-portal',
      params: { token: TOKEN_B },
    })
  })

  it('404: el texto de enlace no válido del portal, sin reintentar', async () => {
    stubApi({ [WALLET_PATH]: () => jsonResponse({ code: 'invalid' }, 404) })
    const w = mountView()
    await flushPromises()
    const err = w.get('[data-testid="wallet-error"]')
    expect(err.attributes('data-code')).toBe('invalid')
    expect(err.text()).toContain('Este enlace no es válido. Pide uno nuevo a tu tour manager.')
    expect(w.find('[data-testid="wallet-retry"]').exists()).toBe(false)
  })

  it('410 con su código: el texto del portal', async () => {
    stubApi({ [WALLET_PATH]: () => jsonResponse({ code: 'expired', detail: 'x' }, 410) })
    const w = mountView()
    await flushPromises()
    expect(w.get('[data-testid="wallet-error"]').text()).toContain(
      'La gira terminó y este enlace ha caducado.'
    )
  })

  it('red: Reintentar vuelve a preguntar', async () => {
    let calls = 0
    stubApi({
      [WALLET_PATH]: () => {
        calls++
        return calls === 1
          ? jsonResponse({ detail: 'x' }, 500)
          : jsonResponse({ mode: 'placeholder' })
      },
    })
    const w = mountView()
    await flushPromises()
    await w.get('[data-testid="wallet-retry"]').trigger('click')
    await flushPromises()
    expect(calls).toBe(2)
    expect(w.find('[data-testid="wallet-soon"]').exists()).toBe(true)
  })

  it('sin token (ruta de captura /w/…) no llama a la API', async () => {
    route.current = { name: 'crew-wallet-invalid', params: {}, query: {} }
    const fn = stubApi({})
    const w = mountView()
    await flushPromises()
    expect(fn).not.toHaveBeenCalled()
    expect(w.get('[data-testid="wallet-error"]').attributes('data-code')).toBe('invalid')
  })

  describe('?wallet=unavailable (descarga del pase fallida, W2/W3)', () => {
    const PASS_OK = () =>
      jsonResponse({ mode: 'pass', pass: { apple_url: APPLE_URL, google_url: null } })

    it('con el parámetro: aviso accesible y se quita de la URL', async () => {
      route.current = {
        name: 'crew-wallet',
        params: { token: TOKEN },
        query: { wallet: 'unavailable', utm: 'x' },
      }
      vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(IPHONE_UA)
      stubApi({ [WALLET_PATH]: PASS_OK })
      const w = mountView()
      await flushPromises()
      const notice = w.get('[data-testid="wallet-download-failed"]')
      expect(notice.attributes('role')).toBe('status')
      expect(notice.text()).toBe('No se ha podido añadir el pase ahora. Prueba más tarde.')
      expect(w.text()).not.toContain('unavailable')
      expect(replace).toHaveBeenCalledWith(
        expect.objectContaining({
          name: 'crew-wallet',
          params: { token: TOKEN },
          query: { utm: 'x' },
        })
      )
      // La pantalla del pase sigue debajo para reintentar
      expect(w.find('[data-testid="wallet-pass"]').exists()).toBe(true)
    })

    it('en inglés', async () => {
      i18n.global.locale.value = 'en'
      route.current = { name: 'crew-wallet', params: { token: TOKEN }, query: { wallet: 'unavailable' } }
      stubApi({ [WALLET_PATH]: () => jsonResponse({ mode: 'placeholder' }) })
      const w = mountView()
      await flushPromises()
      expect(w.get('[data-testid="wallet-download-failed"]').text()).toBe(
        "We couldn't add the pass right now. Please try again later."
      )
    })

    it('sin el parámetro (u otro valor): sin aviso y sin tocar la URL', async () => {
      route.current = { name: 'crew-wallet', params: { token: TOKEN }, query: { wallet: 'soon' } }
      stubApi({ [WALLET_PATH]: PASS_OK })
      const w = mountView()
      await flushPromises()
      expect(w.find('[data-testid="wallet-download-failed"]').exists()).toBe(false)
      expect(replace).not.toHaveBeenCalled()
    })
  })
})
