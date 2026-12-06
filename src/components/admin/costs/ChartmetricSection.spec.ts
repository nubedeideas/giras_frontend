import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { jsonResponse } from '@/test/http'
import { chartmetricUsage, rangePeriod } from '@/test/adminCosts'
import { normSpaces as norm } from '@/test/twilioCosts'
import { formatMoney } from '@/utils/money'
import { formatPeriodDay } from '@/utils/adminPeriod'
import ChartmetricSection from './ChartmetricSection.vue'

const usd = (n: string) => norm(formatMoney(n, 'USD', 'es'))

function stubFetch(handler: (month: string | null) => Response | Promise<Response>) {
  const fn = vi.fn<typeof fetch>(async (input) => {
    const url = new URL(String(input))
    if (url.pathname === '/api/admin/costs/chartmetric/') {
      return handler(url.searchParams.get('month'))
    }
    throw new Error(`URL inesperada: ${url}`)
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

async function mountSection(month = '2026-12') {
  const w = mount(ChartmetricSection, {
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

describe('ChartmetricSection', () => {
  it('tarjetas: llamadas frente al mes anterior, errores y 429 en rojo, coste por llamada', async () => {
    stubFetch(() => jsonResponse(chartmetricUsage()))
    const w = await mountSection()
    const value = (k: string) => w.get(`[data-testid="chartmetric-card-${k}"] [data-testid="stat-value"]`)
    const sub = (k: string) => w.get(`[data-testid="chartmetric-card-${k}"] [data-testid="stat-sub"]`)

    expect(w.get('[data-testid="chartmetric-card-calls"]').text()).toContain('Llamadas del mes')
    expect(value('calls').text()).toBe('40')
    expect(sub('calls').text()).toBe('+15 frente al mes anterior')
    expect(value('errors').text()).toBe('3')
    expect(value('errors').attributes('data-tone')).toBe('negative')
    expect(value('rateLimited').text()).toBe('1')
    expect(value('rateLimited').attributes('data-tone')).toBe('negative')
    expect(norm(value('costPerCall').text())).toBe(norm(formatMoney('0.5750', 'USD', 'es', 4)))
    expect(norm(sub('costPerCall').text())).toBe(`Cuota de ${usd('23.0000')} al mes`)
  })

  it('cuota sin configurar: «—» y «Cuota sin configurar» solo con fee_configured_usd nulo', async () => {
    stubFetch(() =>
      jsonResponse(
        chartmetricUsage({
          fee_usd: null,
          fee_configured_usd: null,
          monthly_fee_usd: null,
          cost_per_call_usd: null,
        })
      )
    )
    const w = await mountSection()
    const card = w.get('[data-testid="chartmetric-card-costPerCall"]')
    expect(card.get('[data-testid="stat-value"]').text()).toBe('—')
    expect(card.get('[data-testid="stat-sub"]').text()).toBe('Cuota sin configurar')
  })

  it('cuota configurada sin nada imputado (fee_usd 0): «Sin cuota imputada»', async () => {
    stubFetch(() =>
      jsonResponse(
        chartmetricUsage({
          month: '2026-10',
          fee_usd: '0.0000',
          // `monthly_fee_usd` (obsoleto) sale nulo aquí: no se usa.
          monthly_fee_usd: null,
          cost_per_call_usd: null,
          totals: { calls: 0, errors: 0, rate_limited: 0 },
          by_endpoint: [],
          daily: [],
        })
      )
    )
    const w = await mountSection('2026-10')
    const card = w.get('[data-testid="chartmetric-card-costPerCall"]')
    expect(card.get('[data-testid="stat-value"]').text()).toBe('—')
    expect(card.get('[data-testid="stat-sub"]').text()).toBe('Sin cuota imputada (sin llamadas)')
  })

  it('rango: cuota prorrateada, «del periodo», periodo anterior y barras por semana', async () => {
    const period = rangePeriod('2026-09-17', '2026-12-15')
    stubFetch(() =>
      jsonResponse(
        chartmetricUsage({
          month: null,
          period,
          fee_usd: '68.2581',
          cost_per_call_usd: '1.7065',
          daily: [
            { date: '2026-09-17', calls: 4 },
            { date: '2026-12-05', calls: 10 },
            { date: '2026-12-07', calls: 26 },
          ],
        })
      )
    )
    const w = mount(ChartmetricSection, {
      props: { period: { kind: 'range' as const, from: period.from, to: period.to } },
      global: { plugins: [i18n] },
    })
    await flushPromises()
    const card = (k: string) => w.get(`[data-testid="chartmetric-card-${k}"]`)
    expect(card('calls').text()).toContain('Llamadas del periodo')
    const callsSub = card('calls').get('[data-testid="stat-sub"]')
    expect(callsSub.text()).toBe('+15 frente al periodo anterior')
    const day = (d: string, f?: string) => formatPeriodDay(d, 'es', f)
    expect(callsSub.attributes('title')).toBe(
      `Periodo anterior: del ${day('2026-06-19')} al ${day('2026-09-16')}`
    )
    expect(norm(card('costPerCall').get('[data-testid="stat-sub"]').text())).toBe(
      `Cuota prorrateada por días: ${usd('23.0000')} al mes`
    )
    expect(norm(card('costPerCall').get('[data-testid="stat-value"]').text())).toBe(
      norm(formatMoney('1.7065', 'USD', 'es', 4))
    )
    // 90 días → semanas ISO: 17 sept (jueves) es la primera barra, recortada.
    expect(w.text()).toContain('Por semana')
    const bars = w.findAll('[data-testid="chartmetric-daily-bar"]')
    expect(bars).toHaveLength(14)
    expect(bars[0].element.parentElement?.getAttribute('title')).toBe(
      `${day('2026-09-17', 'd LLL')} – ${day('2026-09-20', 'd LLL')}: 4 llamadas`
    )
  })

  it('tabla por endpoint ordenada por llamadas, cifras en font-time y % del total', async () => {
    stubFetch(() => jsonResponse(chartmetricUsage()))
    const w = await mountSection()
    const rows = w.findAll('[data-testid="chartmetric-endpoint-row"]')
    expect(rows.map((r) => r.get('th').text())).toEqual(['GET /artist/{id}', 'GET /search'])
    expect(rows[0].get('th').classes()).not.toContain('font-time')
    const cells = rows[0].findAll('td')
    expect(cells.map((c) => norm(c.text()))).toEqual(['30', '3', '1', '75,0 %'])
    expect(cells.every((c) => c.classes().includes('font-time'))).toBe(true)
    expect(norm(rows[1].get('[data-testid="chartmetric-endpoint-share"]').text())).toBe('25,0 %')
  })

  it('serie diaria: una barra por día hasta hoy, con title y tabla para lectores de pantalla', async () => {
    stubFetch(() => jsonResponse(chartmetricUsage()))
    const w = await mountSection()
    const bars = w.findAll('[data-testid="chartmetric-daily-bar"]')
    // 1-15 de diciembre (hoy, UTC).
    expect(bars).toHaveLength(15)
    expect(bars[6].classes()).toContain('bg-olive')
    expect(bars[6].attributes('style')).toContain('height: 100%')
    expect(bars[0].classes()).toContain('bg-line')
    expect(bars[0].classes()).not.toContain('bg-olive')
    expect(bars[4].element.parentElement?.getAttribute('title')).toBe('5 dic: 10 llamadas')
    expect(w.get('[data-testid="chartmetric-daily-bars"]').attributes('aria-hidden')).toBe('true')

    const table = w.get('[data-testid="chartmetric-daily-table"]')
    expect(table.classes()).toContain('sr-only')
    expect(table.findAll('tbody tr')).toHaveLength(15)
  })

  it('configured=false sin llamadas: «Chartmetric no está configurado en este entorno»', async () => {
    stubFetch(() =>
      jsonResponse(
        chartmetricUsage({
          configured: false,
          tracking_since: null,
          totals: { calls: 0, errors: 0, rate_limited: 0 },
          by_endpoint: [],
          daily: [],
        })
      )
    )
    const w = await mountSection()
    expect(w.get('[data-testid="admin-state-empty"]').text()).toBe(
      'Chartmetric no está configurado en este entorno'
    )
    expect(w.find('[data-testid="chartmetric-card-calls"]').exists()).toBe(false)
  })

  it('configured=false con llamadas registradas: aviso y datos', async () => {
    stubFetch(() => jsonResponse(chartmetricUsage({ configured: false })))
    const w = await mountSection()
    expect(w.get('[data-testid="chartmetric-not-configured-note"]').text()).toBe(
      'Chartmetric no está configurado en este entorno'
    )
    expect(w.findAll('[data-testid="chartmetric-endpoint-row"]')).toHaveLength(2)
  })

  it('mes sin llamadas: aviso sin tablas', async () => {
    stubFetch(() =>
      jsonResponse(
        chartmetricUsage({
          totals: { calls: 0, errors: 0, rate_limited: 0 },
          by_endpoint: [],
          daily: [],
          cost_per_call_usd: null,
        })
      )
    )
    const w = await mountSection()
    expect(w.get('[data-testid="chartmetric-no-calls"]').text()).toBe(
      'No hay llamadas a Chartmetric en este mes'
    )
    expect(w.find('[data-testid="chartmetric-by-endpoint"]').exists()).toBe(false)
    expect(w.get('[data-testid="chartmetric-card-costPerCall"] [data-testid="stat-value"]').text()).toBe('—')
  })

  it('guardia de respuesta obsoleta y tarjetas en esqueleto al cambiar de mes', async () => {
    const pending: Record<string, (r: Response) => void> = {}
    stubFetch((month) => {
      if (month === '2026-12') return jsonResponse(chartmetricUsage())
      return new Promise<Response>((resolve) => {
        pending[month ?? ''] = resolve
      })
    })
    const w = await mountSection()
    await w.setProps({ period: { kind: 'month', month: '2026-11' } })
    await flushPromises()
    expect(
      w.get('[data-testid="chartmetric-card-calls"]').find('[data-testid="stat-loading"]').exists()
    ).toBe(true)
    expect(w.find('[data-testid="chartmetric-by-endpoint"]').exists()).toBe(false)

    await w.setProps({ period: { kind: 'month', month: '2026-10' } })
    await flushPromises()
    pending['2026-10'](
      jsonResponse(
        chartmetricUsage({ month: '2026-10', totals: { calls: 7, errors: 0, rate_limited: 0 } })
      )
    )
    await flushPromises()
    // Llega tarde la de noviembre: no pisa octubre.
    pending['2026-11'](
      jsonResponse(
        chartmetricUsage({ month: '2026-11', totals: { calls: 99, errors: 0, rate_limited: 0 } })
      )
    )
    await flushPromises()
    expect(
      w.get('[data-testid="chartmetric-card-calls"] [data-testid="stat-value"]').text()
    ).toBe('7')
  })

  it('coste por llamada con 4 decimales (0,0149 no sale como 0,01)', async () => {
    stubFetch(() => jsonResponse(chartmetricUsage({ cost_per_call_usd: '0.0149' })))
    const w = await mountSection()
    const value = norm(
      w.get('[data-testid="chartmetric-card-costPerCall"] [data-testid="stat-value"]').text()
    )
    expect(value).toBe(norm(formatMoney('0.0149', 'USD', 'es', 4)))
    expect(value).toContain('0,0149')
  })

  it('error con reintento del mismo mes', async () => {
    let fail = true
    const fn = stubFetch(() =>
      fail
        ? jsonResponse({ success: false, error: { message: 'x', status_code: 500 } }, 500)
        : jsonResponse(chartmetricUsage())
    )
    const w = await mountSection()
    expect(w.get('[data-testid="admin-state-error"]').text()).toContain(
      'No se ha podido cargar el uso de Chartmetric'
    )
    fail = false
    await w.get('[data-testid="admin-state-retry"]').trigger('click')
    await flushPromises()
    expect(fn).toHaveBeenCalledTimes(2)
    expect(w.findAll('[data-testid="chartmetric-endpoint-row"]')).toHaveLength(2)
  })
})
