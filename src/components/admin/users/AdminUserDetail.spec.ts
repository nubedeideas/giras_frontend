import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { adminPaymentItem, adminUserDetail, adminUserTour } from '@/test/adminUsers'
import type { AdminUserDetail as Detail } from '@/composables/useAdminUsers'
import { formatMoney } from '@/utils/money'
import AdminUserDetail from './AdminUserDetail.vue'

type Handler = (url: URL) => Response | Promise<Response>

/** `fetch` por URL: el detalle y los pagos se piden en paralelo. */
function stub(handlers: { detail?: Handler; payments?: Handler } = {}) {
  const fn = vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input))
    if (/^\/api\/admin\/users\/[^/]+\/$/.test(url.pathname)) {
      return handlers.detail ? handlers.detail(url) : jsonResponse(adminUserDetail())
    }
    if (url.pathname === '/api/admin/payments/') {
      return handlers.payments
        ? handlers.payments(url)
        : jsonResponse({ count: 1, next: null, previous: null, results: [adminPaymentItem()] })
    }
    throw new Error(`fetch no mockeado: ${url}`)
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

async function mountDetail(uuid = 'U1') {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/admin', component: { template: '<div />' } }],
  })
  await router.push('/admin?tab=users')
  await router.isReady()
  const w = mount(AdminUserDetail, { props: { uuid }, global: { plugins: [i18n, router] } })
  await flushPromises()
  return { w, router }
}

function hrefQuery(href: string | undefined) {
  return Object.fromEntries(new URL(href ?? '', 'http://x').searchParams)
}

const eur = (n: string) => formatMoney(n, 'EUR', 'es')
const usd = (n: string) => formatMoney(n, 'USD', 'es')

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

afterEach(() => vi.unstubAllGlobals())

describe('AdminUserDetail', () => {
  it('cabecera y 3 cards: pagado neto EUR, costes USD (sin cuotas fijas) y giras', async () => {
    stub()
    const { w } = await mountDetail()
    expect(w.text()).toContain('Ana López')
    expect(w.text()).toContain('ana@x.es')
    expect(w.get('[data-testid="admin-user-joined"]').text()).toMatch(/^Alta el /)
    expect(w.get('[data-testid="admin-user-last-login"]').text()).toMatch(/^Último acceso /)

    const paid = w.get('[data-testid="admin-user-card-paid"]')
    expect(paid.get('[data-testid="stat-value"]').text()).toBe(eur('350.00'))
    expect(paid.text()).toContain(`Bruto ${eur('400.00')} · Reembolsado ${eur('50.00')}`)
    const costs = w.get('[data-testid="admin-user-card-costs"]')
    expect(costs.get('[data-testid="stat-value"]').text()).toBe(usd('1.2445'))
    expect(costs.text()).toContain(`WhatsApp ${usd('1.2345')} · IA ${usd('0.0100')}`)
    expect(costs.html()).toContain('No incluye Chartmetric ni infraestructura')
    const tours = w.get('[data-testid="admin-user-card-tours"]')
    expect(tours.get('[data-testid="stat-value"]').text()).toBe('3')
    expect(tours.text()).toContain('2 activas')
  })

  it('pide los 10 últimos pagos con user=<uuid> y los pinta con su moneda, estado y «Prueba»', async () => {
    const fn = stub({
      payments: () =>
        jsonResponse({
          count: 2,
          next: null,
          previous: null,
          results: [
            adminPaymentItem(),
            adminPaymentItem({
              uuid: 'PAY2',
              kind: 'custom_pool',
              tour_name: null,
              tour_uuid: null,
              amount: '99.00',
              currency: 'USD',
              status: 'refunded',
              is_test: true,
            }),
          ],
        }),
    })
    const { w } = await mountDetail()
    const call = fn.mock.calls
      .map(([u]) => new URL(String(u)))
      .find((u) => u.pathname === '/api/admin/payments/')!
    expect(Object.fromEntries(call.searchParams)).toEqual({ page_size: '10', user: 'U1' })

    const rows = w.findAll('[data-testid="admin-user-payment"]')
    expect(rows).toHaveLength(2)
    expect(rows[0].text()).toContain('Shakira Tour')
    expect(rows[0].text()).toContain(eur('350.00'))
    expect(rows[0].text()).toContain('Completado')
    expect(rows[0].find('[data-testid="admin-user-payment-test"]').exists()).toBe(false)
    expect(rows[1].text()).toContain('Plan Custom')
    expect(rows[1].text()).toContain(formatMoney('99.00', 'USD', 'es'))
    expect(rows[1].text()).toContain('Reembolsado')
    expect(rows[1].get('[data-testid="admin-user-payment-test"]').text()).toBe('Prueba')
  })

  it('enlaces: Facturación con search=email, Logs de uso con user y cada gira con ?tab=tours&tour=', async () => {
    stub({
      detail: () =>
        jsonResponse(
          adminUserDetail({
            tours_detail: [adminUserTour(), adminUserTour({ uuid: 'T2', name: 'Otra', end_date: null })],
          })
        ),
    })
    const { w, router } = await mountDetail()
    expect(hrefQuery(w.get('[data-testid="admin-user-payments-link"]').attributes('href'))).toEqual({
      tab: 'payments',
      search: 'ana@x.es',
    })
    expect(hrefQuery(w.get('[data-testid="admin-user-usage-link"]').attributes('href'))).toEqual({
      tab: 'usage',
      user: 'U1',
    })
    const tours = w.findAll('[data-testid="admin-user-tour"]')
    expect(tours).toHaveLength(2)
    expect(hrefQuery(tours[1].attributes('href'))).toEqual({ tab: 'tours', tour: 'T2' })
    expect(tours[0].get('[data-testid="admin-user-tour-paid"]').text()).toBe(`Pagado ${eur('350.00')}`)
    expect(tours[0].get('[data-testid="admin-user-tour-costs"]').text()).toBe(
      `Costes ${usd('1.2445')}`
    )
    expect(tours[1].text()).toContain('Sin fecha de fin')

    await tours[0].trigger('click')
    await flushPromises()
    expect(router.currentRoute.value.query).toEqual({ tab: 'tours', tour: 'T1' })
  })

  it('bloque Plan Custom solo con pools', async () => {
    stub()
    const { w } = await mountDetail()
    expect(w.find('[data-testid="admin-user-pools"]').exists()).toBe(false)

    stub({
      detail: () =>
        jsonResponse(
          adminUserDetail({
            custom_pools: [
              {
                uuid: 'CP1',
                state: 'active',
                valid_from: '2026-01-01T00:00:00Z',
                valid_until: '2027-01-01T00:00:00Z',
                total_notifications: 5000,
                notifications_used: 120,
                price: '1200.00',
                currency: 'EUR',
                paid_net_eur: '1200.00',
              },
            ],
          })
        ),
    })
    const { w: withPools } = await mountDetail()
    const block = withPools.get('[data-testid="admin-user-pools"]')
    const pool = block.get('[data-testid="admin-user-pool"]')
    expect(pool.text()).toContain('Activo')
    expect(pool.text()).toContain('120 de 5000')
    expect(pool.text()).toContain(`Pagado ${eur('1200.00')}`)
    expect(hrefQuery(block.get('[data-testid="admin-user-pools-link"]').attributes('href'))).toEqual({
      tab: 'pools',
    })
  })

  it('pagos de prueba excluidos y otras monedas fuera del total', async () => {
    const base = adminUserDetail()
    const detail: Detail = {
      ...base,
      billing: {
        ...base.billing,
        test_payments_excluded: 1,
        has_other_currency: true,
        unconverted: [{ currency: 'USD', amount: '350.00' }],
      },
    }
    stub({ detail: () => jsonResponse(detail) })
    const { w } = await mountDetail()
    expect(w.get('[data-testid="admin-user-test-excluded"]').text()).toBe(
      '1 pago de prueba no cuenta'
    )
    expect(w.get('[data-testid="admin-user-unconverted"]').text()).toBe(
      `Fuera del total: ${formatMoney('350.00', 'USD', 'es')}`
    )
  })

  it('sin pagos ni giras: textos de vacío', async () => {
    stub({
      detail: () => jsonResponse(adminUserDetail({ tours_detail: [] })),
      payments: () => jsonResponse({ count: 0, next: null, previous: null, results: [] }),
    })
    const { w } = await mountDetail()
    expect(w.get('[data-testid="admin-user-payments-empty"]').text()).toBe('Sin pagos')
    expect(w.get('[data-testid="admin-user-tours-empty"]').text()).toBe('Sin giras')
  })

  it('404 (o backend sin la ruta): «Este usuario no existe» con Reintentar; los pagos fallidos no tapan el resto', async () => {
    stub({
      detail: () =>
        jsonResponse({ success: false, error: { message: 'No encontrado.', status_code: 404 } }, 404),
    })
    const { w } = await mountDetail('nope')
    expect(w.get('[data-testid="admin-state-error"]').text()).toContain('Este usuario no existe')

    stub({ payments: () => jsonResponse({ error: 'x', code: 'invalid_value' }, 400) })
    const { w: ok } = await mountDetail()
    expect(ok.get('[data-testid="admin-user-payments-error"]').text()).toBe(
      'No se han podido cargar los pagos'
    )
    expect(ok.find('[data-testid="admin-user-card-paid"]').exists()).toBe(true)
  })

  it('error que no es 404: texto i18n genérico, nunca el mensaje crudo del backend', async () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    stub({
      detail: () =>
        jsonResponse(
          { success: false, error: { message: 'Internal server error boom', status_code: 500 } },
          500
        ),
    })
    const { w } = await mountDetail()
    const err = w.get('[data-testid="admin-state-error"]').text()
    expect(err).toContain('No se ha podido cargar el usuario. Inténtalo de nuevo.')
    expect(err).not.toContain('boom')
    spy.mockRestore()
  })

  it('guardia de respuesta obsoleta: cambiar de usuario no pinta el anterior', async () => {
    let resolveOld!: (r: Response) => void
    stub({
      detail: (url) =>
        url.pathname.includes('/OLD/')
          ? new Promise<Response>((r) => (resolveOld = r))
          : jsonResponse(adminUserDetail({ uuid: 'NEW', full_name: 'Nueva' })),
    })
    const { w } = await mountDetail('OLD')
    await w.setProps({ uuid: 'NEW' })
    await flushPromises()
    resolveOld(jsonResponse(adminUserDetail({ uuid: 'OLD', full_name: 'Vieja' })))
    await flushPromises()
    expect(w.text()).toContain('Nueva')
    expect(w.text()).not.toContain('Vieja')
  })
})
