import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { useAuthStore } from '@/stores/auth'
import { jsonResponse } from '@/test/http'
import { adminSummary } from '@/test/twilioCosts'
import { aiCosts, chartmetricUsage } from '@/test/adminCosts'
import CostsTab from './CostsTab.vue'

const TWILIO = '/api/admin/twilio-costs/summary/'
const AI = '/api/admin/costs/ai/'
const CHARTMETRIC = '/api/admin/costs/chartmetric/'

const DiscrepanciesStub = defineComponent({
  name: 'TwilioDiscrepanciesPanel',
  props: { tour: { type: String, default: null } },
  emits: ['acknowledged', 'clearTour'],
  setup(_, { expose }) {
    expose({ reload: vi.fn() })
    return {}
  },
  template: '<div data-testid="discrepancies-stub" :data-tour="tour" />',
})

type Handlers = Partial<Record<string, (month: string | null) => Response | Promise<Response>>>

/** `fetch` por URL: las tres secciones piden en paralelo. */
function stubFetch(handlers: Handlers = {}) {
  const defaults: Required<Handlers> = {
    [TWILIO]: () => jsonResponse(adminSummary({ month: '2026-12' })),
    [AI]: () => jsonResponse(aiCosts()),
    [CHARTMETRIC]: () => jsonResponse(chartmetricUsage()),
  }
  const fn = vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input))
    const handler = handlers[url.pathname] ?? defaults[url.pathname]
    if (!handler) throw new Error(`URL inesperada: ${url}`)
    return handler(url.searchParams.get('month'))
  })
  vi.stubGlobal('fetch', fn)
  const months = (path: string) =>
    fn.mock.calls
      .map(([u]) => new URL(String(u)))
      .filter((u) => u.pathname === path)
      .map((u) => u.searchParams.get('month'))
  return { fn, months }
}

async function mountTab(props: { tour?: string | null; openDiscrepancies?: boolean } = {}) {
  const w = mount(CostsTab, {
    props,
    global: {
      plugins: [i18n],
      stubs: { TwilioCostsTourTable: true, TwilioDiscrepanciesPanel: DiscrepanciesStub },
    },
  })
  await flushPromises()
  return w
}

const error500 = () =>
  jsonResponse({ success: false, error: { message: 'x', status_code: 500 } }, 500)

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
  const auth = useAuthStore()
  auth.user = { email: 'me@x.es', is_superuser: true } as typeof auth.user
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date('2026-12-15T10:00:00Z'))
})

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('CostsTab', () => {
  it('cabecera con un único MonthPicker y las tres secciones en orden', async () => {
    stubFetch()
    const w = await mountTab()
    const header = w.get('[data-testid="admin-page-header"]')
    expect(header.text()).toContain('Costes')
    expect(header.text()).toContain('Twilio, IA (Gemini) y Chartmetric. Meses en UTC')
    expect(w.findAll('[data-testid="month-picker"]')).toHaveLength(1)
    expect(header.find('[data-testid="month-picker"]').exists()).toBe(true)
    expect(w.findAll('h2').map((h) => h.text())).toEqual([
      'Twilio (WhatsApp)',
      'IA (Gemini)',
      'Chartmetric',
    ])
  })

  it('el MonthPicker recarga las tres secciones con el mismo mes (UTC)', async () => {
    const { months } = stubFetch()
    const w = await mountTab()
    expect(months(TWILIO)).toEqual([null])
    expect(months(AI)).toEqual([null])
    expect(months(CHARTMETRIC)).toEqual([null])
    expect(w.get('[data-testid="month-next"]').attributes('disabled')).toBeDefined()

    await w.get('[data-testid="month-prev"]').trigger('click')
    await flushPromises()
    expect(months(TWILIO)).toEqual([null, '2026-11'])
    expect(months(AI)).toEqual([null, '2026-11'])
    expect(months(CHARTMETRIC)).toEqual([null, '2026-11'])
  })

  it('mes inicial del servidor: primera carga sin month, sin segunda carga y «›» topado', async () => {
    // El reloj del cliente va adelantado (15 dic) y el servidor sigue en noviembre.
    const { months } = stubFetch({
      [TWILIO]: () => jsonResponse(adminSummary({ month: '2026-11' })),
      [AI]: () => jsonResponse(aiCosts({ month: '2026-11' })),
      [CHARTMETRIC]: () => jsonResponse(chartmetricUsage({ month: '2026-11' })),
    })
    const w = await mountTab()
    expect(months(TWILIO)).toEqual([null])
    expect(months(AI)).toEqual([null])
    expect(months(CHARTMETRIC)).toEqual([null])
    expect(w.get('[data-testid="month-label"]').text()).toBe('noviembre 2026')
    expect(w.get('[data-testid="month-next"]').attributes('disabled')).toBeDefined()

    await w.get('[data-testid="month-next"]').trigger('click')
    await flushPromises()
    expect(months(AI)).toEqual([null])

    await w.get('[data-testid="month-prev"]').trigger('click')
    await flushPromises()
    expect(months(AI)).toEqual([null, '2026-10'])
    expect(months(TWILIO)).toEqual([null, '2026-10'])
    expect(months(CHARTMETRIC)).toEqual([null, '2026-10'])
  })

  it('el mes del servidor se adopta con la primera respuesta aunque otra sección tarde', async () => {
    let releaseTwilio: (r: Response) => void = () => {}
    const { months } = stubFetch({
      [TWILIO]: () =>
        new Promise<Response>((resolve) => {
          releaseTwilio = resolve
        }),
    })
    const w = await mountTab()
    expect(w.get('[data-testid="month-label"]').text()).toBe('diciembre 2026')
    releaseTwilio(jsonResponse(adminSummary({ month: '2026-12' })))
    await flushPromises()
    expect(months(TWILIO)).toEqual([null])
    expect(w.find('[data-testid="card-totalMonth"]').exists()).toBe(true)
  })

  it('al cambiar de mes las tarjetas de las tres secciones pasan a esqueleto', async () => {
    const hang = () => new Promise<Response>(() => {})
    let first = true
    const pick = (ok: () => Response) => () => (first ? ok() : hang())
    stubFetch({
      [TWILIO]: pick(() => jsonResponse(adminSummary({ month: '2026-12' }))),
      [AI]: pick(() => jsonResponse(aiCosts())),
      [CHARTMETRIC]: pick(() => jsonResponse(chartmetricUsage())),
    })
    const w = await mountTab()
    first = false
    await w.get('[data-testid="month-prev"]').trigger('click')
    await flushPromises()
    for (const id of ['card-totalMonth', 'ai-card-cost', 'chartmetric-card-calls']) {
      expect(w.get(`[data-testid="${id}"]`).find('[data-testid="stat-loading"]').exists()).toBe(
        true
      )
    }
  })

  it('un error en IA no oculta Twilio ni Chartmetric, y su reintento solo recarga IA', async () => {
    let aiFails = true
    const { months } = stubFetch({
      [AI]: () => (aiFails ? error500() : jsonResponse(aiCosts())),
    })
    const w = await mountTab()
    const ai = w.get('[data-testid="costs-ai"]')
    expect(ai.get('[data-testid="admin-state-error"]').text()).toContain(
      'No se han podido cargar los costes de IA'
    )
    expect(w.find('[data-testid="card-totalMonth"]').exists()).toBe(true)
    expect(w.findAll('[data-testid="chartmetric-endpoint-row"]')).toHaveLength(2)
    expect(w.get('[data-testid="costs-twilio"]').find('[data-testid="admin-state-error"]').exists()).toBe(false)

    aiFails = false
    await ai.get('[data-testid="admin-state-retry"]').trigger('click')
    await flushPromises()
    // La primera fue sin `month`; el reintento pide ya el mes del servidor adoptado.
    expect(months(AI)).toEqual([null, '2026-12'])
    expect(months(TWILIO)).toEqual([null])
    expect(months(CHARTMETRIC)).toEqual([null])
    expect(w.findAll('[data-testid="ai-feature-row"]')).toHaveLength(3)
  })

  it('un error en Twilio no oculta IA ni Chartmetric', async () => {
    stubFetch({ [TWILIO]: error500 })
    const w = await mountTab()
    expect(
      w.get('[data-testid="costs-twilio"] [data-testid="admin-state-error"]').text()
    ).toContain('No se han podido cargar los costes')
    expect(w.find('[data-testid="ai-card-cost"]').exists()).toBe(true)
    expect(w.find('[data-testid="chartmetric-card-calls"]').exists()).toBe(true)
  })

  it('estados vacíos de IA (sin registro) y Chartmetric (sin configurar)', async () => {
    stubFetch({
      [AI]: () =>
        jsonResponse(
          aiCosts({
            tracking_since: null,
            totals: { ...aiCosts().totals, calls: 0, failed_calls: 0 },
            by_feature: [],
            by_model: [],
            top_tours: [],
          })
        ),
      [CHARTMETRIC]: () =>
        jsonResponse(
          chartmetricUsage({
            configured: false,
            totals: { calls: 0, errors: 0, rate_limited: 0 },
            by_endpoint: [],
            daily: [],
          })
        ),
    })
    const w = await mountTab()
    expect(w.get('[data-testid="costs-ai"] [data-testid="admin-state-empty"]').text()).toBe(
      'El registro de uso de IA empieza con este despliegue'
    )
    expect(
      w.get('[data-testid="costs-chartmetric"] [data-testid="admin-state-empty"]').text()
    ).toBe('Chartmetric no está configurado en este entorno')
    expect(w.find('[data-testid="card-totalMonth"]').exists()).toBe(true)
  })

  it('discrepancias plegadas por defecto con el contador visible', async () => {
    stubFetch()
    const w = await mountTab()
    const section = w.get('[data-testid="discrepancies-section"]')
    expect(section.text()).toContain('Discrepancias de facturación')
    expect(section.get('[data-testid="collapsible-toggle"]').attributes('aria-expanded')).toBe(
      'false'
    )
    expect(section.get('[data-testid="collapsible-count"]').text()).toBe('3')
    expect(w.find('[data-testid="discrepancies-stub"]').exists()).toBe(false)
  })

  it('?tour= abre las discrepancias filtradas y reenvía clearTour', async () => {
    stubFetch()
    const w = await mountTab({ tour: 'T1', openDiscrepancies: true })
    expect(
      w.get('[data-testid="discrepancies-section"] [data-testid="collapsible-toggle"]').attributes(
        'aria-expanded'
      )
    ).toBe('true')
    expect(w.get('[data-testid="discrepancies-stub"]').attributes('data-tour')).toBe('T1')
    w.getComponent(DiscrepanciesStub).vm.$emit('clearTour')
    expect(w.emitted('clearTour')).toHaveLength(1)
  })
})
