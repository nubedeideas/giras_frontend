import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent } from 'vue'
import { createPinia, setActivePinia } from 'pinia'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import i18n from '@/i18n'
import { useAuthStore } from '@/stores/auth'
import { jsonResponse } from '@/test/http'
import { adminSummary } from '@/test/twilioCosts'
import { aiCosts, chartmetricUsage, monthPeriod, rangePeriod } from '@/test/adminCosts'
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

type Handlers = Partial<Record<string, (q: URLSearchParams) => Response | Promise<Response>>>

/** Respuesta por defecto según la query: rango → `period` de rango; mes → ese mes. */
function periodOf(q: URLSearchParams) {
  const from = q.get('from')
  const to = q.get('to')
  if (from && to) return { month: null, period: rangePeriod(from, to) }
  const month = q.get('month') ?? '2026-12'
  return { month, period: monthPeriod(month) }
}

/** `fetch` por URL: las tres secciones piden en paralelo. */
function stubFetch(handlers: Handlers = {}) {
  const defaults: Required<Handlers> = {
    // Twilio sin bloque `period` por defecto (backend anterior): se comporta por mes.
    [TWILIO]: (q) => jsonResponse(adminSummary({ month: q.get('month') ?? '2026-12' })),
    [AI]: (q) => jsonResponse(aiCosts(periodOf(q))),
    [CHARTMETRIC]: (q) => jsonResponse(chartmetricUsage(periodOf(q))),
  }
  const fn = vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input))
    const handler = handlers[url.pathname] ?? defaults[url.pathname]
    if (!handler) throw new Error(`URL inesperada: ${url}`)
    return handler(url.searchParams)
  })
  vi.stubGlobal('fetch', fn)
  const queries = (path: string) =>
    fn.mock.calls
      .map(([u]) => new URL(String(u)))
      .filter((u) => u.pathname === path)
      .map((u) => u.search.replace(/^\?/, ''))
  const months = (path: string) =>
    fn.mock.calls
      .map(([u]) => new URL(String(u)))
      .filter((u) => u.pathname === path)
      .map((u) => u.searchParams.get('month'))
  return { fn, months, queries }
}

let router: Router

async function mountTab(
  props: { tour?: string | null; openDiscrepancies?: boolean } = {},
  path = '/admin?tab=costs'
) {
  router = createRouter({
    history: createMemoryHistory(),
    routes: [{ path: '/admin', component: { template: '<div />' } }],
  })
  await router.push(path)
  await router.isReady()
  const w = mount(CostsTab, {
    props,
    global: {
      plugins: [i18n, router],
      stubs: { TwilioCostsTourTable: true, TwilioDiscrepanciesPanel: DiscrepanciesStub },
    },
  })
  await flushPromises()
  return w
}

async function choosePreset(w: Awaited<ReturnType<typeof mountTab>>, value: string) {
  await w.get('[data-testid="period-preset"]').setValue(value)
  await flushPromises()
}

const error500 = () =>
  jsonResponse({ success: false, error: { message: 'x', status_code: 500 } }, 500)

/** Último elemento (sin `Array.prototype.at`: el `lib` de TS es anterior a ES2022). */
const last = <T>(xs: T[] | undefined): T | undefined => xs?.[xs.length - 1]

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
  it('cabecera con el selector de periodo (Mes + MonthPicker) y las tres secciones en orden', async () => {
    stubFetch()
    const w = await mountTab()
    const header = w.get('[data-testid="admin-page-header"]')
    expect(header.text()).toContain('Costes')
    expect(header.text()).toContain('Twilio, IA (Gemini) y Chartmetric. Fechas en UTC')
    expect(header.find('[data-testid="costs-period-picker"]').exists()).toBe(true)
    expect(
      (header.get('[data-testid="period-preset"]').element as HTMLSelectElement).value
    ).toBe('month')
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
    const serverNov = (q: URLSearchParams) => {
      const month = q.get('month') ?? '2026-11'
      return { month, period: monthPeriod(month, '2026-11-30') }
    }
    const { months } = stubFetch({
      [TWILIO]: (q) => jsonResponse(adminSummary({ month: q.get('month') ?? '2026-11' })),
      [AI]: (q) => jsonResponse(aiCosts(serverNov(q))),
      [CHARTMETRIC]: (q) => jsonResponse(chartmetricUsage(serverNov(q))),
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
  it('?month= de la URL: las tres secciones piden ese mes desde el principio', async () => {
    const { queries } = stubFetch()
    const w = await mountTab({}, '/admin?tab=costs&month=2026-10')
    for (const path of [TWILIO, AI, CHARTMETRIC]) expect(queries(path)).toEqual(['month=2026-10'])
    expect(w.get('[data-testid="month-label"]').text()).toBe('octubre 2026')
    // Tope del selector: el mes del servidor (`period.today`), no el de la URL.
    expect(w.get('[data-testid="month-next"]').attributes('disabled')).toBeUndefined()
  })

  it('?from&to de la URL: piden el rango, se reconoce el atajo y las etiquetas dicen «del periodo»', async () => {
    const { queries } = stubFetch({
      [TWILIO]: (q) =>
        jsonResponse(
          adminSummary({
            month: null,
            period: rangePeriod(q.get('from') ?? '', q.get('to') ?? ''),
          })
        ),
    })
    const w = await mountTab({}, '/admin?tab=costs&from=2026-11-16&to=2026-12-15')
    for (const path of [TWILIO, AI, CHARTMETRIC]) {
      expect(queries(path)).toEqual(['from=2026-11-16&to=2026-12-15'])
    }
    // El atajo se detecta con el día del servidor de la primera respuesta.
    expect(
      (w.get('[data-testid="period-preset"]').element as HTMLSelectElement).value
    ).toBe('last30')
    expect(w.find('[data-testid="month-picker"]').exists()).toBe(false)
    expect(w.get('[data-testid="card-totalMonth"]').text()).toContain('Coste del periodo')
    expect(w.get('[data-testid="card-totalMonth"]').text()).toContain(
      'frente al periodo anterior'
    )
    expect(w.get('[data-testid="ai-card-cost"]').text()).toContain('Coste del periodo')
    expect(w.get('[data-testid="chartmetric-card-calls"]').text()).toContain(
      'Llamadas del periodo'
    )
  })

  it('sin today del servidor solo está activo «Mes»; luego, los atajos', async () => {
    let release: (r: Response) => void = () => {}
    const hang = () =>
      new Promise<Response>((resolve) => {
        release = resolve
      })
    stubFetch({ [TWILIO]: hang, [AI]: hang, [CHARTMETRIC]: hang })
    const w = await mountTab()
    const options = () =>
      w
        .findAll('[data-testid="period-preset"] option')
        .filter((o) => !(o.element as HTMLOptionElement).disabled)
        .map((o) => (o.element as HTMLOptionElement).value)
    expect(options()).toEqual(['month'])
    release(jsonResponse(chartmetricUsage()))
    await flushPromises()
    expect(options()).toEqual(['month', 'last30', 'last90', 'ytd', 'custom'])
  })

  it('cambiar de periodo recarga las tres secciones y actualiza la URL conservando tour y section', async () => {
    const { queries } = stubFetch()
    const w = await mountTab(
      { tour: 'T1', openDiscrepancies: true },
      '/admin?tab=costs&tour=T1&section=discrepancies'
    )
    await choosePreset(w, 'last90')
    for (const path of [TWILIO, AI, CHARTMETRIC]) {
      expect(queries(path)).toEqual(['', 'from=2026-09-17&to=2026-12-15'])
    }
    expect(router.currentRoute.value.query).toEqual({
      tab: 'costs',
      tour: 'T1',
      section: 'discrepancies',
      from: '2026-09-17',
      to: '2026-12-15',
    })
    expect(w.get('[data-testid="period-range-label"]').text()).not.toBe('')

    await choosePreset(w, 'month')
    for (const path of [TWILIO, AI, CHARTMETRIC]) {
      expect(queries(path)).toEqual(['', 'from=2026-09-17&to=2026-12-15', 'month=2026-12'])
    }
    expect(router.currentRoute.value.query).toEqual({
      tab: 'costs',
      tour: 'T1',
      section: 'discrepancies',
      month: '2026-12',
    })

    await w.get('[data-testid="month-prev"]').trigger('click')
    await flushPromises()
    expect(last(queries(AI))).toBe('month=2026-11')
    expect(router.currentRoute.value.query.month).toBe('2026-11')
  })

  it('«Este año» con el día del servidor: del 1 de enero a hoy', async () => {
    const { queries } = stubFetch()
    const w = await mountTab()
    await choosePreset(w, 'ytd')
    expect(last(queries(CHARTMETRIC))).toBe('from=2026-01-01&to=2026-12-15')
  })

  it('«Personalizado»: rango invertido muestra el error y no pide nada; uno válido recarga', async () => {
    const { fn, queries } = stubFetch()
    const w = await mountTab()
    await choosePreset(w, 'custom')
    // Elegir «Personalizado» no pide nada: parte del mes actual (1 dic..hoy del servidor).
    const calls = fn.mock.calls.length
    expect(calls).toBe(3)

    const from = w.get('[data-testid="period-from"]')
    const to = w.get('[data-testid="period-to"]')
    expect((from.element as HTMLInputElement).value).toBe('2026-12-01')
    expect((to.element as HTMLInputElement).value).toBe('2026-12-15')
    expect(to.attributes('max')).toBe('2026-12-15')
    await to.setValue('2026-11-30')
    await flushPromises()
    expect(w.get('[data-testid="period-error"]').text()).toBe(
      'La fecha de inicio es posterior a la de fin'
    )
    expect(fn.mock.calls.length).toBe(calls)

    await from.setValue('2026-11-20')
    await flushPromises()
    expect(w.find('[data-testid="period-error"]').exists()).toBe(false)
    for (const path of [TWILIO, AI, CHARTMETRIC]) {
      expect(last(queries(path))).toBe('from=2026-11-20&to=2026-11-30')
    }
    // Sigue en «Personalizado» aunque el rango pudiera coincidir con un atajo.
    expect(
      (w.get('[data-testid="period-preset"]').element as HTMLSelectElement).value
    ).toBe('custom')
  })

  it('periodo no válido en la URL: no se pide, se avisa y se carga el mes del servidor', async () => {
    const { queries } = stubFetch()
    const w = await mountTab({}, '/admin?tab=costs&from=2026-12-10&to=2026-12-01&tour=T1')
    for (const path of [TWILIO, AI, CHARTMETRIC]) expect(queries(path)).toEqual([''])
    expect(w.get('[data-testid="costs-invalid-period"]').text()).toBe('Ese periodo no es válido')
    expect(router.currentRoute.value.query).toEqual({ tab: 'costs', tour: 'T1' })
    expect(w.get('[data-testid="month-label"]').text()).toBe('diciembre 2026')
  })

  it('400 del backend con el periodo de la URL: aviso sin código y vuelta al mes del servidor', async () => {
    const invalid = () =>
      jsonResponse({ error: 'No se puede consultar un periodo futuro', code: 'invalid_range' }, 400)
    const { queries } = stubFetch({
      [TWILIO]: (q) =>
        q.get('from') ? invalid() : jsonResponse(adminSummary({ month: '2026-12' })),
      [AI]: (q) => (q.get('from') ? invalid() : jsonResponse(aiCosts())),
      [CHARTMETRIC]: (q) => (q.get('from') ? invalid() : jsonResponse(chartmetricUsage())),
    })
    const w = await mountTab({}, '/admin?tab=costs&from=2026-12-01&to=2026-12-31')
    expect(queries(AI)).toEqual(['from=2026-12-01&to=2026-12-31', ''])
    expect(queries(TWILIO)).toEqual(['from=2026-12-01&to=2026-12-31', ''])
    const notice = w.get('[data-testid="costs-invalid-period"]')
    expect(notice.text()).toBe('Ese periodo no es válido')
    expect(w.text()).not.toContain('invalid_range')
    expect(w.find('[data-testid="admin-state-error"]').exists()).toBe(false)
    expect(router.currentRoute.value.query).toEqual({ tab: 'costs' })
  })
})
