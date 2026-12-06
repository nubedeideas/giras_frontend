import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { aiCostsUrl, chartmetricUsageUrl, useAdminCosts } from './useAdminCosts'
import { ApiError } from '@/utils/apiClient'
import { callAt, jsonResponse, mockFetch } from '@/test/http'
import { aiCosts, chartmetricUsage } from '@/test/adminCosts'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

describe('useAdminCosts', () => {
  it('ai: GET /admin/costs/ai/ con ?month=', async () => {
    const fetchMock = mockFetch(jsonResponse(aiCosts({ month: '2026-11' })))
    const data = await useAdminCosts().ai({ month: '2026-11' })

    const { url, init } = callAt(fetchMock, 0)
    expect(url).toBe('http://api.test/api/admin/costs/ai/?month=2026-11')
    expect(init.method ?? 'GET').toBe('GET')
    expect(data.month).toBe('2026-11')
    expect(data.totals.cost_usd).toBe('0.045000')
  })

  it('chartmetric: GET /admin/costs/chartmetric/ con ?month=', async () => {
    const fetchMock = mockFetch(jsonResponse(chartmetricUsage()))
    const data = await useAdminCosts().chartmetric({ month: '2026-12' })

    const { url, init } = callAt(fetchMock, 0)
    expect(url).toBe('http://api.test/api/admin/costs/chartmetric/?month=2026-12')
    expect(init.method ?? 'GET').toBe('GET')
    expect(data.by_endpoint).toHaveLength(2)
  })

  it('sin periodo no manda query (el backend usa el mes en curso); rango con from y to', () => {
    expect(aiCostsUrl()).toBe('/admin/costs/ai/')
    expect(chartmetricUsageUrl()).toBe('/admin/costs/chartmetric/')
    expect(aiCostsUrl({ from: '2026-11-16', to: '2026-12-15' })).toBe(
      '/admin/costs/ai/?from=2026-11-16&to=2026-12-15'
    )
    expect(chartmetricUsageUrl({ from: '2026-01-01', to: '2026-12-15' })).toBe(
      '/admin/costs/chartmetric/?from=2026-01-01&to=2026-12-15'
    )
  })

  it.each([
    ['ai', 'invalid_month'],
    ['ai', 'invalid_range'],
    ['chartmetric', 'invalid_date'],
    ['chartmetric', 'invalid_value'],
  ] as const)('%s: 400 %s con mensaje i18n, sin el código ni el texto crudo', async (kind, code) => {
    mockFetch(jsonResponse({ error: 'No se puede consultar un periodo futuro', code }, 400))
    const api = useAdminCosts()
    const query = { from: '2026-12-01', to: '2026-12-31' }
    const err = await (kind === 'ai' ? api.ai(query) : api.chartmetric(query)).catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.message).toBe('Ese periodo no es válido')
    expect(err.message).not.toContain(code)
  })

  it('500: mensaje propio de cada sección', async () => {
    mockFetch(
      jsonResponse({ success: false, error: { message: 'x', status_code: 500 } }, 500),
      jsonResponse({ success: false, error: { message: 'x', status_code: 500 } }, 500)
    )
    const ai = await useAdminCosts()
      .ai({ month: '2026-12' })
      .catch((e) => e)
    const cm = await useAdminCosts()
      .chartmetric({ month: '2026-12' })
      .catch((e) => e)
    expect(ai.message).toBe('No se han podido cargar los costes de IA')
    expect(cm.message).toBe('No se ha podido cargar el uso de Chartmetric')
  })
})
