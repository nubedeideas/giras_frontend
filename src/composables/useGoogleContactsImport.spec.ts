import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { jsonResponse } from '@/test/http'
import { importContactStatus, useGoogleContactsImport } from './useGoogleContactsImport'

describe('importContactStatus', () => {
  const linked = new Set(['A'])

  it('sin confirmar → new, aunque la gira no se conozca', () => {
    expect(importContactStatus({ uuid: 'X', is_confirmed: false }, linked)).toBe('new')
    expect(importContactStatus({ uuid: 'X', is_confirmed: false }, null)).toBe('new')
  })

  it('confirmado y vinculado a la gira → inTour', () => {
    expect(importContactStatus({ uuid: 'A', is_confirmed: true }, linked)).toBe('inTour')
  })

  it('confirmado sin vínculo con la gira → unlinked (no se bloquea)', () => {
    expect(importContactStatus({ uuid: 'B', is_confirmed: true }, linked)).toBe('unlinked')
  })

  it('sin saber qué contactos tiene la gira, nada se da por vinculado', () => {
    expect(importContactStatus({ uuid: 'A', is_confirmed: true }, null)).toBe('unlinked')
  })
})

describe('fetchTourContactUuids', () => {
  beforeEach(() => {
    localStorage.setItem('gs_access_token', 'access')
    setActivePinia(createPinia())
  })
  afterEach(() => vi.unstubAllGlobals())

  it('pide los contactos de la gira y devuelve sus uuids', async () => {
    const fn = vi.fn<typeof fetch>(async () =>
      jsonResponse({ count: 2, next: null, previous: null, results: [{ uuid: 'A' }, { uuid: 'B' }] })
    )
    vi.stubGlobal('fetch', fn)
    const set = await useGoogleContactsImport().fetchTourContactUuids('T1')
    expect([...(set ?? [])]).toEqual(['A', 'B'])
    const url = new URL(String(fn.mock.calls[0][0]))
    expect(url.pathname).toMatch(/\/contacts\/$/)
    expect(url.searchParams.get('tour')).toBe('T1')
  })

  it('si falla (403 sin ser admin) devuelve null', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () => jsonResponse({ detail: 'x' }, 403))
    )
    expect(await useGoogleContactsImport().fetchTourContactUuids('T1')).toBeNull()
  })
})
