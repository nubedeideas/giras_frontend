import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse, mockFetch, callAt } from '@/test/http'
import { codedError, providerList, providerView } from '@/test/paymentProviders'
import type { ProviderView } from '@/composables/useAdminPaymentProviders'
import PaymentProviderCard from './PaymentProviderCard.vue'

const copyText = vi.fn(async (v: string | Promise<string>) => String(await v))
vi.mock('@/utils/clipboard', () => ({ copyText: (v: string) => copyText(v) }))

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  copyText.mockClear()
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

function mountCard(provider: ProviderView) {
  return mount(PaymentProviderCard, { props: { provider }, global: { plugins: [i18n] } })
}

describe('PaymentProviderCard', () => {
  it('PATCH solo con los campos cambiados; los secretos sin tocar no se envían', async () => {
    const view = providerView('viva_wallet')
    const fn = mockFetch(jsonResponse(view))
    const w = mountCard(view)
    expect(w.get('[data-test="provider-save"]').attributes('disabled')).toBeDefined()

    await w.get('[data-test="setting-source_code"]').setValue('5678')
    const apiKey = w.get('[data-test="secret-api_key"]')
    await apiKey.get('[data-test="secret-change"]').trigger('click')
    await apiKey.get('[data-test="secret-input"]').setValue('nueva-api-key')
    await w.get('[data-test="provider-mode-live"]').trigger('click')
    await w.get('form').trigger('submit')
    await flushPromises()

    const body = JSON.parse(callAt(fn, 0).init.body as string)
    expect(callAt(fn, 0).init.method).toBe('PATCH')
    expect(body).toEqual({
      mode: 'live',
      settings: { source_code: '5678' },
      secrets: { api_key: 'nueva-api-key' },
    })
    expect(w.emitted('changed')?.[0]).toEqual([view])
  })

  it('vaciar un parámetro lo borra con null; «Quitar» un secreto manda null', async () => {
    const view = providerView('stripe')
    const fn = mockFetch(jsonResponse(view))
    const w = mountCard(view)
    await w.get('[data-test="setting-publishable_key"]').setValue('  ')
    await w.get('[data-test="secret-secret_key"]').get('[data-test="secret-remove"]').trigger('click')
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(JSON.parse(callAt(fn, 0).init.body as string)).toEqual({
      settings: { publishable_key: null },
      secrets: { secret_key: null },
    })
  })

  it('cambiar el modo del procesador activo pide confirmación', async () => {
    const view = providerView('stripe', { is_active: true })
    const fn = mockFetch(jsonResponse({ ...view, mode: 'live' }))
    const w = mountCard(view)
    await w.get('[data-test="provider-mode-live"]').trigger('click')
    await w.get('form').trigger('submit')
    expect(fn).not.toHaveBeenCalled()
    expect(w.text()).toContain('Vas a cambiar el modo del procesador activo')
    await w.get('[data-test="confirm-ok"]').trigger('click')
    await flushPromises()
    expect(JSON.parse(callAt(fn, 0).init.body as string)).toEqual({ mode: 'live' })
  })

  it('activar pide confirmación (texto de modo real si live) y emite la lista', async () => {
    const list = providerList({ active_provider: 'stripe', active_source: 'db' })
    const fn = mockFetch(jsonResponse(list))
    const w = mountCard(providerView('stripe', { mode: 'live' }))
    const sw = w.get('[data-test="provider-activate"]')
    expect(sw.attributes('role')).toBe('switch')
    expect(sw.attributes('aria-checked')).toBe('false')
    await sw.trigger('click')
    expect(fn).not.toHaveBeenCalled()
    expect(w.get('[data-test="confirm-live"]').text()).toBe(
      'Modo real: los clientes pagarán de verdad con Stripe'
    )
    await w.get('[data-test="confirm-ok"]').trigger('click')
    await flushPromises()
    expect(callAt(fn, 0).url).toBe('http://api.test/api/admin/payment-providers/stripe/activate/')
    expect(w.emitted('changed')?.[0]).toEqual([list])
  })

  it('el activo tiene el interruptor deshabilitado con la explicación', () => {
    const w = mountCard(providerView('cobry', { is_active: true }))
    const sw = w.get('[data-test="provider-activate"]')
    expect(sw.attributes('disabled')).toBeDefined()
    expect(sw.attributes('aria-checked')).toBe('true')
    expect(sw.attributes('title')).toBe('Para desactivarlo, activa otro procesador')
  })

  it.each([
    ['provider_not_tested', {}, 'Prueba la conexión antes de activarlo'],
    [
      'provider_not_configured',
      { missing: ['webhook_secret'] },
      'Faltan datos: Signing secret del webhook',
    ],
  ])('error %s traducido, nunca el código', async (code, extra, expected) => {
    mockFetch(jsonResponse(codedError(code, extra), 400))
    const w = mountCard(providerView('stripe'))
    await w.get('[data-test="provider-activate"]').trigger('click')
    await w.get('[data-test="confirm-ok"]').trigger('click')
    await flushPromises()
    const error = w.get('[data-test="provider-activate-error"]').text()
    expect(error).toBe(expected)
    expect(w.text()).not.toContain(code)
  })

  it('«Probar conexión» pinta el resultado con la vista nueva', async () => {
    const tested = providerView('stripe', {
      last_test_ok: true,
      last_test_message: 'Conexión correcta con Stripe (modo prueba)',
      last_tested_at: '2026-12-02T10:00:00Z',
    })
    const fn = mockFetch(
      jsonResponse({ ok: true, message: tested.last_test_message, checked_at: '2026-12-02T10:00:00Z', provider: tested })
    )
    const w = mountCard(providerView('stripe'))
    expect(w.get('[data-test="provider-test-result"]').text()).toBe('Sin probar')
    await w.get('[data-test="provider-test"]').trigger('click')
    await flushPromises()
    expect(callAt(fn, 0).url).toBe('http://api.test/api/admin/payment-providers/stripe/test/')
    const emitted = w.emitted('changed')?.[0]?.[0] as ProviderView
    expect(emitted).toEqual(tested)
    await w.setProps({ provider: emitted })
    expect(w.get('[data-test="provider-test-result"]').text()).toBe('Conexión correcta')
    expect(w.get('[data-test="provider-test-message"]').text()).toBe(
      'Conexión correcta con Stripe (modo prueba)'
    )
  })

  it('Cobry: sin botón de prueba, con la explicación', () => {
    const w = mountCard(providerView('cobry'))
    expect(w.find('[data-test="provider-test"]').exists()).toBe(false)
    expect(w.find('[data-test="provider-test-unavailable"]').exists()).toBe(true)
    expect(w.find('[data-test="provider-mode-test"]').exists()).toBe(false)
  })

  it('copiar la URL del webhook y las de retorno de Viva', async () => {
    vi.useFakeTimers()
    const view = providerView('viva_wallet')
    const w = mountCard(view)
    await w.get('[data-test="copy-webhook"]').trigger('click')
    await flushPromises()
    expect(copyText).toHaveBeenCalledWith(view.webhook_url)
    expect(w.get('[data-test="copy-webhook"]').text()).toBe('Copiado')
    vi.advanceTimersByTime(2000)
    await flushPromises()
    expect(w.get('[data-test="copy-webhook"]').text()).toBe('Copiar')
    await w.get('[data-test="copy-success"]').trigger('click')
    expect(copyText).toHaveBeenLastCalledWith(view.return_urls?.success)
    expect(w.text()).toContain('Configúralas en la Payment Source 1234 de Viva')
    expect(w.text()).toContain('Transaction Reversal Created')
  })

  it('aviso de secretos ilegibles', () => {
    const w = mountCard(providerView('stripe', { secrets_unreadable: true }))
    expect(w.get('[data-test="provider-secrets-unreadable"]').text()).toContain(
      'No se pueden leer los secretos guardados'
    )
  })

  it('activar con un secreto a medio escribir no lo envía después', async () => {
    const view = providerView('stripe')
    const list = providerList({ active_provider: 'stripe', active_source: 'db' })
    const fn = mockFetch(jsonResponse(list))
    const w = mountCard(view)
    const secret = w.get('[data-test="secret-webhook_secret"]')
    await secret.get('[data-test="secret-change"]').trigger('click')
    await secret.get('[data-test="secret-input"]').setValue('whsec_a_medias')
    expect(w.get('[data-test="provider-save"]').attributes('disabled')).toBeUndefined()

    await w.get('[data-test="provider-activate"]').trigger('click')
    await w.get('[data-test="confirm-ok"]').trigger('click')
    await flushPromises()
    expect(fn).toHaveBeenCalledTimes(1)
    // El padre sustituye la vista con la de la lista devuelta.
    await w.setProps({ provider: { ...list.providers[1], is_active: true } })
    expect(w.find('[data-test="secret-input"]').exists()).toBe(false)
    expect(w.get('[data-test="provider-save"]').attributes('disabled')).toBeDefined()
    await w.get('form').trigger('submit')
    await flushPromises()
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('last_test_message: textos conocidos traducidos; desconocidos, genérico', async () => {
    const known = providerView('viva_wallet', {
      last_test_ok: false,
      last_test_message: 'Viva Wallet (modo demo) rechaza el Merchant ID o la API Key',
    })
    i18n.global.locale.value = 'en'
    const w = mountCard(known)
    expect(w.get('[data-test="provider-test-message"]').text()).toBe(
      'Viva Wallet (demo mode) rejects the Merchant ID or API key'
    )
    i18n.global.locale.value = 'es'
    await w.setProps({
      provider: providerView('stripe', {
        last_test_ok: false,
        last_test_message: 'Invalid API Key provided: sk_test_****',
      }),
    })
    expect(w.get('[data-test="provider-test-message"]').text()).toBe('Error de conexión')
    expect(w.text()).not.toContain('Invalid API Key')
  })
})
