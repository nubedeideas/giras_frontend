import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import { useAdminUsage, usageSendsUrl, usageUsersUrl } from './useAdminUsage'
import { ApiError } from '@/utils/apiClient'
import { callAt, jsonResponse, mockFetch } from '@/test/http'
import { page, sendRow, usageTourRow, usageUserRow } from '@/test/adminUsage'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

describe('useAdminUsage', () => {
  it('users: GET /admin/usage/users/ con from, to, channel, origin y search', async () => {
    const fetchMock = mockFetch(
      jsonResponse({
        from: '2026-11-01',
        to: '2026-11-30',
        truncated: false,
        results: [usageUserRow()],
      })
    )
    const data = await useAdminUsage().users({
      from: '2026-11-01',
      to: '2026-11-30',
      channel: 'email',
      origin: 'rule',
      search: 'ana',
    })
    const { url, init } = callAt(fetchMock, 0)
    const u = new URL(url)
    expect(u.pathname).toBe('/api/admin/usage/users/')
    expect(Object.fromEntries(u.searchParams)).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
      channel: 'email',
      origin: 'rule',
      search: 'ana',
    })
    expect(init.method ?? 'GET').toBe('GET')
    expect(data.results[0].user.email).toBe('ana@x.es')
  })

  it('sin filtros no manda query', () => {
    expect(usageUsersUrl()).toBe('/admin/usage/users/')
    expect(usageSendsUrl()).toBe('/admin/usage/sends/?page_size=20')
  })

  it('userTours: GET /admin/usage/users/{uuid}/tours/ con los mismos filtros', async () => {
    const fetchMock = mockFetch(
      jsonResponse({
        user: { uuid: 'U1', email: 'ana@x.es', full_name: 'Ana' },
        from: '2026-11-01',
        to: '2026-11-30',
        results: [usageTourRow()],
      })
    )
    await useAdminUsage().userTours('U1', {
      from: '2026-11-01',
      to: '2026-11-30',
      origin: 'manual',
    })
    const u = new URL(callAt(fetchMock, 0).url)
    expect(u.pathname).toBe('/api/admin/usage/users/U1/tours/')
    expect(Object.fromEntries(u.searchParams)).toEqual({
      from: '2026-11-01',
      to: '2026-11-30',
      origin: 'manual',
    })
  })

  it('sends: filtros + page_size 20 y sigue la URL de paginación tal cual', async () => {
    const nextUrl = 'http://api.test/api/admin/usage/sends/?page=2&tour=T1'
    const fetchMock = mockFetch(jsonResponse(page([sendRow()], nextUrl)), jsonResponse(page([])))
    const api = useAdminUsage()
    const first = await api.sends({
      user: 'U1',
      tour: 'T1',
      channel: 'whatsapp',
      from: '2026-11-01',
    })
    await api.sends(first.next!)

    const u = new URL(callAt(fetchMock, 0).url)
    expect(u.pathname).toBe('/api/admin/usage/sends/')
    expect(Object.fromEntries(u.searchParams)).toEqual({
      page_size: '20',
      user: 'U1',
      tour: 'T1',
      channel: 'whatsapp',
      from: '2026-11-01',
    })
    expect(callAt(fetchMock, 1).url).toBe(nextUrl)
  })

  it.each([
    ['invalid_range', 'El rango de fechas no es válido'],
    ['invalid_date', 'Algún filtro no es válido'],
    ['invalid_value', 'Algún filtro no es válido'],
  ])('400 %s: mensaje i18n, nunca el código crudo', async (code, text) => {
    mockFetch(jsonResponse({ error: 'Technical message', code }, 400))
    const err = await useAdminUsage()
      .users({ from: '2026-01-01' })
      .catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.status).toBe(400)
    expect(err.message).toContain(text)
    expect(err.message).not.toContain(code)
    expect(err.message).not.toContain('Technical')
  })

  it('404 en giras del usuario: «Este usuario no existe»', async () => {
    mockFetch(jsonResponse({ detail: 'Not found.' }, 404))
    const err = await useAdminUsage()
      .userTours('nope')
      .catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.message).toBe('Este usuario no existe')
  })
})
