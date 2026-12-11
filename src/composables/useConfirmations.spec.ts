import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { jsonResponse } from '@/test/http'
import { getConfirmationSummary, summaryByActivity } from './useConfirmations'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
})

describe('getConfirmationSummary', () => {
  it('una llamada con tour y activities separados por comas, sin repetidos', async () => {
    const fn = vi.fn<typeof fetch>(async () =>
      jsonResponse({ results: [{ activity_uuid: 'A1', confirmed: 8, total: 10 }] })
    )
    vi.stubGlobal('fetch', fn)
    const rows = await getConfirmationSummary('T1', ['A1', 'A2', 'A1'])
    expect(fn).toHaveBeenCalledTimes(1)
    const url = new URL(String(fn.mock.calls[0][0]))
    expect(url.pathname).toBe('/api/notifications/confirmations/summary/')
    expect(url.searchParams.get('tour')).toBe('T1')
    expect(url.searchParams.get('activities')).toBe('A1,A2')
    expect(summaryByActivity(rows).get('A1')).toEqual({
      activity_uuid: 'A1',
      confirmed: 8,
      total: 10,
    })
  })

  it('más de 100 uuids: varias llamadas de 100 como máximo', async () => {
    const fn = vi.fn<typeof fetch>(async () => jsonResponse({ results: [] }))
    vi.stubGlobal('fetch', fn)
    await getConfirmationSummary(
      'T1',
      Array.from({ length: 150 }, (_, i) => `A${i}`)
    )
    expect(fn).toHaveBeenCalledTimes(2)
    const second = new URL(String(fn.mock.calls[1][0])).searchParams.get('activities') ?? ''
    expect(second.split(',')).toHaveLength(50)
  })

  it('sin uuids no llama a la API', async () => {
    const fn = vi.fn<typeof fetch>()
    vi.stubGlobal('fetch', fn)
    expect(await getConfirmationSummary('T1', [])).toEqual([])
    expect(fn).not.toHaveBeenCalled()
  })
})
