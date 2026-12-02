import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { API_BASE } from '@/utils/apiClient'
import { callAt, jsonResponse, mockFetch } from '@/test/http'
import { readySnapshot } from '@/test/artistSnapshot'
import { refreshArtistSnapshot } from './useArtistSnapshot'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
})

describe('refreshArtistSnapshot', () => {
  it('POST a artist/refresh/ de la gira y devuelve el snapshot', async () => {
    const snap = readySnapshot()
    const fn = mockFetch(jsonResponse({ refreshed: true, artist_snapshot: snap }))
    const res = await refreshArtistSnapshot('T1')
    const call = callAt(fn, 0)
    expect(call.url).toBe(`${API_BASE}/tours/T1/artist/refresh/`)
    expect(call.init.method).toBe('POST')
    expect(res.refreshed).toBe(true)
    expect(res.artist_snapshot.provider_artist_id).toBe('308')
  })
})
