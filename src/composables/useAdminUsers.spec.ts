import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { useAdminUsers } from './useAdminUsers'
import { ApiError } from '@/utils/apiClient'
import { callAt, jsonResponse, mockFetch } from '@/test/http'
import { adminUserDetail, adminUserItem } from '@/test/adminUsers'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

const page = (results: unknown[], next: string | null = null) => ({
  count: results.length,
  next,
  previous: null,
  results,
})

describe('useAdminUsers', () => {
  it('list: filtros a la query con page_size 20 y sigue la URL de paginación tal cual', async () => {
    const nextUrl = 'http://api.test/api/admin/users/?page=2&scope=all'
    const fetchMock = mockFetch(
      jsonResponse(page([adminUserItem()], nextUrl)),
      jsonResponse(page([]))
    )
    const api = useAdminUsers()

    const first = await api.list({
      search: 'ana lópez',
      scope: 'all',
      plan: 'premium',
      has_payments: true,
      ordering: '-paid',
    })
    await api.list(first.next!)

    const url = new URL(callAt(fetchMock, 0).url)
    expect(url.pathname).toBe('/api/admin/users/')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      page_size: '20',
      search: 'ana lópez',
      scope: 'all',
      plan: 'premium',
      has_payments: 'true',
      ordering: '-paid',
    })
    expect(callAt(fetchMock, 1).url).toBe(nextUrl)
    expect(first.results[0].billing.net_eur).toBe('350.00')
  })

  it('list: has_payments false o ausente no va en la query', async () => {
    const fetchMock = mockFetch(jsonResponse(page([])), jsonResponse(page([])))
    const api = useAdminUsers()
    await api.list({ has_payments: false, scope: 'clients' })
    await api.list()
    expect(Object.fromEntries(new URL(callAt(fetchMock, 0).url).searchParams)).toEqual({
      page_size: '20',
      scope: 'clients',
    })
    expect(Object.fromEntries(new URL(callAt(fetchMock, 1).url).searchParams)).toEqual({
      page_size: '20',
    })
  })

  it('get: detalle por uuid', async () => {
    const fetchMock = mockFetch(jsonResponse(adminUserDetail()))
    const data = await useAdminUsers().get('U1')
    expect(new URL(callAt(fetchMock, 0).url).pathname).toBe('/api/admin/users/U1/')
    expect(data.tours_detail).toHaveLength(1)
  })

  it('get: 404 lanza ApiError', async () => {
    mockFetch(
      jsonResponse(
        { success: false, error: { message: 'No encontrado.', status_code: 404 } },
        404
      )
    )
    const err = await useAdminUsers()
      .get('nope')
      .catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(404)
  })

  it('search sigue usando /users/ (filtro de dueños de Giras activas)', async () => {
    const fetchMock = mockFetch(jsonResponse(page([])))
    await useAdminUsers().search(' ana ')
    expect(callAt(fetchMock, 0).url).toContain('/api/users/?search=ana&page_size=10')
  })
})
