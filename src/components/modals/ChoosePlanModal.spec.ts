import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import ChoosePlanModal from './ChoosePlanModal.vue'

const PLAN = {
  uuid: 'p1',
  code: 'basic',
  name: 'Básico',
  description: 'Para empezar',
  price: '49',
  currency: 'EUR',
  notification_limit: 200,
  is_unlimited_notifications: false,
  max_shows: 10,
  is_unlimited_shows: false,
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  vi.unstubAllGlobals()
})

function mountModal() {
  return mount(ChoosePlanModal, {
    props: { show: true, tourUuid: 'tour-1', currentPlanCode: null },
    global: { plugins: [i18n] },
  })
}

describe('ChoosePlanModal', () => {
  it('la X cierra mientras carga los planes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(() => new Promise<Response>(() => {}))
    )
    const w = mountModal()
    await w.vm.$nextTick()
    const close = w.get('[data-test="choose-plan-close"]')
    expect(close.attributes('aria-label')).toBe('Cerrar')
    await close.trigger('click')
    expect(w.emitted('close')).toHaveLength(1)
  })

  it('la X cierra desde la lista de planes', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () => jsonResponse([PLAN]))
    )
    const w = mountModal()
    await flushPromises()
    expect(w.text()).toContain('Básico')
    await w.get('[data-test="choose-plan-close"]').trigger('click')
    expect(w.emitted('close')).toHaveLength(1)
  })

  it('precio formateado con su moneda, sin el código crudo', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () =>
        jsonResponse([{ ...PLAN, price: '179.00' }, { ...PLAN, uuid: 'p2', code: 'premium', price: '350.00', currency: 'USD' }])
      )
    )
    const w = mountModal()
    await flushPromises()
    const prices = w.findAll('[data-test="plan-price"]').map((p) => p.text().replace(/\s/g, ' '))
    expect(prices[0]).toBe('179,00 €')
    expect(prices[1]).not.toContain('USD')
    expect(prices[1]).toContain('350,00')
  })

  it('payment_required: el enlace se envía por email (no por WhatsApp)', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input) =>
        String(input).includes('change-plan')
          ? jsonResponse({ status: 'payment_required', payment_url: 'https://checkout.stripe.com/x', subscription: {} })
          : jsonResponse([PLAN])
      )
    )
    const w = mountModal()
    await flushPromises()
    await w.get('button.w-full').trigger('click')
    await flushPromises()
    const text = w.get('[data-test="payment-link-sent"]').text()
    expect(text).toBe('Te hemos enviado el enlace de pago por email. También puedes pagar ahora:')
    expect(text).not.toContain('WhatsApp')
    expect(w.get('a').attributes('href')).toBe('https://checkout.stripe.com/x')
  })

  it('502 de change-plan: mensaje conocido traducido y el resto, genérico', async () => {
    let error = 'El pago no está disponible ahora mismo. Contacta con soporte.'
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input) =>
        String(input).includes('change-plan') ? jsonResponse({ error }, 502) : jsonResponse([PLAN])
      )
    )
    i18n.global.locale.value = 'en'
    const w = mountModal()
    await flushPromises()
    await w.get('button.w-full').trigger('click')
    await flushPromises()
    expect(w.text()).toContain('Payment is not available right now. Contact support.')
    error = 'Cobry: timeout interno'
    await w.get('button.w-full').trigger('click')
    await flushPromises()
    expect(w.text()).toContain('The payment link could not be created.')
    expect(w.text()).not.toContain('timeout interno')
  })
})
