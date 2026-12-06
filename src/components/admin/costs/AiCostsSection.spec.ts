import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { aiCosts } from '@/test/adminCosts'
import { normSpaces as norm } from '@/test/twilioCosts'
import { formatMoney } from '@/utils/money'
import AiCostsSection from './AiCostsSection.vue'

const usd = (n: string) => norm(formatMoney(n, 'USD', 'es'))

function stubFetch(handler: (month: string | null) => Response | Promise<Response>) {
  const fn = vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input))
    if (url.pathname === '/api/admin/costs/ai/') return handler(url.searchParams.get('month'))
    throw new Error(`URL inesperada: ${url}`)
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

async function mountSection(month = '2026-12') {
  const w = mount(AiCostsSection, {
    props: { period: { kind: 'month' as const, month } },
    global: { plugins: [i18n] },
  })
  await flushPromises()
  return w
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

describe('AiCostsSection', () => {
  it('tarjetas: coste con delta, llamadas con fallidas y tokens', async () => {
    stubFetch(() => jsonResponse(aiCosts()))
    const w = await mountSection()
    const card = (k: string) => w.get(`[data-testid="ai-card-${k}"]`)

    expect(card('cost').text()).toContain('Coste del mes')
    expect(norm(card('cost').get('[data-testid="stat-value"]').text())).toBe(usd('0.045'))
    expect(norm(card('cost').get('[data-testid="stat-sub"]').text())).toBe(
      `+${usd('0.03')} frente al mes anterior`
    )
    expect(card('calls').get('[data-testid="stat-value"]').text()).toBe('12')
    expect(card('calls').get('[data-testid="stat-sub"]').text()).toBe('1 fallida')
    // Entrada + salida + razonamiento; el razonamiento va sumado a la salida.
    expect(card('tokens').get('[data-testid="stat-value"]').text()).toBe('130.000')
    expect(card('tokens').get('[data-testid="stat-sub"]').text()).toBe(
      'Entrada 120.000 · caché 20.000 · salida 10.000'
    )
    expect(w.get('[data-testid="tracking-since"]').text()).toBe('Registro desde el 5 dic 2026')
    expect(w.get('[data-testid="tracking-since"] .font-time').text()).toBe('5 dic 2026')
  })

  it('tabla por función con etiquetas traducidas; una clave nueva cae en «Otras»', async () => {
    stubFetch(() =>
      jsonResponse(
        aiCosts({
          by_feature: [
            { feature: 'role_groups', calls: 1, total_tokens: 1000, cost_usd: '0.001000' },
            { feature: 'audience_suggestions', calls: 1, total_tokens: 1000, cost_usd: '0.001' },
            { feature: 'algo_nuevo', calls: 1, total_tokens: 1000, cost_usd: '0.001' },
          ],
        })
      )
    )
    const w = await mountSection()
    const labels = w.findAll('[data-testid="ai-feature-row"] th').map((th) => th.text())
    expect(labels).toEqual(['Grupos por rol', 'Sugerencias de audiencia', 'Otras'])
    expect(w.text()).not.toContain('algo_nuevo')
  })

  it('tabla por modelo con precios por millón y top giras', async () => {
    stubFetch(() => jsonResponse(aiCosts()))
    const w = await mountSection()
    const models = w.findAll('[data-testid="ai-model-row"]')
    expect(models).toHaveLength(2)
    expect(models[0].text()).toContain('gemini-2.5-flash')
    expect(models[0].get('[data-testid="ai-model-price"]').text()).toBe(
      '0,3 $ entrada · 2,5 $ salida por millón'
    )
    const tours = w.findAll('[data-testid="ai-tour-row"]')
    expect(tours).toHaveLength(2)
    expect(norm(tours[0].text())).toContain('Gira Norte')
    expect(norm(tours[0].text())).toContain('tm@x.es')
    expect(norm(tours[0].text())).toContain(usd('0.035'))
    expect(tours[1].text()).toContain('—')
  })

  it('top giras: como mucho 20', async () => {
    const many = Array.from({ length: 25 }, (_, i) => ({
      tour_uuid: `T${i}`,
      tour_name: `Gira ${i}`,
      artist_name: 'A',
      owner_email: null,
      calls: 1,
      cost_usd: '0.001',
    }))
    stubFetch(() => jsonResponse(aiCosts({ top_tours: many })))
    const w = await mountSection()
    expect(w.findAll('[data-testid="ai-tour-row"]')).toHaveLength(20)
  })

  it('sin registro (tracking_since nulo y sin llamadas): estado vacío propio', async () => {
    stubFetch(() =>
      jsonResponse(
        aiCosts({
          tracking_since: null,
          totals: { ...aiCosts().totals, calls: 0, failed_calls: 0 },
          by_feature: [],
          by_model: [],
          top_tours: [],
        })
      )
    )
    const w = await mountSection()
    expect(w.get('[data-testid="admin-state-empty"]').text()).toBe(
      'El registro de uso de IA empieza con este despliegue'
    )
    expect(w.find('[data-testid="ai-card-cost"]').exists()).toBe(false)
  })

  it('llamadas de backfill con tracking_since nulo: se pintan los datos', async () => {
    stubFetch(() => jsonResponse(aiCosts({ tracking_since: null })))
    const w = await mountSection()
    expect(w.find('[data-testid="admin-state-empty"]').exists()).toBe(false)
    expect(w.find('[data-testid="tracking-since"]').exists()).toBe(false)
    expect(w.findAll('[data-testid="ai-feature-row"]')).toHaveLength(3)
  })

  it('mes con registro pero sin llamadas: tarjetas a 0 y aviso sin tablas', async () => {
    stubFetch(() =>
      jsonResponse(
        aiCosts({
          totals: { ...aiCosts().totals, calls: 0, failed_calls: 0, cost_usd: '0' },
          by_feature: [],
          by_model: [],
          top_tours: [],
        })
      )
    )
    const w = await mountSection()
    expect(w.get('[data-testid="ai-no-calls"]').text()).toBe('No hay llamadas a la IA en este mes')
    expect(w.find('[data-testid="ai-by-feature"]').exists()).toBe(false)
  })

  it('error: mensaje traducido y «Reintentar» repite el mismo mes', async () => {
    let fail = true
    const fn = stubFetch(() =>
      fail
        ? jsonResponse({ error: 'Mes futuro', code: 'invalid_month' }, 400)
        : jsonResponse(aiCosts({ month: '2026-11' }))
    )
    const w = await mountSection('2026-11')
    const err = w.get('[data-testid="admin-state-error"]')
    expect(err.text()).toContain('Ese periodo no es válido')
    expect(err.text()).not.toContain('Mes futuro')
    // Un 400 con periodo explícito se avisa a `CostsTab` (vuelve al mes del servidor).
    expect(w.emitted('invalidPeriod')).toEqual([['m:2026-11']])
    expect(err.text()).not.toContain('invalid_month')

    fail = false
    await err.get('[data-testid="admin-state-retry"]').trigger('click')
    await flushPromises()
    const months = fn.mock.calls.map(([u]) => new URL(String(u)).searchParams.get('month'))
    expect(months).toEqual(['2026-11', '2026-11'])
    expect(w.find('[data-testid="admin-state-error"]').exists()).toBe(false)
  })

  it('guardia de respuesta obsoleta y tarjetas en esqueleto al cambiar de mes', async () => {
    const pending: Record<string, (r: Response) => void> = {}
    stubFetch((month) => {
      if (month === '2026-12') return jsonResponse(aiCosts())
      return new Promise<Response>((resolve) => {
        pending[month ?? ''] = resolve
      })
    })
    const w = await mountSection()
    await w.setProps({ period: { kind: 'month', month: '2026-11' } })
    await flushPromises()
    expect(w.get('[data-testid="ai-card-cost"]').find('[data-testid="stat-loading"]').exists()).toBe(
      true
    )
    expect(w.find('[data-testid="ai-by-feature"]').exists()).toBe(false)

    await w.setProps({ period: { kind: 'month', month: '2026-10' } })
    await flushPromises()
    pending['2026-10'](
      jsonResponse(aiCosts({ month: '2026-10', totals: { ...aiCosts().totals, calls: 7 } }))
    )
    await flushPromises()
    // Llega tarde la de noviembre: no pisa octubre.
    pending['2026-11'](
      jsonResponse(aiCosts({ month: '2026-11', totals: { ...aiCosts().totals, calls: 99 } }))
    )
    await flushPromises()
    expect(w.get('[data-testid="ai-card-calls"] [data-testid="stat-value"]').text()).toBe('7')
  })
})
