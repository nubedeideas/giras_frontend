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
    const data = await useAdminCosts().ai('2026-11')

    const { url, init } = callAt(fetchMock, 0)
    expect(url).toBe('http://api.test/api/admin/costs/ai/?month=2026-11')
    expect(init.method ?? 'GET').toBe('GET')
    expect(data.month).toBe('2026-11')
    expect(data.totals.cost_usd).toBe('0.045000')
  })

  it('chartmetric: GET /admin/costs/chartmetric/ con ?month=', async () => {
    const fetchMock = mockFetch(jsonResponse(chartmetricUsage()))
    const data = await useAdminCosts().chartmetric('2026-12')

    const { url, init } = callAt(fetchMock, 0)
    expect(url).toBe('http://api.test/api/admin/costs/chartmetric/?month=2026-12')
    expect(init.method ?? 'GET').toBe('GET')
    expect(data.by_endpoint).toHaveLength(2)
  })

  it('sin mes no manda query (el backend usa el mes en curso)', () => {
    expect(aiCostsUrl()).toBe('/admin/costs/ai/')
    expect(chartmetricUsageUrl('')).toBe('/admin/costs/chartmetric/')
  })

  it.each([
    ['ai', (m: string) => useAdminCosts().ai(m)],
    ['chartmetric', (m: string) => useAdminCosts().chartmetric(m)],
  ])('%s: 400 invalid_month con mensaje i18n, sin el código', async (_, call) => {
    mockFetch(jsonResponse({ error: 'Mes futuro', code: 'invalid_month' }, 400))
    const err = await call('2026-13').catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.message).toBe('El mes elegido no es válido')
    expect(err.message).not.toContain('invalid_month')
  })

  it('500: mensaje propio de cada sección', async () => {
    mockFetch(
      jsonResponse({ success: false, error: { message: 'x', status_code: 500 } }, 500),
      jsonResponse({ success: false, error: { message: 'x', status_code: 500 } }, 500)
    )
    const ai = await useAdminCosts()
      .ai('2026-12')
      .catch((e) => e)
    const cm = await useAdminCosts()
      .chartmetric('2026-12')
      .catch((e) => e)
    expect(ai.message).toBe('No se han podido cargar los costes de IA')
    expect(cm.message).toBe('No se ha podido cargar el uso de Chartmetric')
  })
})
