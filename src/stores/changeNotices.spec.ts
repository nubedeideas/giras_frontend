import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { jsonResponse } from '@/test/http'
import { changeDetail, changeNotice, page } from '@/test/changeNotices'
import { CHANGE_NOTICES_POLL_MS, useChangeNoticesStore } from './changeNotices'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('useChangeNoticesStore', () => {
  it('respuesta obsoleta: al cambiar de gira no pinta la anterior', async () => {
    let resolveFirst: (r: Response) => void = () => undefined
    const fn = vi.fn<typeof fetch>((input) => {
      const url = new URL(String(input))
      if (url.searchParams.get('tour') === 'T1') {
        if (url.searchParams.get('status') === 'held') {
          return Promise.resolve(jsonResponse(page([changeNotice({ uuid: 'T1-H', status: 'held' })])))
        }
        return new Promise<Response>((r) => (resolveFirst = r))
      }
      return Promise.resolve(jsonResponse(page([changeNotice({ uuid: 'T2-C' })])))
    })
    vi.stubGlobal('fetch', fn)
    const store = useChangeNoticesStore()
    const first = store.load('T1').catch(() => undefined)
    await store.load('T2')
    resolveFirst(jsonResponse(page([changeNotice({ uuid: 'T1-C' })])))
    await first
    expect(store.tourUuid).toBe('T2')
    expect(store.items.map((n) => n.uuid)).toEqual(['T2-C'])
    expect(store.held).toEqual([])
  })

  it('setDetail refleja el detalle en el listado y en los de la actividad', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async () => jsonResponse(page([changeNotice()])))
    )
    const store = useChangeNoticesStore()
    await store.load('T1')
    await store.loadActivity('T1', 'A1')
    store.setDetail(changeDetail({ status: 'cancelled' }))
    // Sale del historial de la página (estado no `held`) y queda reflejado.
    expect(store.items.find((n) => n.uuid === 'C1')?.status).toBe('cancelled')
    expect(store.forActivity('A1')[0].status).toBe('cancelled')
    expect('people' in store.items[0]).toBe(false)
    // Pasa a preparado: entra en «Por enviar»; deja de estarlo: sale.
    store.setDetail(changeDetail({ status: 'held' }))
    expect(store.held.map((n) => n.uuid)).toEqual(['C1'])
    store.setDetail(changeDetail({ status: 'pending' }))
    expect(store.held).toEqual([])
  })

  it('sondeo de 60 s solo con avisos en espera y algún suscriptor', async () => {
    vi.useFakeTimers()
    const fn = vi.fn<typeof fetch>(async () => jsonResponse(page([changeNotice()])))
    vi.stubGlobal('fetch', fn)
    const store = useChangeNoticesStore()
    await store.load('T1')
    // Una carga = «Por enviar» (held) + primera página del historial.
    expect(fn).toHaveBeenCalledTimes(2)
    vi.advanceTimersByTime(CHANGE_NOTICES_POLL_MS)
    expect(fn).toHaveBeenCalledTimes(2)
    const release = store.subscribePolling()
    await vi.advanceTimersByTimeAsync(CHANGE_NOTICES_POLL_MS)
    expect(fn).toHaveBeenCalledTimes(4)
    release()
    await vi.advanceTimersByTimeAsync(CHANGE_NOTICES_POLL_MS * 2)
    expect(fn).toHaveBeenCalledTimes(4)
  })

  it('sin avisos en espera no sondea', async () => {
    vi.useFakeTimers()
    const fn = vi.fn<typeof fetch>(async () =>
      jsonResponse(page([changeNotice({ status: 'sent' })]))
    )
    vi.stubGlobal('fetch', fn)
    const store = useChangeNoticesStore()
    store.subscribePolling()
    await store.load('T1')
    await vi.advanceTimersByTimeAsync(CHANGE_NOTICES_POLL_MS * 2)
    expect(fn).toHaveBeenCalledTimes(2)
  })
})

describe('historial con «Ver más»', () => {
  const NEXT = 'http://localhost:8000/api/notifications/change-notices/?tour=T1&page=2'

  function stubHistory(opts: { first: () => unknown[]; second: () => Promise<Response> }) {
    const fn = vi.fn<typeof fetch>((input) => {
      const url = new URL(String(input))
      if (url.searchParams.get('status') === 'held') return Promise.resolve(jsonResponse(page([])))
      if (url.searchParams.get('page') === '2') return opts.second()
      return Promise.resolve(
        jsonResponse({ count: 99, next: NEXT, previous: null, results: opts.first() })
      )
    })
    vi.stubGlobal('fetch', fn)
    return fn
  }

  const a = changeNotice({ uuid: 'A', status: 'sent' })
  const b = changeNotice({ uuid: 'B', status: 'sent' })
  const c = changeNotice({ uuid: 'C', status: 'sent' })

  it('una recarga silenciosa no borra lo cargado con «Ver más»: fusiona y conserva el next', async () => {
    let first = [a]
    stubHistory({
      first: () => first,
      second: async () =>
        jsonResponse({ count: 99, next: `${NEXT}&page=3`, previous: null, results: [b] }),
    })
    const store = useChangeNoticesStore()
    await store.load('T1')
    await store.loadMoreHistory()
    expect(store.items.map((n) => n.uuid)).toEqual(['A', 'B'])
    first = [c, { ...a, status: 'partial' }]
    await store.load('T1', { quiet: true })
    expect(store.items.map((n) => n.uuid)).toEqual(['C', 'A', 'B'])
    expect(store.items.find((n) => n.uuid === 'A')?.status).toBe('partial')
    expect(store.historyNext).toBe(`${NEXT}&page=3`)
    // Una carga normal sí vuelve a la página 1.
    await store.load('T1')
    expect(store.items.map((n) => n.uuid)).toEqual(['C', 'A'])
    expect(store.historyNext).toBe(NEXT)
  })

  it('«Ver más» no se queda bloqueado si entretanto empieza una recarga', async () => {
    let resolveSecond: (r: Response) => void = () => undefined
    stubHistory({
      first: () => [a],
      second: () => new Promise<Response>((r) => (resolveSecond = r)),
    })
    const store = useChangeNoticesStore()
    await store.load('T1')
    const more = store.loadMoreHistory()
    expect(store.loadingMore).toBe(true)
    await store.load('T1', { quiet: true })
    resolveSecond(jsonResponse({ count: 2, next: null, previous: null, results: [b] }))
    await more
    expect(store.loadingMore).toBe(false)
    expect(store.items.map((n) => n.uuid)).toEqual(['A', 'B'])
  })

  it('al cambiar de gira, la página en vuelo se descarta y no bloquea', async () => {
    let resolveSecond: (r: Response) => void = () => undefined
    stubHistory({
      first: () => [a],
      second: () => new Promise<Response>((r) => (resolveSecond = r)),
    })
    const store = useChangeNoticesStore()
    await store.load('T1')
    const more = store.loadMoreHistory()
    store.reset('T2')
    resolveSecond(jsonResponse({ count: 2, next: null, previous: null, results: [b] }))
    await more
    expect(store.items).toEqual([])
    expect(store.loadingMore).toBe(false)
  })
})
