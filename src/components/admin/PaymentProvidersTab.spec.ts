import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { SECRET_VALUES, providerList, providerView } from '@/test/paymentProviders'
import type { ProviderList } from '@/composables/useAdminPaymentProviders'
import PaymentProvidersTab from './PaymentProvidersTab.vue'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  vi.unstubAllGlobals()
})

/** Mock por URL: la lista y lo que pidan las tarjetas. */
function routeFetch(list: () => Response) {
  const fn = vi.fn<typeof fetch>(async (input) => {
    const url = String(input)
    if (url.endsWith('/admin/payment-providers/')) return list()
    return jsonResponse({}, 404)
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

async function mountTab() {
  const w = mount(PaymentProvidersTab, { global: { plugins: [i18n] } })
  await flushPromises()
  return w
}

describe('PaymentProvidersTab', () => {
  it('tres tarjetas, nota de configuración por defecto y ningún secreto en el DOM', async () => {
    routeFetch(() => jsonResponse(providerList()))
    const w = await mountTab()
    expect(w.find('[data-test="provider-card-cobry"]').exists()).toBe(true)
    expect(w.find('[data-test="provider-card-stripe"]').exists()).toBe(true)
    expect(w.find('[data-test="provider-card-viva_wallet"]').exists()).toBe(true)
    expect(w.find('[data-test="providers-default-source"]').exists()).toBe(true)
    // Cobry activo en modo real: sin banner de prueba.
    expect(w.find('[data-test="providers-test-banner"]').exists()).toBe(false)
    const html = w.html()
    for (const secret of SECRET_VALUES) expect(html).not.toContain(secret)
  })

  it('banner cuando el procesador activo está en modo prueba', async () => {
    const list: ProviderList = {
      active_provider: 'stripe',
      active_source: 'db',
      providers: [
        providerView('cobry'),
        providerView('stripe', { is_active: true, mode: 'test' }),
        providerView('viva_wallet'),
      ],
    }
    routeFetch(() => jsonResponse(list))
    const w = await mountTab()
    expect(w.get('[data-test="providers-test-banner"]').text()).toContain(
      'El procesador activo (Stripe) está en modo prueba'
    )
    expect(w.find('[data-test="providers-default-source"]').exists()).toBe(false)
  })

  it('error de carga con «Reintentar»', async () => {
    let fail = true
    const fn = routeFetch(() =>
      fail ? jsonResponse({ detail: 'x' }, 500) : jsonResponse(providerList())
    )
    const w = await mountTab()
    expect(w.find('[data-testid="admin-state-error"]').exists()).toBe(true)
    fail = false
    await w.get('[data-testid="admin-state-retry"]').trigger('click')
    await flushPromises()
    expect(fn).toHaveBeenCalledTimes(2)
    expect(w.findAll('[data-test^="provider-card-"]')).toHaveLength(3)
  })
})
