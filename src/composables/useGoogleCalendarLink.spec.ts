import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { jsonResponse } from '@/test/http'
import { icalApiError } from '@/test/icalSubscriptions'
import {
  calendarScopeMissing,
  calendarSub,
  googleCal,
  googleLink,
  page,
} from '@/test/googleCalendarLink'
import { ApiError } from '@/utils/apiClient'
import { useGoogleCalendarLink } from './useGoogleCalendarLink'

type Handler = (init: RequestInit | undefined) => Response | Promise<Response>

/** `fetch` por URL y método (`load` lanza las tres lecturas en paralelo). */
function routes(map: Record<string, Handler>) {
  const fn = vi.fn<typeof fetch>(async (input, init) => {
    const url = String(input)
    const method = (init?.method ?? 'GET').toUpperCase()
    for (const [key, h] of Object.entries(map)) {
      const [m, suffix] = key.includes(' ') ? key.split(' ') : ['GET', key]
      if (m === method && url.includes(suffix)) return h(init)
    }
    return jsonResponse({}, 404)
  })
  vi.stubGlobal('fetch', fn)
  return fn
}

function calls(fn: ReturnType<typeof routes>, method: string, suffix: string) {
  return fn.mock.calls.filter(
    ([u, init]) => (init?.method ?? 'GET').toUpperCase() === method && String(u).includes(suffix)
  )
}

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('useGoogleCalendarLink', () => {
  it('load: calendarios, suscripciones y vinculaciones de la gira; marca los ya vinculados', async () => {
    const fn = routes({
      '/calendars/google_calendars/': () =>
        jsonResponse([googleCal(), googleCal({ id: 'gira@group', summary: 'Gira', primary: false })]),
      '/integrations/calendars/': () =>
        jsonResponse(page([calendarSub(), calendarSub({ id: 2, uuid: 'C2', calendar_id: 'gira@group' })])),
      '/ical-subscriptions/': () => jsonResponse(page([googleLink()])),
    })
    const { load } = useGoogleCalendarLink()
    const state = await load('T1')
    expect(state?.googleCalendars).toHaveLength(2)
    expect([...state!.linkedUuids]).toEqual(['C1'])
    expect([...state!.linkedCalendarIds]).toEqual(['primary@gmail.com'])
    const ical = calls(fn, 'GET', '/ical-subscriptions/')
    expect(String(ical[0][0])).toContain('tour=T1')
    expect(String(ical[0][0])).toContain('provider=google')
  })

  it('link reutiliza la CalendarSubscription de ese calendario y envía google_calendar con su uuid', async () => {
    const fn = routes({
      '/calendars/google_calendars/': () => jsonResponse([googleCal()]),
      '/integrations/calendars/': () => jsonResponse(page([calendarSub()])),
      '/ical-subscriptions/': () => jsonResponse(page([])),
      'POST /ical-subscriptions/': () => jsonResponse(googleLink(), 201),
    })
    const { load, link } = useGoogleCalendarLink()
    await load('T1')
    const sub = await link('T1', 'primary@gmail.com', 'Personal')
    expect(sub.provider).toBe('google')
    expect(calls(fn, 'POST', '/integrations/calendars/')).toHaveLength(0)
    const post = calls(fn, 'POST', '/ical-subscriptions/')
    expect(JSON.parse(String(post[0][1]?.body))).toEqual({
      tour: 'T1',
      google_calendar: 'C1',
      name: 'Personal',
    })
  })

  it('link crea la CalendarSubscription si no existe y después la vinculación', async () => {
    const fn = routes({
      'GET /integrations/calendars/': () => jsonResponse(page([])),
      'POST /integrations/calendars/': () =>
        jsonResponse(calendarSub({ id: 9, uuid: 'C9', calendar_id: 'gira@group' }), 201),
      'POST /ical-subscriptions/': () => jsonResponse(googleLink(), 201),
    })
    const { link } = useGoogleCalendarLink()
    await link('T1', 'gira@group', 'Gira')
    const created = calls(fn, 'POST', '/integrations/calendars/')
    expect(JSON.parse(String(created[0][1]?.body))).toEqual({
      calendar_id: 'gira@group',
      calendar_name: 'Gira',
    })
    const post = calls(fn, 'POST', '/ical-subscriptions/')
    expect(JSON.parse(String(post[0][1]?.body)).google_calendar).toBe('C9')
  })

  it('si crea la CalendarSubscription y el alta falla, la borra y relanza el error del alta', async () => {
    const fn = routes({
      'GET /integrations/calendars/': () => jsonResponse(page([])),
      'POST /integrations/calendars/': () =>
        jsonResponse(calendarSub({ id: 9, uuid: 'C9', calendar_id: 'gira@group' }), 201),
      'POST /ical-subscriptions/': () =>
        jsonResponse(icalApiError('too_many_subscriptions', 400), 400),
      'DELETE /integrations/calendars/9/': () => new Response(null, { status: 204 }),
    })
    const { link, error } = useGoogleCalendarLink()
    const err = await link('T1', 'gira@group', 'Gira').catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect((err as ApiError).status).toBe(400)
    expect(error.value).toBe(err)
    expect(calls(fn, 'DELETE', '/integrations/calendars/9/')).toHaveLength(1)
  })

  it('si el borrado de la recién creada también falla, se relanza el error del alta', async () => {
    const fn = routes({
      'GET /integrations/calendars/': () => jsonResponse(page([])),
      'POST /integrations/calendars/': () =>
        jsonResponse(calendarSub({ id: 9, uuid: 'C9', calendar_id: 'gira@group' }), 201),
      'POST /ical-subscriptions/': () =>
        jsonResponse(icalApiError('tour_closed', 409), 409),
      'DELETE /integrations/calendars/9/': () => jsonResponse({}, 500),
    })
    const { link } = useGoogleCalendarLink()
    const err = await link('T1', 'gira@group', 'Gira').catch((e: unknown) => e)
    expect((err as ApiError).status).toBe(409)
    expect(calls(fn, 'DELETE', '/integrations/calendars/9/')).toHaveLength(1)
  })

  it('si la CalendarSubscription ya existía y el alta falla, no la borra', async () => {
    const fn = routes({
      'GET /integrations/calendars/': () => jsonResponse(page([calendarSub()])),
      'POST /ical-subscriptions/': () =>
        jsonResponse(icalApiError('already_subscribed', 409), 409),
    })
    const { link } = useGoogleCalendarLink()
    await expect(link('T1', 'primary@gmail.com', 'Personal')).rejects.toBeInstanceOf(ApiError)
    expect(fn.mock.calls.some(([, i]) => i?.method === 'DELETE')).toBe(false)
  })

  it('403 google_scope_missing → disconnected (load devuelve null; link relanza)', async () => {
    routes({
      '/calendars/google_calendars/': () => jsonResponse(calendarScopeMissing(), 403),
      '/integrations/calendars/': () => jsonResponse(page([])),
      '/ical-subscriptions/': () => jsonResponse(page([])),
    })
    const g = useGoogleCalendarLink()
    expect(await g.load('T1')).toBeNull()
    expect(g.disconnected.value).toBe(true)

    routes({
      'GET /integrations/calendars/': () => jsonResponse(page([calendarSub()])),
      'POST /ical-subscriptions/': () => jsonResponse(calendarScopeMissing(), 403),
    })
    const h = useGoogleCalendarLink()
    await expect(h.link('T1', 'primary@gmail.com', 'Personal')).rejects.toBeTruthy()
    expect(h.disconnected.value).toBe(true)
  })
})
