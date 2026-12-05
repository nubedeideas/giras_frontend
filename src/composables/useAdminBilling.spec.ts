import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { billingSummaryUrl, useAdminBilling } from './useAdminBilling'
import { ApiError } from '@/utils/apiClient'
import { callAt, jsonResponse, mockFetch } from '@/test/http'
import { billingSummary } from '@/test/adminBilling'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

describe('useAdminBilling', () => {
  it('summary: GET /admin/billing/summary/ con ?month=', async () => {
    const fetchMock = mockFetch(jsonResponse(billingSummary({ month: '2026-11' })))
    const data = await useAdminBilling().summary('2026-11')

    const { url, init } = callAt(fetchMock, 0)
    expect(url).toBe('http://api.test/api/admin/billing/summary/?month=2026-11')
    expect(init.method ?? 'GET').toBe('GET')
    expect(data.month).toBe('2026-11')
    expect(data.costs.total_usd).toBe('74.2540')
  })

  it('sin mes no manda query (el backend usa el mes en curso)', () => {
    expect(billingSummaryUrl()).toBe('/admin/billing/summary/')
    expect(billingSummaryUrl('')).toBe('/admin/billing/summary/')
  })

  it('400 invalid_month: mensaje i18n, ni el código ni el texto del backend', async () => {
    mockFetch(
      jsonResponse({ error: 'No se puede consultar un mes futuro', code: 'invalid_month' }, 400)
    )
    const err = await useAdminBilling()
      .summary('2026-13')
      .catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.message).toBe('El mes elegido no es válido')
    expect(err.message).not.toContain('invalid_month')
    expect(err.message).not.toContain('mes futuro')
  })
})
