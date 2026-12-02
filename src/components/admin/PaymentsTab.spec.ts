import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { codedError } from '@/test/paymentProviders'
import type { AdminPaymentListItem } from '@/composables/useAdminPayments'
import { createMemoryHistory, createRouter } from 'vue-router'
import PaymentsTab from './PaymentsTab.vue'
import PaymentCard from './PaymentCard.vue'
import RefundPaymentModal from './RefundPaymentModal.vue'

function payment(overrides: Partial<AdminPaymentListItem> = {}): AdminPaymentListItem {
  return {
    uuid: 'P1',
    kind: 'tour_plan',
    custom_pool_uuid: null,
    user_email: 'tm@x.es',
    tour_name: 'Gira 2027',
    tour_uuid: 'T1',
    amount: '179.00',
    currency: 'EUR',
    status: 'completed',
    authorization_code: null,
    payment_date: '2026-12-02T10:00:00Z',
    created_at: '2026-12-02T10:00:00Z',
    provider: 'stripe',
    is_test: false,
    refund_requested_at: null,
    ...overrides,
  }
}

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

describe('PaymentsTab', () => {
  it('los filtros provider e is_test van en la query', async () => {
    vi.useFakeTimers()
    const fn = vi.fn<typeof fetch>(async () =>
      jsonResponse({ count: 1, next: null, previous: null, results: [payment()] })
    )
    vi.stubGlobal('fetch', fn)
    const w = mount(PaymentsTab, { global: { plugins: [i18n] } })
    await flushPromises()
    expect(String(fn.mock.calls[0][0])).toBe('http://api.test/api/admin/payments/?page_size=20')

    await w.get('[data-test="filter-provider"]').setValue('viva_wallet')
    await w.get('[data-test="filter-test"]').setValue('true')
    vi.advanceTimersByTime(300)
    await flushPromises()
    expect(String(fn.mock.calls[fn.mock.calls.length - 1][0])).toBe(
      'http://api.test/api/admin/payments/?page_size=20&provider=viva_wallet&is_test=true'
    )
  })
})

describe('PaymentsTab: ?search= desde el aviso de pago (F7)', () => {
  async function mountAt(path: string) {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/admin', component: { template: '<div />' } }],
    })
    await router.push(path)
    await router.isReady()
    return mount(PaymentsTab, { global: { plugins: [i18n, router] } })
  }

  it('inicializa el filtro y la primera carga lo envía', async () => {
    const fn = vi.fn<typeof fetch>(async () =>
      jsonResponse({ count: 0, next: null, previous: null, results: [] })
    )
    vi.stubGlobal('fetch', fn)
    const w = await mountAt('/admin?tab=payments&search=tm%2Bx%40giras.pro')
    await flushPromises()
    expect(fn).toHaveBeenCalledTimes(1)
    const url = new URL(String(fn.mock.calls[0][0]))
    expect(url.searchParams.get('search')).toBe('tm+x@giras.pro')
    expect((w.get('input').element as HTMLInputElement).value).toBe('tm+x@giras.pro')
  })

  it('recorta a 200 caracteres e ignora un search repetido (array)', async () => {
    const fn = vi.fn<typeof fetch>(async () =>
      jsonResponse({ count: 0, next: null, previous: null, results: [] })
    )
    vi.stubGlobal('fetch', fn)
    await mountAt(`/admin?search=${'a'.repeat(250)}`)
    await flushPromises()
    expect(new URL(String(fn.mock.calls[0][0])).searchParams.get('search')).toHaveLength(200)
    fn.mockClear()
    await mountAt('/admin?search=a&search=b')
    await flushPromises()
    expect(new URL(String(fn.mock.calls[0][0])).searchParams.get('search')).toBeNull()
  })
})

describe('PaymentCard', () => {
  it('procesador e insignia «Prueba»', () => {
    const w = mount(PaymentCard, {
      props: { payment: payment({ provider: 'viva_wallet', is_test: true }) },
      global: { plugins: [i18n] },
    })
    expect(w.get('[data-test="payment-provider"]').text()).toBe('Viva Wallet')
    expect(w.get('[data-test="payment-test-badge"]').text()).toBe('Prueba')
  })

  it('reembolso solicitado: insignia y sin botón «Reembolsar»', async () => {
    const p = payment({ refund_requested_at: '2026-12-02T11:00:00Z' })
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () =>
        jsonResponse({ ...p, notes: '', subscription_plan: 'Starter', user_full_name: 'TM' })
      )
    )
    const w = mount(PaymentCard, { props: { payment: p }, global: { plugins: [i18n] } })
    expect(w.get('[data-test="payment-refund-requested"]').text()).toBe('Reembolso solicitado')
    await w.get('button').trigger('click')
    await flushPromises()
    expect(w.find('[data-test="payment-refund"]').exists()).toBe(false)
  })
})

describe('PaymentCard tras un reembolso', () => {
  it('reembolso inmediato: la lista llega como refunded y el botón desaparece', async () => {
    const p = payment()
    const fn = vi.fn<typeof fetch>(async () =>
      jsonResponse({ ...p, notes: '', subscription_plan: 'Starter', user_full_name: 'TM' })
    )
    vi.stubGlobal('fetch', fn)
    const w = mount(PaymentCard, { props: { payment: p }, global: { plugins: [i18n] } })
    await w.get('button').trigger('click')
    await flushPromises()
    expect(w.find('[data-test="payment-refund"]').exists()).toBe(true)

    // La recarga de la lista trae el pago reembolsado; el detalle anterior se invalida.
    fn.mockImplementation(async () =>
      jsonResponse({ ...p, status: 'refunded', notes: '', subscription_plan: 'Starter', user_full_name: 'TM' })
    )
    await w.setProps({ payment: { ...p, status: 'refunded' } })
    expect(w.find('[data-test="payment-refund"]').exists()).toBe(false)
    await flushPromises()
    expect(fn).toHaveBeenCalledTimes(2)
    expect(w.find('[data-test="payment-refund"]').exists()).toBe(false)
  })
})

describe('RefundPaymentModal', () => {
  function mountModal(p: AdminPaymentListItem) {
    return mount(RefundPaymentModal, {
      props: { show: true, payment: p },
      global: { plugins: [i18n] },
    })
  }

  it('aviso asíncrono en Cobry e inmediato en Stripe/Viva, sin nombrar a Cobry fuera de Cobry', () => {
    expect(mountModal(payment({ provider: 'cobry' })).get('[data-test="refund-warning"]').text()).toBe(
      'Esto pide un reembolso real a Cobry. El resultado llega más tarde: esta acción solo lo solicita'
    )
    const stripe = mountModal(payment({ provider: 'stripe' })).get('[data-test="refund-warning"]').text()
    expect(stripe).toBe('Esto ejecuta un reembolso real en Stripe al momento y no se puede deshacer')
    expect(stripe).not.toContain('Cobry')
  })

  it('409 refund_in_progress traducido', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () => jsonResponse(codedError('refund_in_progress', {}, 409), 409))
    )
    const w = mountModal(payment())
    await w.get('[data-test="refund-reason"]').setValue('duplicado')
    await w.get('[data-test="refund-submit"]').trigger('click')
    await flushPromises()
    expect(w.text()).toContain('Ya hay un reembolso solicitado para este pago')
    expect(w.text()).not.toContain('refund_in_progress')
    expect(w.emitted('refunded')).toBeUndefined()
  })

  it('filtro kind en la query y pago de plan Custom sin gira', async () => {
    vi.useFakeTimers()
    const fn = vi.fn<typeof fetch>(async () =>
      jsonResponse({
        count: 1,
        next: null,
        previous: null,
        results: [payment({ kind: 'custom_pool', custom_pool_uuid: 'POOL1', tour_name: null, tour_uuid: null })],
      })
    )
    vi.stubGlobal('fetch', fn)
    const w = mount(PaymentsTab, { global: { plugins: [i18n] } })
    await flushPromises()
    expect(w.get('[data-test="payment-kind"]').text()).toBe('Plan Custom anual')
    expect(w.text()).not.toContain('null')
    await w.get('[data-test="filter-kind"]').setValue('custom_pool')
    vi.advanceTimersByTime(300)
    await flushPromises()
    expect(String(fn.mock.calls[fn.mock.calls.length - 1][0])).toBe(
      'http://api.test/api/admin/payments/?page_size=20&kind=custom_pool'
    )
  })
})
