import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { jsonResponse, mockFetch } from '@/test/http'
import type { SpotifyArtist } from './useSpotifySearch'
import { useArtistSelection } from './useArtistSelection'

function artist(id: string | number, total: number | null = 0): SpotifyArtist {
  return { id, name: `A${id}`, external_urls: {}, images: [], followers: { total }, genres: [] }
}

function details(id: string, total: number | null) {
  return {
    id,
    name: `A${id}`,
    genres: [],
    images: [],
    external_urls: {},
    followers: { total },
    provider: 'chartmetric',
  }
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useArtistSelection', () => {
  it('artista sin id: manual, sin petición', () => {
    const fn = mockFetch()
    const s = useArtistSelection()
    s.select(artist(''))
    expect(s.state.value).toBe('manual')
    expect(s.followers.value).toBeNull()
    expect(fn).not.toHaveBeenCalled()
  })

  it('la búsqueda ya trae seguidores: ready sin petición', () => {
    const fn = mockFetch()
    const s = useArtistSelection()
    s.select(artist('abc', 1200))
    expect(s.state.value).toBe('ready')
    expect(s.followers.value).toBe(1200)
    expect(fn).not.toHaveBeenCalled()
  })

  it('Chartmetric con 0: loading y luego ready con el total', async () => {
    const fn = mockFetch(jsonResponse(details('308', 47301720)))
    const s = useArtistSelection()
    s.select(artist(308))
    expect(s.state.value).toBe('loading')
    await flushPromises()
    expect(String(fn.mock.calls[0][0])).toContain('/tours/artist_details/?id=308')
    expect(s.state.value).toBe('ready')
    expect(s.followers.value).toBe(47301720)
  })

  it('total null: unknown', async () => {
    mockFetch(jsonResponse(details('308', null)))
    const s = useArtistSelection()
    s.select(artist(308))
    await flushPromises()
    expect(s.state.value).toBe('unknown')
    expect(s.followers.value).toBeNull()
  })

  it('502: unknown', async () => {
    mockFetch(jsonResponse({ error: 'No se han podido obtener los datos del artista' }, 502))
    const s = useArtistSelection()
    s.select(artist(308))
    await flushPromises()
    expect(s.state.value).toBe('unknown')
  })

  it('elegir B mientras carga A descarta la respuesta de A', async () => {
    let resolveA: (r: Response) => void = () => {}
    const fn = vi.fn<typeof fetch>((input) => {
      if (String(input).includes('id=1')) return new Promise<Response>((r) => (resolveA = r))
      return Promise.resolve(jsonResponse(details('2', 500)))
    })
    vi.stubGlobal('fetch', fn)
    const s = useArtistSelection()
    s.select(artist(1))
    s.select(artist(2))
    await flushPromises()
    expect(s.followers.value).toBe(500)
    resolveA(jsonResponse(details('1', 999)))
    await flushPromises()
    expect(s.followers.value).toBe(500)
    expect(s.state.value).toBe('ready')
  })

  it('reset a mitad: idle y la respuesta se descarta', async () => {
    let resolve: (r: Response) => void = () => {}
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(() => new Promise<Response>((r) => (resolve = r)))
    )
    const s = useArtistSelection()
    s.select(artist(1))
    await flushPromises()
    s.reset()
    expect(s.state.value).toBe('idle')
    resolve(jsonResponse(details('1', 999)))
    await flushPromises()
    expect(s.state.value).toBe('idle')
    expect(s.followers.value).toBeNull()
  })
})
