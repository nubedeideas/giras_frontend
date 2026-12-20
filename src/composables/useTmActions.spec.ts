import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { callAt, jsonResponse, mockFetch } from '@/test/http'
import { ACTION_NOT_PENDING, notPendingStatus, tmActionErrorCodes, useTmActions } from './useTmActions'

const BASE = 'http://api.test/api'

function coded(status: number, details: Record<string, unknown>) {
  return jsonResponse(
    { success: false, error: { message: 'Error en la solicitud', status_code: status, details } },
    status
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

describe('useTmActions', () => {
  it('listActions: tour, estados separados por comas y tipo', async () => {
    const fetchMock = mockFetch(jsonResponse({ count: 0, next: null, previous: null, results: [] }))
    await useTmActions().listActions('tour-1', { status: ['pending', 'executed'], type: 'x_y' })
    expect(callAt(fetchMock, 0).url).toBe(
      `${BASE}/tm-actions/?tour=tour-1&status=pending%2Cexecuted&type=x_y`
    )
  })

  it('approveAction manda la versión; 409 action_not_pending trae el estado actual', async () => {
    const fetchMock = mockFetch(
      coded(409, {
        code: ['action_not_pending'],
        message: ['Esta acción ya no está pendiente.'],
        status: ['auto_executed'],
      })
    )
    const err = await useTmActions()
      .approveAction('act-1', 'v1')
      .catch((e) => e)
    expect(callAt(fetchMock, 0).url).toBe(`${BASE}/tm-actions/act-1/approve/`)
    expect(JSON.parse(String(callAt(fetchMock, 0).init.body))).toEqual({ version: 'v1' })
    expect(tmActionErrorCodes(err)).toContain(ACTION_NOT_PENDING)
    expect(notPendingStatus(err)).toBe('auto_executed')
  })

  it('presence con keepalive y enlaces públicos sin Authorization', async () => {
    const fetchMock = mockFetch(jsonResponse({ status: 'pending' }), jsonResponse({}))
    const api = useTmActions()
    await api.presence('act-1', 'closed', { keepalive: true })
    await api.openLink('tok')
    expect(callAt(fetchMock, 0).init.keepalive).toBe(true)
    expect(JSON.parse(String(callAt(fetchMock, 0).init.body))).toEqual({ state: 'closed' })
    expect(callAt(fetchMock, 1).url).toBe(`${BASE}/tm-actions/links/tok/open/`)
    expect(callAt(fetchMock, 1).headers.Authorization).toBeUndefined()
  })
})
