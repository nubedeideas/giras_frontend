import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { callAt, jsonResponse, mockFetch } from '@/test/http'
import { useDaySheetContacts } from './useDaySheetContacts'

const row = {
  contact: {
    uuid: 'c1',
    display_name: 'Marta',
    role_label: 'Producción',
    has_phone: true,
    has_whatsapp: true,
  },
  in_tour: true,
  activity_count: 2,
  show_in_day_sheet: false,
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
})

describe('useDaySheetContacts', () => {
  it('list: GET /tours/{uuid}/day-sheet-contacts/', async () => {
    const fn = mockFetch(jsonResponse({ count: 1, results: [row] }))
    const data = await useDaySheetContacts().list('T1')
    expect(data.results[0].activity_count).toBe(2)
    expect(callAt(fn, 0).url).toBe('http://api.test/api/tours/T1/day-sheet-contacts/')
  })

  it('setFlag: PATCH con {show_in_day_sheet}', async () => {
    const fn = mockFetch(jsonResponse({ ...row, show_in_day_sheet: true }))
    const updated = await useDaySheetContacts().setFlag('T1', 'c1', true)
    expect(updated.show_in_day_sheet).toBe(true)
    const { url, init } = callAt(fn, 0)
    expect(url).toBe('http://api.test/api/tours/T1/day-sheet-contacts/c1/')
    expect(init.method).toBe('PATCH')
    expect(JSON.parse(String(init.body))).toEqual({ show_in_day_sheet: true })
  })

  it('list: un 403 deja el error y relanza', async () => {
    mockFetch(jsonResponse({ detail: 'x' }, 403))
    const api = useDaySheetContacts()
    await expect(api.list('T1')).rejects.toThrow()
    expect(api.error.value).not.toBe('')
  })
})
