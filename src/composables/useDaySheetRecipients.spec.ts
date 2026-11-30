import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { callAt, jsonResponse, mockFetch } from '@/test/http'
import { recipientRow, recipientsPayload } from '@/test/daySheetRecipients'
import { ApiError } from '@/utils/apiClient'
import {
  recipientsErrorCode,
  recipientsErrorUuids,
  useDaySheetRecipients,
} from './useDaySheetRecipients'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
})

describe('useDaySheetRecipients', () => {
  it('get: GET /tours/{uuid}/day-sheet-recipients/', async () => {
    const fn = mockFetch(jsonResponse(recipientsPayload({ results: [recipientRow('c1')] })))
    const data = await useDaySheetRecipients().get('T1')
    expect(data.results[0].contact.uuid).toBe('c1')
    expect(callAt(fn, 0).url).toBe('http://api.test/api/tours/T1/day-sheet-recipients/')
    expect(callAt(fn, 0).init.method).toBe('GET')
  })

  it('save: PUT con el conjunto completo y whatsapp_enabled', async () => {
    const fn = mockFetch(jsonResponse(recipientsPayload()))
    const api = useDaySheetRecipients()
    await api.save('T1', { contact_uuids: ['c1', 'c2'], whatsapp_enabled: false })
    const { url, init } = callAt(fn, 0)
    expect(url).toBe('http://api.test/api/tours/T1/day-sheet-recipients/')
    expect(init.method).toBe('PUT')
    expect(JSON.parse(String(init.body))).toEqual({
      contact_uuids: ['c1', 'c2'],
      whatsapp_enabled: false,
    })
    expect(api.saving.value).toBe(false)
  })

  it('get: un 403 deja el error y relanza', async () => {
    mockFetch(jsonResponse({ detail: 'x' }, 403))
    const api = useDaySheetRecipients()
    await expect(api.get('T1')).rejects.toThrow()
    expect(api.error.value).not.toBe('')
  })
})

describe('recipientsErrorCode', () => {
  it.each([
    ['plano', { code: 'contact_not_in_tour', contact_uuids: ['x'] }, 'contact_not_in_tour'],
    [
      'envuelto',
      { success: false, error: { message: 'x', details: { code: ['duplicate_contact'] } } },
      'duplicate_contact',
    ],
    [
      'anidado bajo el campo',
      { contact_uuids: { code: ['contact_not_in_tour'], contact_uuids: ['x'] } },
      'contact_not_in_tour',
    ],
    ['otro 400', { contact_uuids: ['Asegúrate de que no haya más de 200.'] }, 'generic'],
  ])('400 %s', (_name, body, code) => {
    expect(recipientsErrorCode(new ApiError(400, body))).toBe(code)
  })

  it('un 403, un 500 o algo que no es ApiError: generic', () => {
    expect(recipientsErrorCode(new ApiError(403, { code: 'contact_not_in_tour' }))).toBe('generic')
    expect(recipientsErrorCode(new ApiError(500, null))).toBe('generic')
    expect(recipientsErrorCode(new Error('x'))).toBe('generic')
  })
})

describe('recipientsErrorUuids', () => {
  it('lee contact_uuids del 400 plano; nada en otro caso', () => {
    const body = { code: 'contact_not_in_tour', detail: 'x', contact_uuids: ['u1', 'u2'] }
    expect(recipientsErrorUuids(new ApiError(400, body))).toEqual(['u1', 'u2'])
    expect(recipientsErrorUuids(new ApiError(400, { code: 'duplicate_contact' }))).toEqual([])
    expect(recipientsErrorUuids(new ApiError(500, body))).toEqual([])
    expect(recipientsErrorUuids(new Error('x'))).toEqual([])
  })
})
