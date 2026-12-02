import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { codedError } from '@/test/paymentProviders'
import { myCustomPlan, poolSummary } from '@/test/customPools'
import type { PoolSummary } from '@/composables/useAdminCustomPools'
import type { MyCustomPlan } from '@/composables/useSubscription'
import CustomPlanSummary from './CustomPlanSummary.vue'

function mountSummary(summary: PoolSummary | null, mine: MyCustomPlan | null) {
  return mount(CustomPlanSummary, {
    props: { summary, mine },
    global: { plugins: [i18n] },
  })
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2027-06-01T10:00:00Z'))
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('CustomPlanSummary', () => {
  it('titular: estado, cupo compartido, vencimiento y giras', () => {
    const w = mountSummary(poolSummary(), myCustomPlan())
    expect(w.get('[data-test="custom-plan-state"]').text()).toBe('Activo')
    expect(w.get('[data-test="custom-plan-usage"]').text()).toBe(
      'Cupo anual compartido: 250 de 1000'
    )
    expect(w.get('[data-test="custom-plan-valid-until"]').text()).toBe(
      'Vence el 2 de diciembre de 2027'
    )
    expect(w.get('[data-test="custom-plan-tours"]').text()).toBe(
      'Lo comparten: Gira Norte, Gira Sur'
    )
    // Fuera de la ventana de renovación: sin botón.
    expect(w.find('[data-test="custom-plan-renew"]').exists()).toBe(false)
    expect(w.find('[data-test="custom-plan-only-owner"]').exists()).toBe(false)
  })

  it('titular con renovación abierta: «Renovar» pide el enlace y lo enseña', async () => {
    vi.setSystemTime(new Date('2027-11-20T10:00:00Z'))
    const fn = vi.fn<typeof fetch>(async () =>
      jsonResponse({
        status: 'payment_required',
        billing_period: 'year',
        payment_url: 'https://pay/renew',
        pool: myCustomPlan(),
      })
    )
    vi.stubGlobal('fetch', fn)
    const w = mountSummary(poolSummary(), myCustomPlan({ renewal_available: true }))
    expect(w.get('[data-test="custom-plan-renewal-due"]').text()).toContain('Vence en 12 días')
    await w.get('[data-test="custom-plan-renew"]').trigger('click')
    await flushPromises()
    expect(String(fn.mock.calls[0][0])).toBe(
      'http://api.test/api/subscriptions/custom-plan/renew/'
    )
    expect(w.get('[data-test="custom-plan-pay"]').attributes('href')).toBe('https://pay/renew')
    expect(w.get('[data-test="custom-plan-pay"]').attributes('target')).toBe('_blank')
    expect(w.emitted('renewed')).toHaveLength(1)
  })

  it('error de renovación traducido, sin el código crudo', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () => jsonResponse(codedError('renewal_not_available', {}, 409), 409))
    )
    const w = mountSummary(null, myCustomPlan({ state: 'expired', renewal_available: true }))
    await w.get('[data-test="custom-plan-renew"]').trigger('click')
    await flushPromises()
    const error = w.get('[data-test="custom-plan-renew-error"]').text()
    expect(error).toBe('La renovación se abre 30 días antes del vencimiento')
  })

  it('no titular: aviso «solo el titular» y sin botón', () => {
    const w = mountSummary(poolSummary({ uuid: 'OTHER' }), myCustomPlan())
    expect(w.get('[data-test="custom-plan-only-owner"]').text()).toBe(
      'Solo el titular de la cuenta puede renovar el plan'
    )
    expect(w.find('[data-test="custom-plan-renew"]').exists()).toBe(false)
    expect(w.find('[data-test="custom-plan-tours"]').exists()).toBe(false)
    expect(mountSummary(poolSummary(), null).find('[data-test="custom-plan-only-owner"]').exists()).toBe(true)
  })

  it('vencido: aviso de error con la fecha', () => {
    const w = mountSummary(
      poolSummary({ state: 'expired', valid_until: '2027-05-01T12:00:00Z' }),
      null
    )
    const alert = w.get('[data-test="custom-plan-expired"]')
    expect(alert.classes()).toContain('bg-failed-bg')
    expect(alert.text()).toBe(
      'Tu plan Custom venció el 1 de mayo de 2027. Los recordatorios salen por email y por la app; no se envía ningún WhatsApp hasta que lo renueves'
    )
    expect(w.get('[data-test="custom-plan-state"]').attributes('data-status')).toBe('failed')
  })

  it('pago pendiente del titular: enlace directo', () => {
    const w = mountSummary(
      null,
      myCustomPlan({ state: 'pending_payment', pending_payment_url: 'https://pay/p' })
    )
    expect(w.find('[data-test="custom-plan-pending"]').exists()).toBe(true)
    expect(w.get('[data-test="custom-plan-pay"]').attributes('href')).toBe('https://pay/p')
  })

  it('gira Custom sin plan: aviso de cupo inactivo', () => {
    const w = mountSummary(null, null)
    expect(w.get('[data-test="custom-plan-no-pool"]').text()).toContain('no tiene cupo activo')
  })

  it('precio 0: sin botón, «te contactaremos para renovar»', () => {
    vi.setSystemTime(new Date('2027-11-20T10:00:00Z'))
    const fn = vi.fn<typeof fetch>()
    vi.stubGlobal('fetch', fn)
    const w = mountSummary(null, myCustomPlan({ price: '0.00', renewal_available: true }))
    expect(w.find('[data-test="custom-plan-renew"]').exists()).toBe(false)
    expect(w.get('[data-test="custom-plan-contact"]').text()).toBe(
      'Tu plan Custom se renueva a medida: te contactaremos para renovarlo'
    )
    expect(fn).not.toHaveBeenCalled()
  })

  it('renovación abierta pendiente de pago: «Pagar renovación» pide un enlace nuevo', async () => {
    vi.setSystemTime(new Date('2027-11-20T10:00:00Z'))
    const fn = vi.fn<typeof fetch>(async () =>
      jsonResponse({ status: 'payment_required', billing_period: 'year', payment_url: 'https://pay/new', pool: myCustomPlan() })
    )
    vi.stubGlobal('fetch', fn)
    const w = mountSummary(
      null,
      myCustomPlan({ open_renewal: 'pending_payment', pending_payment_url: 'https://pay/old' })
    )
    expect(w.find('[data-test="custom-plan-renewal-due"]').exists()).toBe(false)
    expect(w.find('[data-test="custom-plan-renewal-pending"]').exists()).toBe(true)
    const button = w.get('[data-test="custom-plan-pay-now"]')
    expect(button.text()).toBe('Pagar renovación')
    await button.trigger('click')
    await flushPromises()
    expect(String(fn.mock.calls[0][0])).toBe('http://api.test/api/subscriptions/custom-plan/renew/')
    expect(w.get('[data-test="custom-plan-pay"]').attributes('href')).toBe('https://pay/new')
  })

  it('renovación ya pagada (scheduled): «Renovado hasta» y sin aviso de vencimiento', () => {
    vi.setSystemTime(new Date('2027-11-20T10:00:00Z'))
    const w = mountSummary(null, myCustomPlan({ open_renewal: 'scheduled' }))
    expect(w.get('[data-test="custom-plan-renewed"]').text()).toBe(
      'Renovado hasta el 2 de diciembre de 2028'
    )
    expect(w.find('[data-test="custom-plan-renewal-due"]').exists()).toBe(false)
    expect(w.find('[data-test="custom-plan-renew"]').exists()).toBe(false)
  })

  it('titular sin renovación disponible: sin aviso aunque falten pocos días', () => {
    vi.setSystemTime(new Date('2027-11-20T10:00:00Z'))
    const w = mountSummary(null, myCustomPlan({ renewal_available: false }))
    expect(w.find('[data-test="custom-plan-renewal-due"]').exists()).toBe(false)
  })

  it('vence hoy: forma propia (días naturales en Madrid)', () => {
    vi.setSystemTime(new Date('2027-12-02T08:00:00Z'))
    const w = mountSummary(null, myCustomPlan({ renewal_available: true }))
    expect(w.get('[data-test="custom-plan-renewal-due"]').text()).toBe(
      'Vence hoy (2 de diciembre de 2027). Renuévalo para seguir enviando WhatsApp'
    )
  })
})
