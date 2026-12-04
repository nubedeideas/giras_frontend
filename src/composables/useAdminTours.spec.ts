import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { useAdminTours } from './useAdminTours'
import { ApiError } from '@/utils/apiClient'
import { callAt, jsonResponse, mockFetch } from '@/test/http'
import { adminTourDetail, adminTourItem, adminTourStats } from '@/test/adminTours'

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

describe('useAdminTours', () => {
  it('list: filtros a la query con page_size 20 y sigue la URL de paginación tal cual', async () => {
    const nextUrl = 'http://api.test/api/admin/tours/?page=2&state=paused'
    const fetchMock = mockFetch(
      jsonResponse(page([adminTourItem()], nextUrl)),
      jsonResponse(page([]))
    )
    const api = useAdminTours()

    const first = await api.list({
      state: 'paused',
      owner: 'U1',
      plan: 'premium',
      search: 'shak',
      ordering: '-whatsapp_scheduled',
    })
    await api.list(first.next!)

    const url = new URL(callAt(fetchMock, 0).url)
    expect(url.pathname).toBe('/api/admin/tours/')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      page_size: '20',
      state: 'paused',
      owner: 'U1',
      plan: 'premium',
      search: 'shak',
      ordering: '-whatsapp_scheduled',
    })
    expect(callAt(fetchMock, 0).headers.Authorization).toBe('Bearer access')
    expect(callAt(fetchMock, 1).url).toBe(nextUrl)
  })

  it('list sin filtros omite los vacíos', async () => {
    const fetchMock = mockFetch(jsonResponse(page([])))
    await useAdminTours().list({ state: 'active', search: '', owner: undefined })
    expect(callAt(fetchMock, 0).url).toBe(
      'http://api.test/api/admin/tours/?page_size=20&state=active'
    )
  })

  it('stats y detalle', async () => {
    const fetchMock = mockFetch(jsonResponse(adminTourStats()), jsonResponse(adminTourDetail()))
    const api = useAdminTours()
    expect((await api.stats()).whatsapp_scheduled).toBe(100)
    expect((await api.get('T1')).estimate.whatsapp_total).toBe(152)
    expect(callAt(fetchMock, 0).url).toBe('http://api.test/api/admin/tours/stats/')
    expect(callAt(fetchMock, 1).url).toBe('http://api.test/api/admin/tours/T1/')
  })

  it('pause: POST con el motivo recortado; sin motivo, cuerpo vacío', async () => {
    const res = {
      enable_notifications: false,
      notifications_paused_at: '2026-12-04T10:00:00Z',
      paused_by_admin: true,
      pause_reason: 'Impago',
      changed: true,
      held: 3,
    }
    const fetchMock = mockFetch(jsonResponse(res), jsonResponse(res))
    const api = useAdminTours()
    expect((await api.pause('T1', '  Impago ')).held).toBe(3)
    await api.pause('T1', '   ')
    const first = callAt(fetchMock, 0)
    expect(first.url).toBe('http://api.test/api/admin/tours/T1/pause/')
    expect(first.init.method).toBe('POST')
    expect(JSON.parse(first.init.body as string)).toEqual({ reason: 'Impago' })
    expect(JSON.parse(callAt(fetchMock, 1).init.body as string)).toEqual({})
  })

  it('resume: POST y devuelve cancelled/released', async () => {
    const fetchMock = mockFetch(
      jsonResponse({
        enable_notifications: true,
        notifications_paused_at: null,
        paused_by_admin: false,
        changed: true,
        cancelled: 2,
        released: 5,
      })
    )
    const res = await useAdminTours().resume('T1')
    expect(res).toMatchObject({ cancelled: 2, released: 5 })
    expect(callAt(fetchMock, 0).url).toBe('http://api.test/api/admin/tours/T1/resume/')
    expect(callAt(fetchMock, 0).init.method).toBe('POST')
  })

  it('404 del detalle lanza ApiError', async () => {
    mockFetch(jsonResponse({ detail: 'No encontrado.' }, 404))
    await expect(useAdminTours().get('NOPE')).rejects.toBeInstanceOf(ApiError)
  })
})
