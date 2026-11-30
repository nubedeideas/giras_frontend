import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { callAt, jsonResponse, mockFetch } from '@/test/http'
import { useContacts } from './useContacts'

const PAGE = { count: 0, next: null, previous: null, results: [] }

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useContacts: contactos sin gira', () => {
  it('listUnlinkedContacts pide no_tour=1, page y page_size=50 sin search vacío', async () => {
    const fn = mockFetch(jsonResponse(PAGE), jsonResponse(PAGE), jsonResponse(PAGE))
    const { listUnlinkedContacts } = useContacts()

    await listUnlinkedContacts({ page: 1 })
    const first = new URL(callAt(fn, 0).url)
    expect(first.pathname).toMatch(/\/contacts\/$/)
    expect(first.search).toBe('?no_tour=1&page=1&page_size=50')

    await listUnlinkedContacts({ page: 2, search: '   ' })
    expect(new URL(callAt(fn, 1).url).searchParams.has('search')).toBe(false)

    await listUnlinkedContacts({ page: 1, search: 'ana' })
    const third = new URL(callAt(fn, 2).url)
    expect(third.searchParams.get('search')).toBe('ana')
    expect(third.searchParams.get('page')).toBe('1')
  })

  it('bulkAddToTour hace POST con tour_uuid, contact_uuids y add_to_team', async () => {
    const result = { linked: 2, already_linked: 0, added_to_team: 0, team_available: true }
    const fn = mockFetch(jsonResponse(result))
    const { bulkAddToTour } = useContacts()

    await expect(bulkAddToTour('T1', ['a', 'b'], { addToTeam: false })).resolves.toEqual(result)
    const { url, init } = callAt(fn, 0)
    expect(url).toMatch(/\/contacts\/bulk-add-to-tour\/$/)
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body))).toEqual({
      tour_uuid: 'T1',
      contact_uuids: ['a', 'b'],
      add_to_team: false,
    })
  })
})
