import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import PricingSection from './pricing-section.vue'

const plansResponse = (starter: string, premium: string, currency = 'EUR') => ({
  count: 3,
  results: [
    { uuid: 's', code: 'starter', name: 'Starter', price: starter, currency },
    { uuid: 'p', code: 'premium', name: 'Premium', price: premium, currency },
    { uuid: 'c', code: 'custom', name: 'Custom', price: '0.00', currency },
  ],
})

const mountPricing = () =>
  mount(PricingSection, { global: { plugins: [i18n], stubs: { RouterLink: true } } })

describe('landing pricing', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    i18n.global.locale.value = 'es'
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('muestra los precios del catálogo público en lugar de los fijos', async () => {
    const fetchMock = vi.fn().mockResolvedValue(jsonResponse(plansResponse('179.00', '300.00')))
    vi.stubGlobal('fetch', fetchMock)
    const wrapper = mountPricing()
    await flushPromises()
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0][0])).toContain('/subscriptions/plans/')
    const text = wrapper.text().replace(/\u00a0/g, ' ')
    expect(text).toContain('179 €')
    expect(text).toContain('300 €')
    expect(text).not.toContain('179€')
  })

  it('con decimales y otra moneda formatea sin mostrar el código suelto', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse(plansResponse('179.50', '300.00', 'USD')))
    )
    const wrapper = mountPricing()
    await flushPromises()
    const text = wrapper.text().replace(/\u00a0/g, ' ')
    expect(text).toContain('179,50 US$')
    expect(text).not.toMatch(/\bUSD\b/)
  })

  it('si la API falla mantiene los precios fijos', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')))
    const wrapper = mountPricing()
    await flushPromises()
    const text = wrapper.text()
    expect(text).toContain('179€')
    expect(text).toContain('300€')
  })
})
