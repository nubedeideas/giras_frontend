import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { useAdminPayments } from './useAdminPayments'
import { callAt, jsonResponse, mockFetch } from '@/test/http'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
})

const empty = { count: 0, next: null, previous: null, results: [] }

describe('useAdminPayments', () => {
  it('list: filtro user (pagador) y page_size propio', async () => {
    const fetchMock = mockFetch(jsonResponse(empty))
    await useAdminPayments().list({ user: 'U1', page_size: 10 })
    const url = new URL(callAt(fetchMock, 0).url)
    expect(url.pathname).toBe('/api/admin/payments/')
    expect(Object.fromEntries(url.searchParams)).toEqual({ page_size: '10', user: 'U1' })
  })

  it('list: sin filtros pide 20 por página', async () => {
    const fetchMock = mockFetch(jsonResponse(empty))
    await useAdminPayments().list()
    expect(Object.fromEntries(new URL(callAt(fetchMock, 0).url).searchParams)).toEqual({
      page_size: '20',
    })
  })
})
