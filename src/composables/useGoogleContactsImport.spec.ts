import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { jsonResponse } from '@/test/http'
import { isGoogleScopeMissing } from '@/composables/useGoogleIntegration'
import {
  GoogleImportScopeError,
  createdContactName,
  importContactStatus,
  useGoogleContactsImport,
} from './useGoogleContactsImport'

describe('importContactStatus', () => {
  const linked = new Set(['A'])

  it('sin contacto de Giras (contact_uuid null) → new, aunque la gira no se conozca', () => {
    expect(importContactStatus({ contact_uuid: null }, linked)).toBe('new')
    expect(importContactStatus({ contact_uuid: null }, null)).toBe('new')
  })

  it('importado y vinculado a la gira → inTour', () => {
    expect(importContactStatus({ contact_uuid: 'A' }, linked)).toBe('inTour')
  })

  it('importado sin vínculo con la gira → unlinked (no se bloquea)', () => {
    expect(importContactStatus({ contact_uuid: 'B' }, linked)).toBe('unlinked')
  })

  it('sin saber qué contactos tiene la gira, nada se da por vinculado', () => {
    expect(importContactStatus({ contact_uuid: 'A' }, null)).toBe('unlinked')
  })
})

describe('createdContactName', () => {
  const base = { uuid: 'U', first_name: 'Ana', last_name: 'López', company_name: 'Acme' }
  it('persona → nombre y apellidos; empresa → nombre de la empresa', () => {
    expect(createdContactName({ ...base, contact_type: 'person' })).toBe('Ana López')
    expect(createdContactName({ ...base, contact_type: 'company' })).toBe('Acme')
    expect(createdContactName(null)).toBe('')
  })
})

describe('importGoogleContacts', () => {
  beforeEach(() => {
    localStorage.setItem('gs_access_token', 'access')
    setActivePinia(createPinia())
  })
  afterEach(() => {
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  const items = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ resource_name: `people/c${i}`, role_uuid: null }))

  function okFor(body: { contacts: { resource_name: string }[] }) {
    return jsonResponse({
      results: body.contacts.map((c, i) => ({
        resource_name: c.resource_name,
        contact_uuid: `U-${c.resource_name}`,
        status: i === 0 ? 'existing' : 'created',
      })),
      failed: [],
    })
  }

  it('450 ítems → 3 POST en secuencia (200/200/50) y une los resultados', async () => {
    let inFlight = 0
    let maxInFlight = 0
    const fn = vi.fn<typeof fetch>(async (_input, init) => {
      inFlight++
      maxInFlight = Math.max(maxInFlight, inFlight)
      await new Promise((r) => setTimeout(r, 0))
      inFlight--
      return okFor(JSON.parse(String(init?.body)))
    })
    vi.stubGlobal('fetch', fn)

    const res = await useGoogleContactsImport().importGoogleContacts(items(450))

    expect(fn).toHaveBeenCalledTimes(3)
    expect(maxInFlight).toBe(1)
    const sizes = fn.mock.calls.map(([, init]) => JSON.parse(String(init?.body)).contacts.length)
    expect(sizes).toEqual([200, 200, 50])
    fn.mock.calls.forEach(([url, init]) => {
      expect(String(url)).toMatch(/\/contacts\/google-contacts\/import\/$/)
      expect(init?.method).toBe('POST')
    })
    expect(res.results).toHaveLength(450)
    expect(res.results[0]).toEqual({
      resource_name: 'people/c0',
      contact_uuid: 'U-people/c0',
      status: 'existing',
    })
    expect(res.failed).toEqual([])
  })

  it('un lote con 502 pasa sus ítems a failed (request_failed) y sigue con el resto', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    let call = 0
    const fn = vi.fn<typeof fetch>(async (_input, init) => {
      call++
      if (call === 1) return jsonResponse({ code: 'google_unavailable', detail: 'x' }, 502)
      const body = JSON.parse(String(init?.body))
      return jsonResponse({
        results: body.contacts.slice(1).map((c: { resource_name: string }) => ({
          resource_name: c.resource_name,
          contact_uuid: 'U',
          status: 'created',
        })),
        failed: [{ resource_name: body.contacts[0].resource_name, code: 'not_found' }],
      })
    })
    vi.stubGlobal('fetch', fn)

    const res = await useGoogleContactsImport().importGoogleContacts(items(250))

    expect(fn).toHaveBeenCalledTimes(2)
    expect(res.failed).toHaveLength(201)
    expect(res.failed.filter((f) => f.code === 'request_failed')).toHaveLength(200)
    expect(res.failed).toContainEqual({ resource_name: 'people/c200', code: 'not_found' })
    expect(res.results).toHaveLength(49)
  })

  it('403 google_scope_missing en un lote posterior: corta y propaga con lo ya importado', async () => {
    let call = 0
    const fn = vi.fn<typeof fetch>(async (_input, init) => {
      call++
      if (call === 2) {
        return jsonResponse({ code: 'google_scope_missing', purpose: 'contacts', detail: 'x' }, 403)
      }
      return okFor(JSON.parse(String(init?.body)))
    })
    vi.stubGlobal('fetch', fn)
    const err = await useGoogleContactsImport()
      .importGoogleContacts(items(450))
      .catch((e: unknown) => e)
    expect(err).toBeInstanceOf(GoogleImportScopeError)
    const e = err as GoogleImportScopeError
    expect(isGoogleScopeMissing(e.scopeError)).toBe(true)
    expect(e.partial.results).toHaveLength(200)
    expect(fn).toHaveBeenCalledTimes(2)
  })
})

describe('fetchGoogleContacts', () => {
  beforeEach(() => {
    localStorage.setItem('gs_access_token', 'access')
    setActivePinia(createPinia())
  })
  afterEach(() => vi.unstubAllGlobals())

  it('GET /contacts/google-contacts/ y devuelve el dict plano tal cual', async () => {
    const body = { results: [], total: 0, truncated: false }
    const fn = vi.fn<typeof fetch>(async () => jsonResponse(body))
    vi.stubGlobal('fetch', fn)
    expect(await useGoogleContactsImport().fetchGoogleContacts()).toEqual(body)
    expect(new URL(String(fn.mock.calls[0][0])).pathname).toMatch(/\/contacts\/google-contacts\/$/)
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
