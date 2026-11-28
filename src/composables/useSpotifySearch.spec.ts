import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { callAt, jsonResponse, mockFetch } from '@/test/http'
import { formatFollowers, getArtistDetails } from './useSpotifySearch'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('getArtistDetails', () => {
  it('codifica el id y usa la URL de API_BASE', async () => {
    const fn = mockFetch(
      jsonResponse({
        id: '308',
        name: 'Shakira',
        genres: [],
        images: [],
        external_urls: {},
        followers: { total: 47301720 },
        provider: 'chartmetric',
      })
    )
    const res = await getArtistDetails('a b')
    expect(callAt(fn, 0).url).toBe('http://api.test/api/tours/artist_details/?id=a%20b')
    expect(res.followers.total).toBe(47301720)
  })
})

describe('formatFollowers', () => {
  it('formato compacto según el idioma', () => {
    expect(formatFollowers(47301720, 'es')).toBe('47,3 M')
    expect(formatFollowers(47301720, 'en')).toBe('47.3M')
    expect(formatFollowers(950)).toBe('950')
  })
})
