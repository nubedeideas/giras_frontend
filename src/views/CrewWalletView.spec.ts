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
  current: { name: 'crew-wallet', params: {} as Record<string, string | undefined> },
}))
const replace = vi.hoisted(() => vi.fn(async () => undefined))
vi.mock('vue-router', () => ({
  useRoute: () => route.current,
  useRouter: () => ({ replace }),
}))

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
  route.current = { name: 'crew-wallet', params: { token: TOKEN } }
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

  it.each(['placeholder', 'pass'] as const)(
    '%s: página «Muy pronto» con botón a la agenda',
    async (mode) => {
      stubApi({ [WALLET_PATH]: () => jsonResponse({ mode }) })
      const w = mountView()
      await flushPromises()
      expect(replace).not.toHaveBeenCalled()
      const page = w.get('[data-testid="wallet-soon"]')
      expect(page.attributes('data-mode')).toBe(mode)
      expect(w.text()).toContain('Muy pronto podrás guardar la gira en tu Wallet')
      expect(page.text()).toContain('Mientras tanto, tienes toda la agenda en tu enlace personal.')
      const link = w.getComponent(RouterLinkStub)
      expect(link.props('to')).toEqual({ name: 'crew-portal', params: { token: TOKEN } })
      expect(link.text()).toBe('Ver mi agenda')
    }
  )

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
    route.current = { name: 'crew-wallet-invalid', params: {} }
    const fn = stubApi({})
    const w = mountView()
    await flushPromises()
    expect(fn).not.toHaveBeenCalled()
    expect(w.get('[data-testid="wallet-error"]').attributes('data-code')).toBe('invalid')
  })
})
