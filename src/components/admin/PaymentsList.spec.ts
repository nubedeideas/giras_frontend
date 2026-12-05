import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { codedError } from '@/test/paymentProviders'
import type { AdminPaymentListItem } from '@/composables/useAdminPayments'
import { createMemoryHistory, createRouter } from 'vue-router'
import PaymentsList from './PaymentsList.vue'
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

describe('PaymentsList', () => {
  it('los filtros provider e is_test van en la query', async () => {
    vi.useFakeTimers()
    const fn = vi.fn<typeof fetch>(async () =>
      jsonResponse({ count: 1, next: null, previous: null, results: [payment()] })
    )
    vi.stubGlobal('fetch', fn)
    const w = mount(PaymentsList, { global: { plugins: [i18n] } })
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

const pageOf = (items: AdminPaymentListItem[], extra: Record<string, unknown> = {}) =>
  jsonResponse({ count: items.length, next: null, previous: null, results: items, ...extra })

describe('PaymentsList: guardia de respuesta obsoleta y reintento', () => {
  it('una respuesta tardía de una búsqueda anterior no pisa a la nueva', async () => {
    vi.useFakeTimers()
    const pending: Record<string, (r: Response) => void> = {}
    const fn = vi.fn<typeof fetch>(
      (input) =>
        new Promise<Response>((resolve) => {
          const search = new URL(String(input)).searchParams.get('search') ?? ''
          pending[search] = resolve
        })
    )
    vi.stubGlobal('fetch', fn)
    const w = mount(PaymentsList, { global: { plugins: [i18n] } })
    pending['']?.(pageOf([]))
    await flushPromises()

    await w.get('input').setValue('vieja')
    vi.advanceTimersByTime(300)
    await flushPromises()
    await w.get('input').setValue('nueva')
    vi.advanceTimersByTime(300)
    await flushPromises()

    pending['nueva'](pageOf([payment({ uuid: 'NEW', user_email: 'nueva@x.es' })]))
    await flushPromises()
    pending['vieja'](pageOf([payment({ uuid: 'OLD', user_email: 'vieja@x.es' })]))
    await flushPromises()

    expect(w.text()).toContain('nueva@x.es')
    expect(w.text()).not.toContain('vieja@x.es')
  })

  it('«Reintentar» repite la página en la que falló, no vuelve a la 1', async () => {
    const page2 = 'http://api.test/api/admin/payments/?page=2&page_size=20'
    const fn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        pageOf(Array.from({ length: 20 }, (_, i) => payment({ uuid: `P${i}` })), {
          count: 25,
          next: page2,
        })
      )
      .mockResolvedValueOnce(
        jsonResponse({ success: false, error: { message: 'x', status_code: 500 } }, 500)
      )
      .mockResolvedValueOnce(pageOf([payment({ uuid: 'P21' })], { count: 25 }))
    vi.stubGlobal('fetch', fn)
    const w = mount(PaymentsList, { global: { plugins: [i18n] } })
    await flushPromises()

    const next = w.findAll('button').find((b) => b.text() === 'Siguiente')!
    await next.trigger('click')
    await flushPromises()
    expect(w.find('[data-testid="admin-state-error"]').exists()).toBe(true)

    await w.get('[data-testid="admin-state-retry"]').trigger('click')
    await flushPromises()
    expect(String(fn.mock.calls[1][0])).toBe(page2)
    expect(String(fn.mock.calls[2][0])).toBe(page2)
    expect(w.find('[data-testid="admin-state-error"]').exists()).toBe(false)
  })
})

describe('PaymentCard: error al cargar el detalle', () => {
  it('pinta el error con «Reintentar» y vuelve a pedirlo', async () => {
    const p = payment()
    const fn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({ success: false, error: { message: 'Caído', status_code: 500 } }, 500)
      )
      .mockResolvedValueOnce(
        jsonResponse({ ...p, notes: '', subscription_plan: 'Starter', user_full_name: 'Ana TM' })
      )
    vi.stubGlobal('fetch', fn)
    const w = mount(PaymentCard, { props: { payment: p }, global: { plugins: [i18n] } })
    await w.get('button').trigger('click')
    await flushPromises()
    expect(w.get('[data-testid="admin-state-error"]').text()).toContain(
      'No se han podido cargar los datos'
    )

    await w.get('[data-testid="admin-state-retry"]').trigger('click')
    await flushPromises()
    expect(fn).toHaveBeenCalledTimes(2)
    expect(w.find('[data-testid="admin-state-error"]').exists()).toBe(false)
    expect(w.text()).toContain('Ana TM')
  })
})

describe('PaymentsList: ?search= desde el aviso de pago (F7)', () => {
  async function mountAt(path: string) {
    const router = createRouter({
      history: createMemoryHistory(),
      routes: [{ path: '/admin', component: { template: '<div />' } }],
    })
    await router.push(path)
    await router.isReady()
    return mount(PaymentsList, { global: { plugins: [i18n, router] } })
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
    const w = mount(PaymentsList, { global: { plugins: [i18n] } })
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
