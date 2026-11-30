import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import i18n from '@/i18n'
import es from '@/i18n/es'
import { ApiError } from '@/utils/apiClient'
import { callAt, jsonResponse, mockFetch } from '@/test/http'
import { attendeesSaveErrorMessage, useActivityAttendees } from './useActivityAttendees'

const attendee = {
  contact: { uuid: 'c1', display_name: 'Marta', role_label: '', has_phone: true },
  in_tour: true,
  show_in_day_sheet: true,
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
  i18n.global.locale.value = 'es'
})

describe('useActivityAttendees', () => {
  it('get: GET /events/activities/{uuid}/attendees/', async () => {
    const fn = mockFetch(jsonResponse({ attendees: [attendee] }))
    const list = await useActivityAttendees().get('A1')
    expect(list).toHaveLength(1)
    expect(callAt(fn, 0).url).toBe('http://api.test/api/events/activities/A1/attendees/')
  })

  it('replace: PUT con el conjunto entero', async () => {
    const fn = mockFetch(jsonResponse({ attendees: [attendee] }))
    await useActivityAttendees().replace('A1', [
      { contact_uuid: 'c1', show_in_day_sheet: true },
      { contact_uuid: 'c2' },
    ])
    const { url, init } = callAt(fn, 0)
    expect(url).toBe('http://api.test/api/events/activities/A1/attendees/')
    expect(init.method).toBe('PUT')
    expect(JSON.parse(String(init.body))).toEqual({
      attendees: [{ contact_uuid: 'c1', show_in_day_sheet: true }, { contact_uuid: 'c2' }],
    })
  })
})

describe('attendeesSaveErrorMessage', () => {
  const t = (key: string) => i18n.global.t(key)
  const texts = es.activityForm.participants

  it('contact_not_in_tour se traduce, sin código crudo', () => {
    const e = new ApiError(400, {
      success: false,
      error: { message: 'x', details: { code: ['contact_not_in_tour'], contacts: ['c9'] } },
    })
    const msg = attendeesSaveErrorMessage(e, t)
    expect(msg).toBe(`${texts.saveError} ${texts.notInTour}`)
    expect(msg).not.toContain('contact_not_in_tour')
  })

  it('otro error: el mensaje genérico', () => {
    expect(attendeesSaveErrorMessage(new ApiError(500, null), t)).toBe(texts.saveError)
  })
})
