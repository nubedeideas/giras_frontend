import { afterEach, describe, expect, it } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import i18n from '@/i18n'
import es from '@/i18n/es'
import { jsonResponse, mockFetch } from '@/test/http'
import { useCtaSource } from '@/composables/useCtaSource'
import CtaSection from './cta-section.vue'

describe('landing cta-section', () => {
  afterEach(() => {
    useCtaSource().lastSource.value = null
  })

  it('envía el lead con el último botón pulsado como cta_source', async () => {
    i18n.global.locale.value = 'es'
    window.dataLayer = []
    useCtaSource().setCtaSource('pricing_premium')
    const fetchMock = mockFetch(jsonResponse({ success: true }, 201))
    const wrapper = mount(CtaSection, { global: { plugins: [i18n] } })
    const input = wrapper.get('input[type="email"]')
    ;(input.element as HTMLInputElement).value = 'Tm@Banda.es'
    await input.trigger('input')
    await wrapper.get('form').trigger('submit')
    await flushPromises()

    const body = JSON.parse(String(fetchMock.mock.calls[0][1]?.body))
    expect(body.email).toBe('tm@banda.es')
    expect(body.cta_source).toBe('pricing_premium')
    expect(wrapper.text()).toContain(es.landing.cta.successTitle)
    expect(window.dataLayer).toEqual([
      { event: 'generate_lead', lead_source: 'pricing_premium', page_path: '/' },
    ])
  })

  it('muestra el error de email que devuelve la API', async () => {
    window.dataLayer = []
    const error = { message: 'x', status_code: 400, details: { email: ['Dominio no válido.'] } }
    mockFetch(jsonResponse({ success: false, error }, 400))
    const wrapper = mount(CtaSection, { global: { plugins: [i18n] } })
    const input = wrapper.get('input[type="email"]')
    ;(input.element as HTMLInputElement).value = 'tm@banda.es'
    await input.trigger('input')
    await wrapper.get('form').trigger('submit')
    await flushPromises()
    expect(wrapper.text()).toContain('Dominio no válido.')
    expect(window.dataLayer).toEqual([])
  })
})
