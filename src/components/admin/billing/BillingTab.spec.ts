import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter } from 'vue-router'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { billingSummary } from '@/test/adminBilling'
import { formatMoney } from '@/utils/money'
import type { AdminBillingSummary } from '@/composables/useAdminBilling'
import BillingTab from './BillingTab.vue'

const SUMMARY_PATH = '/api/admin/billing/summary/'
const PAYMENTS_PATH = '/api/admin/payments/'

const eur = (n: string) => formatMoney(n, 'EUR', 'es')
const usd = (n: string) => formatMoney(n, 'USD', 'es')

type Handler = (month: string | null) => Response | Promise<Response>

/** `fetch` por URL: el resumen y la lista de pagos se piden en paralelo. */
function stubFetch(onSummary: Handler) {
  const fn = vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input))
    if (url.pathname === SUMMARY_PATH) return onSummary(url.searchParams.get('month'))
    if (url.pathname === PAYMENTS_PATH) {
      return jsonResponse({ count: 0, next: null, previous: null, results: [] })
    }
    throw new Error(`URL inesperada: ${url}`)
  })
  vi.stubGlobal('fetch', fn)
  const calls = (path: string) =>
    fn.mock.calls.map(([u]) => new URL(String(u))).filter((u) => u.pathname === path)
  return { fn, calls }
}

function mountTab() {
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/', component: { template: '<div />' } }],
  })
  return mount(BillingTab, { global: { plugins: [i18n, router] } })
}

function deferred() {
  let resolve!: (r: Response) => void
  const promise = new Promise<Response>((r) => (resolve = r))
  return { promise, resolve }
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-15T10:00:00Z'))
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('BillingTab', () => {
  it('3 tarjetas: EUR en ingresos, USD en costes, las dos cifras en Resultado', async () => {
    const { calls } = stubFetch(() => jsonResponse(billingSummary()))
    const w = mountTab()
    await flushPromises()

    // Primera carga sin `month`: el mes lo decide el servidor.
    expect(calls(SUMMARY_PATH).map((u) => u.searchParams.get('month'))).toEqual([null])

    const income = w.get('[data-testid="billing-income"]')
    expect(income.get('[data-testid="stat-value"]').text()).toBe(eur('179.00'))
    expect(income.get('[data-testid="stat-sub"]').text()).toBe(
      `Bruto ${eur('358.00')} · Reembolsado ${eur('179.00')}`
    )

    const costs = w.get('[data-testid="billing-costs"]')
    expect(costs.get('[data-testid="stat-value"]').text()).toBe(usd('74.2540'))
    const costsSub = costs.get('[data-testid="stat-sub"]').text()
    expect(costsSub).toContain(`Twilio ${usd('1.2500')}`)
    // < 0,01 con 4 decimales (formatMoney).
    expect(costsSub).toContain(`IA ${usd('0.0040')}`)
    expect(usd('0.0040')).toContain('0,0040')
    expect(costsSub).toContain(`Chartmetric ${usd('23.0000')}`)
    expect(costsSub).toContain(`Infra ${usd('50.0000')}`)

    const result = w.get('[data-testid="billing-result"]')
    expect(result.get('[data-testid="billing-result-income"]').text()).toBe(eur('179.00'))
    expect(result.get('[data-testid="billing-result-costs"]').text()).toBe(usd('74.2540'))
    expect(result.text()).toContain('Ingresos')
    expect(result.text()).toContain('Gastos')
    // Sin beneficio ni margen calculados.
    expect(result.text()).not.toMatch(/beneficio|margen/i)
    expect(result.get('[data-testid="stat-sub"]').text()).toBe(
      `Frente al mes anterior: ingresos +${eur('79.00')} · gastos −${usd('5.746')}`
    )
    expect(w.get('[data-testid="billing-utc-note"]').text()).toBe('Meses en UTC')
  })

  it('desglose: mensajes y pendientes de Twilio, llamadas de IA y Chartmetric, infra', async () => {
    stubFetch(() => jsonResponse(billingSummary()))
    const w = mountTab()
    await flushPromises()

    const sub = (key: string) =>
      w.get(`[data-testid="billing-cost-${key}"]`).get('[data-testid="stat-sub"]').text()
    const value = (key: string) =>
      w.get(`[data-testid="billing-cost-${key}"]`).get('[data-testid="stat-value"]').text()
    expect(value('twilio')).toBe(usd('1.2500'))
    expect(sub('twilio')).toBe('40 mensajes, 2 pendientes de precio')
    expect(sub('gemini')).toBe('3 llamadas')
    expect(sub('chartmetric')).toBe('9 llamadas')
    expect(value('infra')).toBe(usd('50.0000'))
    expect(sub('infra')).toBe('Fijo mensual')
  })

  it('Twilio sin pendientes de precio no muestra «0 pendientes»', async () => {
    stubFetch(() =>
      jsonResponse(billingSummary({ costs: { twilio: { pending_price_messages: 0 } } }))
    )
    const w = mountTab()
    await flushPromises()
    expect(
      w.get('[data-testid="billing-cost-twilio"]').get('[data-testid="stat-sub"]').text()
    ).toBe('40 mensajes')
  })

  it('sin registro de IA, Chartmetric sin cuota e infra sin configurar', async () => {
    stubFetch(() =>
      jsonResponse(
        billingSummary({
          costs: {
            gemini: { amount_usd: '0.0000', calls: 0, tracking_since: null },
            chartmetric: { amount_usd: '0.0000', calls: 4, configured: false },
            infra: { amount_usd: '0.0000', configured: false },
          },
        })
      )
    )
    const w = mountTab()
    await flushPromises()
    const sub = (key: string) =>
      w.get(`[data-testid="billing-cost-${key}"]`).get('[data-testid="stat-sub"]').text()
    expect(sub('gemini')).toBe('Sin registro todavía')
    expect(sub('chartmetric')).toBe('Cuota sin configurar')
    expect(sub('infra')).toBe('Sin configurar')
  })

  it('IA: «Registro desde» de sufijo en el mes; solo, sin llamadas, en uno anterior', async () => {
    const { calls } = stubFetch((month) =>
      jsonResponse(
        billingSummary({
          month: month ?? '2026-12',
          costs: {
            gemini:
              month === '2026-11'
                ? { amount_usd: '0.0000', calls: 0, tracking_since: '2026-12-03T08:00:00Z' }
                : { calls: 3, tracking_since: '2026-12-03T08:00:00Z' },
          },
        })
      )
    )
    const w = mountTab()
    await flushPromises()
    const sub = () =>
      w.get('[data-testid="billing-cost-gemini"]').get('[data-testid="stat-sub"]').text()
    expect(sub()).toBe('3 llamadas · Registro desde el 3 dic 2026')

    await w.get('[data-testid="month-prev"]').trigger('click')
    await flushPromises()
    expect(calls(SUMMARY_PATH).map((u) => u.searchParams.get('month'))).toEqual([
      null,
      '2026-11',
    ])
    expect(sub()).toBe('Registro desde el 3 dic 2026')
  })

  it('IA: con backfill en un mes anterior a tracking_since muestra las llamadas', async () => {
    stubFetch(() =>
      jsonResponse(
        billingSummary({
          month: '2026-10',
          costs: {
            gemini: { amount_usd: '0.0120', calls: 5, tracking_since: '2026-12-03T08:00:00Z' },
          },
        })
      )
    )
    const w = mountTab()
    await flushPromises()
    const card = w.get('[data-testid="billing-cost-gemini"]')
    expect(card.get('[data-testid="stat-value"]').text()).toBe(usd('0.0120'))
    expect(card.get('[data-testid="stat-sub"]').text()).toBe('5 llamadas')
  })

  it('IA: sin tracking_since pero con llamadas (backfill) no dice «Sin registro»', async () => {
    stubFetch(() =>
      jsonResponse(billingSummary({ costs: { gemini: { calls: 2, tracking_since: null } } }))
    )
    const w = mountTab()
    await flushPromises()
    expect(
      w.get('[data-testid="billing-cost-gemini"]').get('[data-testid="stat-sub"]').text()
    ).toBe('2 llamadas')
  })

  it('mes por defecto del servidor aunque el reloj del cliente vaya adelantado', async () => {
    vi.setSystemTime(new Date('2027-01-01T00:00:05Z'))
    const { calls } = stubFetch(() => jsonResponse(billingSummary({ month: '2026-12' })))
    const w = mountTab()
    await flushPromises()
    // Una sola petición, sin `month`; fijar el mes con la respuesta no dispara otra.
    expect(calls(SUMMARY_PATH).map((u) => u.searchParams.get('month'))).toEqual([null])
    expect(w.get('[data-testid="month-label"]').text()).toBe('diciembre 2026')

    await w.get('[data-testid="month-prev"]').trigger('click')
    await flushPromises()
    expect(calls(SUMMARY_PATH).map((u) => u.searchParams.get('month'))).toEqual([
      null,
      '2026-11',
    ])
  })

  it('pagos en otras monedas y pagos de prueba como notas', async () => {
    stubFetch(() =>
      jsonResponse(
        billingSummary({
          income: {
            test_payments_excluded: 2,
            unconverted: [{ currency: 'USD', amount: '99.00' }],
          },
        })
      )
    )
    const w = mountTab()
    await flushPromises()
    expect(w.get('[data-testid="billing-unconverted"]').text()).toBe(
      `Hay pagos en otras monedas fuera del total: ${formatMoney('99.00', 'USD', 'es')}`
    )
    expect(w.get('[data-testid="billing-test-excluded"]').text()).toBe(
      '2 pagos de prueba no cuentan'
    )
  })

  it('sin pagos de prueba ni otras monedas no hay notas; 1 de prueba en singular', async () => {
    stubFetch(() => jsonResponse(billingSummary()))
    const w = mountTab()
    await flushPromises()
    expect(w.find('[data-testid="billing-unconverted"]').exists()).toBe(false)
    expect(w.find('[data-testid="billing-test-excluded"]').exists()).toBe(false)

    stubFetch(() => jsonResponse(billingSummary({ income: { test_payments_excluded: 1 } })))
    const w2 = mountTab()
    await flushPromises()
    expect(w2.get('[data-testid="billing-test-excluded"]').text()).toBe(
      '1 pago de prueba no cuenta'
    )
  })

  it('mes sin movimientos: tarjetas a 0 y texto de vacío', async () => {
    stubFetch(() =>
      jsonResponse(
        billingSummary({
          income: {
            gross: '0.00',
            refunded: '0.00',
            net: '0.00',
            payments: 0,
            refunded_payments: 0,
          },
          costs: {
            twilio: { amount_usd: '0.0000', messages: 0, pending_price_messages: 0 },
            gemini: { amount_usd: '0.0000', calls: 0 },
            chartmetric: { amount_usd: '0.0000', calls: 0 },
            infra: { amount_usd: '0.0000', configured: false },
            total_usd: '0.0000',
          },
        })
      )
    )
    const w = mountTab()
    await flushPromises()
    expect(w.get('[data-testid="admin-state-empty"]').text()).toBe(
      'No hay ingresos ni gastos en este mes'
    )
    expect(w.get('[data-testid="billing-income"]').get('[data-testid="stat-value"]').text()).toBe(
      eur('0.00')
    )
  })

  it('cambiar de mes recarga el resumen y no la lista de pagos; tarjetas en carga', async () => {
    const pending = deferred()
    const { calls } = stubFetch((month) => {
      if (month === '2026-11') return pending.promise
      return jsonResponse(billingSummary())
    })
    const w = mountTab()
    await flushPromises()
    expect(calls(PAYMENTS_PATH)).toHaveLength(1)
    // No se puede avanzar a un mes futuro.
    expect(w.get('[data-testid="month-next"]').attributes('disabled')).toBeDefined()

    await w.get('[data-testid="month-prev"]').trigger('click')
    await flushPromises()
    expect(calls(SUMMARY_PATH).map((u) => u.searchParams.get('month'))).toEqual([
      null,
      '2026-11',
    ])
    expect(calls(PAYMENTS_PATH)).toHaveLength(1)
    expect(w.findAll('[data-testid="stat-loading"]')).toHaveLength(7)

    pending.resolve(
      jsonResponse(billingSummary({ month: '2026-11', income: { net: '42.00' } }))
    )
    await flushPromises()
    expect(w.findAll('[data-testid="stat-loading"]')).toHaveLength(0)
    expect(
      w.get('[data-testid="billing-income"]').get('[data-testid="stat-value"]').text()
    ).toBe(eur('42.00'))
  })

  it('una respuesta tardía de un mes anterior no pisa la del mes elegido', async () => {
    const pending: Record<string, ReturnType<typeof deferred>> = {}
    stubFetch((month) => {
      const d = deferred()
      pending[month ?? ''] = d
      return d.promise
    })
    const w = mountTab()
    await flushPromises()
    await w.get('[data-testid="month-prev"]').trigger('click')
    await flushPromises()

    pending['2026-11'].resolve(
      jsonResponse(billingSummary({ month: '2026-11', income: { net: '11.00' } }))
    )
    await flushPromises()
    // La primera carga (sin `month`) llega tarde: no pisa noviembre.
    pending[''].resolve(
      jsonResponse(billingSummary({ month: '2026-12', income: { net: '99.00' } }))
    )
    await flushPromises()

    expect(
      w.get('[data-testid="billing-income"]').get('[data-testid="stat-value"]').text()
    ).toBe(eur('11.00'))
  })

  it('error: AdminState con «Reintentar», que repite el mismo mes', async () => {
    let fail = true
    const { calls } = stubFetch(() =>
      fail
        ? jsonResponse({ success: false, error: { message: 'x', status_code: 500 } }, 500)
        : jsonResponse(billingSummary({ month: '2026-11' }))
    )
    const w = mountTab()
    await flushPromises()
    await w.get('[data-testid="month-prev"]').trigger('click')
    await flushPromises()

    expect(w.get('[data-testid="admin-state-error"]').text()).toContain(
      'No se ha podido cargar la facturación'
    )
    expect(w.find('[data-testid="billing-income"]').exists()).toBe(false)
    // La lista de pagos sigue visible: un fallo del resumen no la tapa.
    expect(w.find('[data-testid="payments-list"]').exists()).toBe(true)

    fail = false
    await w.get('[data-testid="admin-state-retry"]').trigger('click')
    await flushPromises()
    const months = calls(SUMMARY_PATH).map((u) => u.searchParams.get('month'))
    expect(months.slice(-2)).toEqual(['2026-11', '2026-11'])
    expect(w.find('[data-testid="admin-state-error"]').exists()).toBe(false)
    expect(w.find('[data-testid="billing-income"]').exists()).toBe(true)
  })

  it('400 invalid_month: en pantalla el texto i18n, no el del backend ni el código', async () => {
    stubFetch(() =>
      jsonResponse({ error: 'No se puede consultar un mes futuro', code: 'invalid_month' }, 400)
    )
    const w = mountTab()
    await flushPromises()
    const error = w.get('[data-testid="admin-state-error"]').text()
    expect(error).toContain('El mes elegido no es válido')
    expect(error).not.toContain('mes futuro')
    expect(error).not.toContain('invalid_month')
  })

  it('un reembolso desde la lista recarga el resumen del mes', async () => {
    const { calls } = stubFetch(() => jsonResponse(billingSummary()))
    const w = mountTab()
    await flushPromises()
    w.findComponent({ name: 'PaymentsList' }).vm.$emit('refunded')
    await flushPromises()
    expect(calls(SUMMARY_PATH)).toHaveLength(2)
  })
})

// Tipado de la fixture contra el contrato.
const _typed: AdminBillingSummary = billingSummary()
void _typed
