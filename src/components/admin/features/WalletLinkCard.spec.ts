import { beforeEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { stubFetch, wrappedError } from '@/test/reminders'
import WalletLinkCard from './WalletLinkCard.vue'

// Tarjeta «Enlace de Wallet» del Super Admin (plantillas v2, §4.5): GET/PATCH /api/admin/wallet-link/.

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

function setting(over: Record<string, unknown> = {}) {
  return { mode: 'agenda', updated_at: null, pass_available: false, ...over }
}

async function mountCard() {
  const w = mount(WalletLinkCard, { global: { plugins: [i18n] } })
  await flushPromises()
  return w
}

function radio(w: Awaited<ReturnType<typeof mountCard>>, mode: string) {
  return w.get(`[data-testid="wallet-mode-${mode}"] input`)
}

describe('WalletLinkCard', () => {
  it('pinta los tres modos con el actual marcado y «pass» deshabilitado sin pases', async () => {
    stubFetch(() => jsonResponse(setting()))
    const w = await mountCard()
    expect(w.text()).toContain('Enlace de Wallet')
    expect(w.get('[data-testid="wallet-mode-agenda"]').text()).toBe('Abrir la agenda del crew')
    expect(w.get('[data-testid="wallet-mode-placeholder"]').text()).toBe('Página «Muy pronto»')
    expect((radio(w, 'agenda').element as HTMLInputElement).checked).toBe(true)
    expect(radio(w, 'pass').attributes('disabled')).toBeDefined()
    expect(w.get('[data-testid="wallet-pass-unavailable"]').text()).toBe(
      'Disponible cuando haya pases de Wallet'
    )
    // Sin cambios, Guardar deshabilitado.
    expect(w.get('[data-testid="wallet-link-save"]').attributes('disabled')).toBeDefined()
  })

  it('con pass_available, «pass» se puede elegir', async () => {
    stubFetch(() => jsonResponse(setting({ pass_available: true })))
    const w = await mountCard()
    expect(radio(w, 'pass').attributes('disabled')).toBeUndefined()
  })

  it('guardar: PATCH {mode} y «Guardado»', async () => {
    const fn = stubFetch((_url, init) =>
      init?.method === 'PATCH'
        ? jsonResponse(setting({ mode: 'placeholder', updated_at: '2026-12-11T10:00:00Z' }))
        : jsonResponse(setting())
    )
    const w = await mountCard()
    await radio(w, 'placeholder').trigger('change')
    await w.get('[data-testid="wallet-link-save"]').trigger('click')
    await flushPromises()
    const patch = fn.mock.calls.find(([, init]) => init?.method === 'PATCH')
    expect(String(patch?.[0])).toBe('http://api.test/api/admin/wallet-link/')
    expect(JSON.parse(String(patch?.[1]?.body))).toEqual({ mode: 'placeholder' })
    expect(w.get('[data-testid="wallet-link-saved"]').text()).toBe('Guardado')
    expect((radio(w, 'placeholder').element as HTMLInputElement).checked).toBe(true)
  })

  it('400 wallet_pass_unavailable: texto propio, nunca el código', async () => {
    stubFetch((_url, init) =>
      init?.method === 'PATCH'
        ? wrappedError(400, 'wallet_pass_unavailable', 'mode', 'Wallet passes are disabled')
        : jsonResponse(setting({ pass_available: true }))
    )
    const w = await mountCard()
    await radio(w, 'pass').trigger('change')
    await w.get('[data-testid="wallet-link-save"]').trigger('click')
    await flushPromises()
    const err = w.get('[data-testid="wallet-link-error"]').text()
    expect(err).toBe('Disponible cuando haya pases de Wallet')
    expect(err).not.toContain('wallet_pass_unavailable')
  })

  it('otro error al guardar: «No se ha podido guardar»', async () => {
    stubFetch((_url, init) =>
      init?.method === 'PATCH'
        ? jsonResponse({ detail: 'x' }, 500)
        : jsonResponse(setting())
    )
    const w = await mountCard()
    await radio(w, 'placeholder').trigger('change')
    await w.get('[data-testid="wallet-link-save"]').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="wallet-link-error"]').text()).toBe('No se ha podido guardar')
  })

  it('error de carga con Reintentar', async () => {
    let calls = 0
    stubFetch(() => {
      calls++
      return calls === 1 ? jsonResponse({ detail: 'x' }, 500) : jsonResponse(setting())
    })
    const w = await mountCard()
    expect(w.text()).toContain('No se ha podido cargar el ajuste del enlace de Wallet')
    await w.get('button').trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="wallet-mode-agenda"]').exists()).toBe(true)
  })
})
