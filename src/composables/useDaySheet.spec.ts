import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { ApiError } from '@/utils/apiClient'
import { callAt, jsonResponse, mockFetch } from '@/test/http'
import { DATE, TOKEN, daySheet } from '@/test/daySheet'
import {
  DaySheetError,
  daySheetErrorCode,
  getCrewDay,
  getTourDay,
  useDaySheet,
} from './useDaySheet'

beforeEach(() => {
  localStorage.clear()
  // Aunque haya sesión en el navegador, la vista del crew no manda Authorization.
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
})

function headerNames(h: Record<string, string>) {
  return Object.keys(h).map((k) => k.toLowerCase())
}

describe('useDaySheet: API', () => {
  it('crew: GET /crew/{token}/day/{date}/ sin Authorization', async () => {
    const fn = mockFetch(jsonResponse(daySheet()))
    const data = await getCrewDay(TOKEN, DATE)
    expect(data.day_kind).toBe('travel_show')
    const { url, headers } = callAt(fn, 0)
    expect(url).toBe(`http://api.test/api/crew/${TOKEN}/day/${DATE}/`)
    expect(headerNames(headers)).not.toContain('authorization')
  })

  it('tour: GET /tours/{uuid}/day-sheet/{date}/ con la sesión', async () => {
    const fn = mockFetch(jsonResponse(daySheet({ viewer: 'member', contact: null })))
    await getTourDay('T1', DATE)
    const { url, headers } = callAt(fn, 0)
    expect(url).toBe(`http://api.test/api/tours/T1/day-sheet/${DATE}/`)
    expect(headers.Authorization).toBe('Bearer access')
  })

  it('un fallo se convierte en DaySheetError con su código', async () => {
    mockFetch(jsonResponse({ code: 'revoked', detail: 'x' }, 410))
    await expect(getCrewDay(TOKEN, DATE)).rejects.toBeInstanceOf(DaySheetError)
  })
})

describe('daySheetErrorCode', () => {
  const err = (status: number, data: unknown) => new ApiError(status, data)

  it('404 day_not_available e invalid_date dan su código', () => {
    expect(
      daySheetErrorCode(
        err(404, { code: 'day_not_available', detail: 'x', range: { from: 'a', to: 'b' } })
      )
    ).toBe('day_not_available')
    expect(daySheetErrorCode(err(404, { code: 'invalid_date' }))).toBe('invalid_date')
  })

  it('acepta el código envuelto por el handler', () => {
    expect(
      daySheetErrorCode(
        err(404, {
          success: false,
          error: { message: 'x', details: { code: 'day_not_available' } },
        })
      )
    ).toBe('day_not_available')
  })

  it('404 sin código (o el 404 HTML de Django) da invalid', () => {
    expect(daySheetErrorCode(err(404, { detail: 'x' }))).toBe('invalid')
    expect(daySheetErrorCode(err(404, '<html>Not Found</html>'))).toBe('invalid')
  })

  it('410 da su código, 429 rate_limited, 500 y no-ApiError network', () => {
    expect(daySheetErrorCode(err(410, { code: 'expired' }))).toBe('expired')
    expect(daySheetErrorCode(err(429, { success: false, error: { message: 'x' } }))).toBe(
      'rate_limited'
    )
    expect(daySheetErrorCode(err(500, null))).toBe('network')
    expect(daySheetErrorCode(new Error('x'))).toBe('network')
  })
})

describe('useDaySheet()', () => {
  it('carga en modo crew y conserva lo último si una recarga falla por red', async () => {
    mockFetch(jsonResponse(daySheet()), new Response('x', { status: 503 }))
    const ds = useDaySheet()
    await ds.load('crew', { token: TOKEN, date: DATE })
    expect(ds.sheet.value?.tour.name).toBe('Gira Invierno')
    await ds.load('crew', { token: TOKEN, date: DATE })
    expect(ds.error.value).toBe('network')
    expect(ds.sheet.value?.tour.name).toBe('Gira Invierno')
  })

  it('un error definitivo (revoked) borra lo cargado', async () => {
    mockFetch(jsonResponse(daySheet()), jsonResponse({ code: 'revoked' }, 410))
    const ds = useDaySheet()
    await ds.load('crew', { token: TOKEN, date: DATE })
    await ds.load('crew', { token: TOKEN, date: DATE })
    expect(ds.error.value).toBe('revoked')
    expect(ds.sheet.value).toBeNull()
  })

  it('guard de respuesta vieja: solo pinta la última petición', async () => {
    let releaseFirst: (r: Response) => void = () => {}
    const fn = vi.fn<typeof fetch>()
    fn.mockImplementationOnce(
      () =>
        new Promise<Response>((resolve) => {
          releaseFirst = resolve
        })
    )
    fn.mockResolvedValueOnce(jsonResponse(daySheet({ date: '2026-12-05' })))
    vi.stubGlobal('fetch', fn)

    const ds = useDaySheet()
    const first = ds.load('crew', { token: TOKEN, date: DATE })
    await ds.load('crew', { token: TOKEN, date: '2026-12-05' })
    releaseFirst(jsonResponse(daySheet({ date: DATE })))
    await first
    expect(ds.sheet.value?.date).toBe('2026-12-05')
    expect(ds.loading.value).toBe(false)
  })
})
