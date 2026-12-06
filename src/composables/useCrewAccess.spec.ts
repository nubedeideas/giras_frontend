import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { callAt, jsonResponse, mockFetch } from '@/test/http'
import { useCrewAccess } from './useCrewAccess'

const item = {
  tour_name: 'Shakira Tour',
  artist_name: 'Shakira',
  start_date: '2026-12-03',
  end_date: '2026-12-06',
  crew_url: 'https://giras.pro/crew/abc-1.sig',
  state: 'active',
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
})

describe('useCrewAccess', () => {
  it('GET /api/tours/crew-access/ con auth y guarda los resultados', async () => {
    const fn = mockFetch(jsonResponse({ results: [item] }))
    const api = useCrewAccess()
    await api.load()
    const call = callAt(fn, 0)
    expect(call.url).toBe('http://api.test/api/tours/crew-access/')
    expect(call.init.method ?? 'GET').toBe('GET')
    expect(call.headers.Authorization).toBe('Bearer access')
    expect(api.items.value).toEqual([item])
    expect(api.loaded.value).toBe(true)
    expect(api.error.value).toBe(false)
  })

  it('un fallo deja error y no inventa resultados', async () => {
    mockFetch(jsonResponse({ detail: 'boom' }, 500))
    const api = useCrewAccess()
    await api.load()
    expect(api.error.value).toBe(true)
    expect(api.items.value).toEqual([])
    expect(api.loading.value).toBe(false)
  })
})
