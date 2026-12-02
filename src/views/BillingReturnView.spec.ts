import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { codedError } from '@/test/paymentProviders'
import type { PaymentReturnStatus } from '@/composables/useBilling'
import { useToursStore } from '@/stores/tours'
import BillingReturnView from './BillingReturnView.vue'

function status(overrides: Partial<PaymentReturnStatus> = {}): PaymentReturnStatus {
  return {
    payment_uuid: 'P1',
    kind: 'tour_plan',
    valid_until: null,
    tour_uuid: 'T1',
    tour_name: 'Gira 2027',
    plan_name: 'Starter',
    status: 'completed',
    subscription_status: 'active',
    plan_activated: true,
    is_test: false,
    ...overrides,
  }
}

function stubFetch(...responses: (() => Response)[]) {
  let i = 0
  const fn = vi.fn<typeof fetch>(async () => {
    const r = responses[Math.min(i, responses.length - 1)]
    i++
    return r()
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

async function mountAt(path: string) {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      {
        path: '/billing/return/:provider(cobry|stripe|viva-wallet)/:outcome(success|cancel)',
        name: 'billing-return',
        component: BillingReturnView,
      },
      { path: '/settings', component: { template: '<div />' } },
      { path: '/home', component: { template: '<div />' } },
    ],
  })
  await router.push(path)
  await router.isReady()
  const w = mount(BillingReturnView, { global: { plugins: [i18n, router] } })
  await flushPromises()
  return { w, router }
}

const message = (w: Awaited<ReturnType<typeof mountAt>>['w']) =>
  w.get('[data-test="billing-return-message"]').text()

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('BillingReturnView', () => {
  it('Stripe completado a la primera: plan, gira, sin importes y «Ver plan»', async () => {
    const fn = stubFetch(() => jsonResponse(status()))
    const { w, router } = await mountAt('/billing/return/stripe/success?payment=P1&session_id=cs_1')
    expect(String(fn.mock.calls[0][0])).toBe(
      'http://api.test/api/subscriptions/payments/return/?provider=stripe&payment=P1&session_id=cs_1'
    )
    expect(message(w)).toBe('Pago confirmado. Tu plan Starter ya está activo en «Gira 2027»')
    expect(w.get('[data-test="billing-return-tour"]').text()).toBe('Gira 2027')
    expect(w.text()).not.toMatch(/€|USD|\$/)
    expect(w.find('[data-test="billing-return-test"]').exists()).toBe(false)
    await w.get('[data-test="billing-return-plan-link"]').trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.fullPath).toBe('/settings?tab=subscription')
  })

  it('pendiente → sondeo cada 12 s → completado, y el sondeo se detiene', async () => {
    vi.useFakeTimers()
    const fn = stubFetch(
      () => jsonResponse(status({ status: 'pending', subscription_status: 'pending' })),
      () => jsonResponse(status())
    )
    const { w } = await mountAt('/billing/return/viva-wallet/success?t=tx&s=1234')
    expect(String(fn.mock.calls[0][0])).toContain('provider=viva-wallet&s=1234&t=tx')
    expect(message(w)).toContain('Tu pago se está confirmando')
    expect(w.find('[data-test="billing-return-polling"]').exists()).toBe(true)

    await vi.advanceTimersByTimeAsync(11_000)
    expect(fn).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(1_000)
    await flushPromises()
    expect(fn).toHaveBeenCalledTimes(2)
    expect(message(w)).toContain('Pago confirmado')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fn).toHaveBeenCalledTimes(2)
  })

  it('sondeo agotado: mensaje de pendiente sin seguir consultando', async () => {
    vi.useFakeTimers()
    const fn = stubFetch(() => jsonResponse(status({ status: 'pending' })))
    const { w } = await mountAt('/billing/return/stripe/success?payment=P1&session_id=cs_1')
    await vi.advanceTimersByTimeAsync(300_000)
    await flushPromises()
    expect(fn).toHaveBeenCalledTimes(12)
    expect(message(w)).toBe(
      'Tu pago se está confirmando. Te llegará la factura por email en cuanto se complete'
    )
    expect(w.find('[data-test="billing-return-polling"]').exists()).toBe(false)
  })

  it('el sondeo se detiene al desmontar', async () => {
    vi.useFakeTimers()
    const fn = stubFetch(() => jsonResponse(status({ status: 'pending' })))
    const { w } = await mountAt('/billing/return/stripe/success?payment=P1')
    w.unmount()
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('cancelado: una consulta sin pistas y «Volver a elegir plan»', async () => {
    vi.useFakeTimers()
    const fn = stubFetch(() => jsonResponse(status({ status: 'pending' })))
    const { w } = await mountAt('/billing/return/viva-wallet/cancel?t=tx&s=1234')
    expect(String(fn.mock.calls[0][0])).toBe(
      'http://api.test/api/subscriptions/payments/return/?provider=viva-wallet&s=1234'
    )
    expect(message(w)).toBe('Has cancelado el pago. Tu plan no ha cambiado')
    expect(w.find('[data-test="billing-return-choose"]').exists()).toBe(true)
    await vi.advanceTimersByTimeAsync(60_000)
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('fallido con «Volver a elegir plan» e insignia de pago de prueba', async () => {
    stubFetch(() => jsonResponse(status({ status: 'failed', is_test: true })))
    const { w } = await mountAt('/billing/return/stripe/success?payment=P1&session_id=cs_1')
    expect(message(w)).toContain('El pago no se ha completado')
    expect(w.get('[data-test="billing-return-test"]').text()).toBe('Pago de prueba')
    expect(w.find('[data-test="billing-return-choose"]').exists()).toBe(true)
  })

  it('404 → «No encontramos este pago»; 400 invalid_params → enlace no válido', async () => {
    stubFetch(() => jsonResponse({ detail: 'No encontrado.' }, 404))
    const { w } = await mountAt('/billing/return/stripe/success?payment=P1')
    expect(message(w)).toBe('No encontramos este pago')

    stubFetch(() => jsonResponse(codedError('invalid_params'), 400))
    const second = await mountAt('/billing/return/cobry/success?payment=nope')
    expect(message(second.w)).toBe('El enlace de vuelta del pago no es válido')
    expect(second.w.text()).not.toContain('invalid_params')
  })

  it('sin payment ni s no llama a la API', async () => {
    const fn = stubFetch(() => jsonResponse(status()))
    const { w } = await mountAt('/billing/return/stripe/success')
    expect(fn).not.toHaveBeenCalled()
    expect(message(w)).toBe('El enlace de vuelta del pago no es válido')
  })

  it('URL de éxito de Stripe: payment y session_id, sin s ni t', async () => {
    const fn = stubFetch(() => jsonResponse(status()))
    await mountAt('/billing/return/stripe/success?payment=P1&session_id=cs_test_9&s=1&t=2')
    expect(String(fn.mock.calls[0][0])).toBe(
      'http://api.test/api/subscriptions/payments/return/?provider=stripe&payment=P1&session_id=cs_test_9'
    )
  })

  it('URL de éxito de Viva: s y t, sin session_id', async () => {
    const fn = stubFetch(() => jsonResponse(status()))
    await mountAt('/billing/return/viva-wallet/success?t=0c1e-tx&s=7012345678901234&session_id=x')
    expect(String(fn.mock.calls[0][0])).toBe(
      'http://api.test/api/subscriptions/payments/return/?provider=viva-wallet&s=7012345678901234&t=0c1e-tx'
    )
  })

  it('completado sin plan_activated: «Pago recibido» y sin «Ver plan»', async () => {
    stubFetch(() => jsonResponse(status({ plan_activated: false, subscription_status: 'active' })))
    const { w } = await mountAt('/billing/return/stripe/success?payment=P1&session_id=cs_1')
    expect(message(w)).toBe('Pago recibido. Lo revisaremos y te avisaremos')
    expect(w.text()).not.toContain('ya está activo')
    expect(w.find('[data-test="billing-return-plan-link"]').exists()).toBe(false)
  })

  it('completado con plan_activated: mensaje de plan activo y «Ver plan»', async () => {
    stubFetch(() => jsonResponse(status({ plan_activated: true })))
    const { w } = await mountAt('/billing/return/stripe/success?payment=P1&session_id=cs_1')
    expect(message(w)).toContain('ya está activo')
    expect(w.find('[data-test="billing-return-plan-link"]').exists()).toBe(true)
  })

  it('al salir de la ruta no vuelve a consultar', async () => {
    const fn = stubFetch(() => jsonResponse(status()))
    const { router } = await mountAt('/billing/return/stripe/success?payment=P1')
    await router.push('/home')
    await flushPromises()
    expect(fn).toHaveBeenCalledTimes(1)
  })

  it('«Ver plan» sin la lista de giras: la carga, activa la gira y navega', async () => {
    const fn = vi.fn<typeof fetch>(async (input) =>
      String(input).includes('/payments/return/')
        ? jsonResponse(status())
        : jsonResponse([{ uuid: 'T1', name: 'Gira 2027' }])
    )
    vi.stubGlobal('fetch', fn)
    const { w, router } = await mountAt('/billing/return/stripe/success?payment=P1')
    const tours = useToursStore()
    expect(tours.tours).toHaveLength(0)
    await w.get('[data-test="billing-return-plan-link"]').trigger('click')
    await flushPromises()
    expect(fn.mock.calls.some((c) => String(c[0]).includes('/tours/'))).toBe(true)
    expect(tours.activeTour?.uuid).toBe('T1')
    expect(router.currentRoute.value.fullPath).toBe('/settings?tab=subscription')
  })

  describe('pago del plan Custom anual (kind=custom_pool)', () => {
    const POOL = {
      kind: 'custom_pool' as const,
      tour_uuid: null,
      tour_name: null,
      valid_until: '2027-12-02T12:00:00Z',
      plan_name: 'Custom',
    }

    it('sin gira: vigencia hasta valid_until y «Ver plan» a Configuración', async () => {
      stubFetch(() => jsonResponse(status(POOL)))
      const { w, router } = await mountAt('/billing/return/stripe/success?payment=P1')
      expect(message(w)).toBe('Pago confirmado. Tu plan Custom está activo hasta el 2 de diciembre de 2027')
      expect(w.find('[data-test="billing-return-tour"]').exists()).toBe(false)
      expect(w.get('[data-test="billing-return-plan"]').text()).toBe('Plan Custom anual')
      expect(w.text()).not.toMatch(/€|EUR/)
      await w.get('[data-test="billing-return-plan-link"]').trigger('click')
      await flushPromises()
      expect(router.currentRoute.value.fullPath).toBe('/settings?tab=subscription')
    })

    it('renovación pagada por adelantado (scheduled)', async () => {
      stubFetch(() => jsonResponse(status({ ...POOL, subscription_status: 'scheduled' })))
      const { w } = await mountAt('/billing/return/stripe/success?payment=P1')
      expect(message(w)).toBe('Pago confirmado. Tu plan Custom queda renovado hasta el 2 de diciembre de 2027')
    })
  })
})
