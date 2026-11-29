import { beforeEach, describe, expect, it } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { callAt, jsonResponse, mockFetch } from '@/test/http'
import { createdActivity, FUTURE, proposal } from '@/test/activityProposals'
import { useActivityProposals } from './useActivityProposals'

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem('gs_access_token', 'access')
  setActivePinia(createPinia())
})

describe('useActivityProposals', () => {
  it('list pide ?tour= y sigue la paginación', async () => {
    const fn = mockFetch(
      jsonResponse({
        count: 2,
        next: 'http://x/api/events/activity-proposals/?tour=T1&page=2',
        previous: null,
        results: [proposal()],
      }),
      jsonResponse({ count: 2, next: null, previous: null, results: [proposal({ uuid: 'P2' })] })
    )
    const res = await useActivityProposals().list('T1')
    expect(res.map((p) => p.uuid)).toEqual(['P1', 'P2'])
    const url = new URL(callAt(fn, 0).url)
    expect(url.pathname).toBe('/api/events/activity-proposals/')
    expect(url.searchParams.get('tour')).toBe('T1')
    expect(url.searchParams.has('status')).toBe(false)
    expect(callAt(fn, 1).url).toBe('http://x/api/events/activity-proposals/?tour=T1&page=2')
  })

  it('accept hace POST a …/accept/ con el cuerpo tal cual', async () => {
    const fn = mockFetch(
      jsonResponse({ proposal: proposal({ status: 'accepted' }), activity: createdActivity() }, 201)
    )
    const body = {
      hotel_name: 'Hotel Arts',
      expected_scheduled_at: FUTURE,
      expected_end_at: null,
    }
    const res = await useActivityProposals().accept('P2', body)
    expect(res.activity.uuid).toBe('NEW1')
    const call = callAt(fn, 0)
    expect(new URL(call.url).pathname).toBe('/api/events/activity-proposals/P2/accept/')
    expect(call.init.method).toBe('POST')
    expect(JSON.parse(String(call.init.body))).toEqual(body)
  })

  it('reject hace POST a …/reject/', async () => {
    const fn = mockFetch(jsonResponse(proposal({ status: 'rejected' })))
    const res = await useActivityProposals().reject('P1')
    expect(res.status).toBe('rejected')
    const call = callAt(fn, 0)
    expect(new URL(call.url).pathname).toBe('/api/events/activity-proposals/P1/reject/')
    expect(call.init.method).toBe('POST')
  })
})
