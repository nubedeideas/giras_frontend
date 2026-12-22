import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { RouterLinkStub, flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { useCtaSource } from '@/composables/useCtaSource'
import PricingSection from './pricing-section.vue'

const plansResponse = (starter: string, premium: string, currency = 'EUR', custom = '0.00') => ({
  count: 3,
  results: [
    { uuid: 's', code: 'starter', name: 'Starter', price: starter, currency },
    { uuid: 'p', code: 'premium', name: 'Premium', price: premium, currency },
    { uuid: 'c', code: 'custom', name: 'Custom', price: custom, currency },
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
  })

  it('adopta el precio vivo en EUR, con decimales si los tiene', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse(plansResponse('179.50', '320.00')))
    )
    const wrapper = mountPricing()
    await flushPromises()
    const text = wrapper.text().replace(/\u00a0/g, ' ')
    expect(text).toContain('179,50 €')
    expect(text).toContain('320 €')
  })

  it('un catálogo en otra moneda no se pinta: quedan los fijos en EUR (nunca USD)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse(plansResponse('199.00', '350.00', 'USD')))
    )
    const wrapper = mountPricing()
    await flushPromises()
    const text = wrapper.text().replace(/\u00a0/g, ' ')
    expect(text).toContain('179 €')
    expect(text).toContain('300 €')
    expect(text).not.toMatch(/US\$|\bUSD\b|\$/)
    expect(text).not.toContain('199')
  })

  it('si la API falla mantiene los precios fijos', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')))
    const wrapper = mountPricing()
    await flushPromises()
    const text = wrapper.text().replace(/\u00a0/g, ' ')
    expect(text).toContain('179 €')
    expect(text).toContain('300 €')
  })
})

describe('botones de precios (F7)', () => {
  beforeEach(() => {
    setActivePinia(createPinia())
    i18n.global.locale.value = 'es'
    useCtaSource().lastSource.value = null
  })
  afterEach(() => {
    vi.restoreAllMocks()
  })

  const mountWithLinks = () =>
    mount(PricingSection, { global: { plugins: [i18n], stubs: { RouterLink: RouterLinkStub } } })

  function linkTo(w: ReturnType<typeof mountWithLinks>, id: string) {
    const link = w.findAllComponents(RouterLinkStub).find((l) => l.attributes('data-test') === `pricing-cta-${id}`)
    return link?.props('to')
  }

  it('Starter y Premium van a /login?plan=…; Custom a 0 al formulario', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(jsonResponse(plansResponse('179.00', '300.00'))))
    const w = mountWithLinks()
    await flushPromises()
    expect(linkTo(w, 'starter')).toEqual({ path: '/login', query: { plan: 'starter' } })
    expect(linkTo(w, 'premium')).toEqual({ path: '/login', query: { plan: 'premium' } })
    expect(linkTo(w, 'custom')).toBeUndefined()
    const custom = w.get('[data-test="pricing-cta-custom"]')
    expect(custom.attributes('href')).toBe('#cta')
    expect(custom.text()).toBe('Consultar')
    expect(w.text()).toContain('A Medida')
    await custom.trigger('click')
    expect(useCtaSource().lastSource.value).toBe('pricing_custom')
  })

  it('sin catálogo, Custom sigue llevando al formulario y Starter/Premium al login', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('down')))
    const w = mountWithLinks()
    await flushPromises()
    expect(linkTo(w, 'premium')).toEqual({ path: '/login', query: { plan: 'premium' } })
    expect(w.get('[data-test="pricing-cta-custom"]').attributes('href')).toBe('#cta')
  })

  it('Custom con precio en el catálogo no se pinta: «A Medida» y formulario', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(jsonResponse(plansResponse('179.00', '300.00', 'EUR', '1200.00')))
    )
    const w = mountWithLinks()
    await flushPromises()
    expect(linkTo(w, 'custom')).toBeUndefined()
    expect(w.get('[data-test="pricing-cta-custom"]').attributes('href')).toBe('#cta')
    const text = w.text().replace(/\u00a0/g, ' ')
    expect(text).not.toContain('1200')
    expect(text).toContain('A Medida')
    expect(text).toContain('Consultar')
  })
})
