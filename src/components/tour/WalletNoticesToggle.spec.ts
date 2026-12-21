import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import WalletNoticesToggle from './WalletNoticesToggle.vue'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function stubPatch(respond: (body: Record<string, unknown>) => Response | Promise<Response>) {
  const fn = vi.fn<typeof fetch>(async (_input, init) => respond(JSON.parse(String(init?.body))))
  vi.stubGlobal('fetch', fn)
  return fn
}

function mountToggle(props: Partial<{ tourUuid: string; enabled: boolean; available: boolean }> = {}) {
  return mount(WalletNoticesToggle, {
    props: { tourUuid: 'T1', enabled: false, available: true, ...props },
    global: { plugins: [i18n] },
  })
}

const toggle = (w: ReturnType<typeof mountToggle>) => w.get('[data-testid="wallet-notices-toggle"]')

describe('WalletNoticesToggle', () => {
  it('aria-checked refleja enabled y explica el espejo y Android', () => {
    vi.stubGlobal('fetch', vi.fn())
    expect(toggle(mountToggle({ enabled: true })).attributes('aria-checked')).toBe('true')
    const w = mountToggle({ enabled: false })
    expect(toggle(w).attributes('aria-checked')).toBe('false')
    expect(w.text()).toContain('No sustituye al WhatsApp ni gasta cupo.')
    expect(w.text()).toContain('En Android solo suenan los avisos importantes')
  })

  it('clic → PATCH {wallet_notices_enabled: true} y emite update:enabled', async () => {
    const fn = stubPatch((body) =>
      jsonResponse({ uuid: 'T1', wallet_notices_enabled: body.wallet_notices_enabled })
    )
    const w = mountToggle()
    await toggle(w).trigger('click')
    expect(toggle(w).attributes('aria-checked')).toBe('true')
    await flushPromises()
    const [url, init] = fn.mock.calls[0]
    expect(String(url)).toBe('http://api.test/api/tours/T1/')
    expect(init?.method).toBe('PATCH')
    expect(JSON.parse(String(init?.body))).toEqual({ wallet_notices_enabled: true })
    expect(w.emitted('update:enabled')).toEqual([[true]])
  })

  it('400 wallet_passes_disabled: revierte, texto propio, emite unavailable y sin el código', async () => {
    stubPatch(() =>
      jsonResponse(
        {
          success: false,
          error: {
            message: 'Invalid input.',
            status_code: 400,
            details: { wallet_notices_enabled: ['wallet_passes_disabled'] },
          },
        },
        400
      )
    )
    const w = mountToggle()
    await toggle(w).trigger('click')
    await flushPromises()
    expect(toggle(w).attributes('aria-checked')).toBe('false')
    expect(w.get('[data-testid="wallet-notices-error"]').text()).toBe(
      'Los pases de Wallet no están disponibles ahora mismo.'
    )
    expect(w.emitted('unavailable')).toHaveLength(1)
    expect(w.emitted('update:enabled')).toBeUndefined()
    expect(w.text()).not.toContain('wallet_passes_disabled')
    expect(w.text()).not.toContain('Invalid input')
  })

  it('500: revierte con el texto de guardar', async () => {
    stubPatch(() => jsonResponse({ detail: 'Server Error' }, 500))
    const w = mountToggle({ enabled: true })
    await toggle(w).trigger('click')
    await flushPromises()
    expect(toggle(w).attributes('aria-checked')).toBe('true')
    expect(w.get('[data-testid="wallet-notices-error"]').text()).toBe(
      'No se ha podido guardar el ajuste de Wallet'
    )
    expect(w.emitted('unavailable')).toBeUndefined()
  })

  it('cambio de gira antes de que responda el PATCH: se descarta y no emite', async () => {
    let resolve: (r: Response) => void = () => {}
    stubPatch(() => new Promise<Response>((r) => (resolve = r)))
    const w = mountToggle()
    await toggle(w).trigger('click')
    await w.setProps({ tourUuid: 'T2', enabled: false })
    resolve(jsonResponse({ uuid: 'T1', wallet_notices_enabled: true }))
    await flushPromises()
    expect(w.emitted('update:enabled')).toBeUndefined()
    expect(w.emitted('unavailable')).toBeUndefined()
    expect(toggle(w).attributes('aria-checked')).toBe('false')
  })
})
